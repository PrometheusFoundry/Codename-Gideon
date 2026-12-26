// Workflow executor: starts a run from a saved spec and drives it one step at a time. The step runner is injected (the app passes the orchestrator's skill call), so this is testable without Tauri.
// One step runs at a time (one primary task). State is saved before and after every step, so a crash leaves a `running` step that `resumeAll` returns to pending.
import { startRun, ready, begin, finish, MAX_STEPS, MAX_RETRY, type Run, type Step } from "./workflow.ts";
import { parseSpec, checkSkills, specPath, runPath, newRunId, type WorkflowIo, type makeStore } from "./workflowstore.ts";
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
  if (await io.read(runPath(repo, id)).then(() => true, () => false)) return { errors: ["a run with this id already exists; try again"] };
  await store.save(repo, { id, spec, run: startRun(spec) });
  return { id, errors: [] };
}

const active = new Set<string>();

/** Run every ready step in order until the run is done, failed, or waiting for approval. A second call for the same run while one is active returns at once.
 *  A step is at-least-once: if the save after a step fails, the file still says running and a restart runs the step again. "interrupted" means a step is stuck as running (call resumeAll first). */
export async function drive(store: Store, repo: string, id: string, runner: StepRunner): Promise<Run["status"] | "busy" | "unreadable" | "interrupted"> {
  const key = `${repo}\0${id}`;
  if (active.has(key)) return "busy";
  active.add(key);
  try {
    for (let i = 0; i < MAX_STEPS * (MAX_RETRY + 1); i++) {
      const { file } = await store.load(repo, id);
      if (!file) return "unreadable";
      const next = ready(file.spec, file.run)[0]; // a waiting run can still have ready steps on another branch
      if (!next) return Object.values(file.run.steps).some((x) => x.state === "running") ? "interrupted" : file.run.status;
      let attempt = 0, step: Step | undefined;
      try { await store.update(repo, id, (f) => { const r = begin(f.spec, f.run, next); attempt = r.steps[next].attempts; step = f.spec.steps.find((s) => s.id === next); return r; }); }
      catch { continue; } // the run changed under us (not ready any more); look again
      let out: { ok: boolean; result?: string };
      try { out = await runner(step!, { runId: id, attempt }); }
      catch (e) { out = { ok: false, result: e instanceof Error ? e.message : String(e) }; } // a throwing runner is a failed attempt, not a crashed run
      try { await store.update(repo, id, (f) => finish(f.spec, f.run, next, out.ok, out.result ?? "")); } // applied to the freshly loaded run, so a concurrent approval survives
      catch { return "unreadable"; }
    }
    const last = (await store.load(repo, id)).file;
    return last ? last.run.status : "unreadable";
  } finally { active.delete(key); }
}
