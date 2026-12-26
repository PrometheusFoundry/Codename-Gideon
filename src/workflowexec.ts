// Workflow executor: starts a run from a saved spec and drives it one step at a time. The step runner is injected (the app passes the orchestrator's skill call), so this is testable without Tauri.
// One step runs at a time (one primary task). State is saved before and after every step, so a crash leaves a `running` step that `resumeAll` returns to pending.
import { startRun, ready, begin, finish, MAX_STEPS, MAX_RETRY, type Run, type Step } from "./workflow.ts";
import { parseSpec, checkSkills, specPath, newRunId, type WorkflowIo, type makeStore } from "./workflowstore.ts";
import type { Registry } from "./skillcontract.ts";

export type StepRunner = (step: Step, info: { runId: string; attempt: number }) => Promise<{ ok: boolean; result?: string }>;
type Store = ReturnType<typeof makeStore>;

/** Check the saved spec and its skills, then write the first run file. Nothing runs yet. */
export async function startWorkflow(io: WorkflowIo, store: Store, repo: string, name: string, reg: Registry, now = new Date()): Promise<{ id?: string; errors: string[] }> {
  let text: string;
  try { text = await io.read(specPath(repo, name)); } catch { return { errors: [`no workflow named "${name}"`] }; }
  const { spec, errors } = parseSpec(text);
  if (!spec) return { errors };
  const bad = checkSkills(spec, reg);
  if (bad.length) return { errors: bad };
  const id = newRunId(spec.name, now);
  await store.save(repo, { id, spec, run: startRun(spec) });
  return { id, errors: [] };
}

const active = new Set<string>();

/** Run every ready step in order until the run is done, failed, or waiting for approval. A second call for the same run while one is active returns at once. */
export async function drive(store: Store, repo: string, id: string, runner: StepRunner): Promise<Run["status"] | "busy" | "unreadable"> {
  const key = `${repo}\0${id}`;
  if (active.has(key)) return "busy";
  active.add(key);
  try {
    for (let i = 0; i < MAX_STEPS * (MAX_RETRY + 1); i++) {
      const { file } = await store.load(repo, id);
      if (!file) return "unreadable";
      const { spec } = file;
      const next = file.run.status === "running" ? ready(spec, file.run)[0] : undefined;
      if (!next) return file.run.status;
      const started = begin(spec, file.run, next);
      await store.save(repo, { id, spec, run: started });
      let out: { ok: boolean; result?: string };
      try { out = await runner(spec.steps.find((s) => s.id === next)!, { runId: id, attempt: started.steps[next].attempts }); }
      catch (e) { out = { ok: false, result: e instanceof Error ? e.message : String(e) }; } // a throwing runner is a failed attempt, not a crashed run
      await store.save(repo, { id, spec, run: finish(spec, started, next, out.ok, out.result ?? "") });
    }
    return "running"; // loop cap reached; the run file is intact and can be driven again
  } finally { active.delete(key); }
}
