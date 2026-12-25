// Workflow files: specs and run state under <repo>/.paddock/workflows. File access is injected (like the outcomes log), so this is testable without Tauri.
// A run file holds the spec snapshot and the run state, so a run survives a restart and a later edit of the spec does not change a run in progress.
import { validateSpec, resume, type Run, type Spec, type StepState } from "./workflow.ts";
import type { Registry } from "./skillcontract.ts";

export type RunFile = { id: string; spec: Spec; run: Run; saved: string };
export interface WorkflowIo { read(path: string): Promise<string>; write(path: string, text: string): Promise<void>; list(dir: string): Promise<string[]> }

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const STATES: StepState[] = ["pending", "waiting-approval", "running", "ok", "failed", "skipped"];
export const dir = (repo: string) => `${repo}/.paddock/workflows`;
export const specPath = (repo: string, name: string) => `${dir(repo)}/${name}.workflow.json`;
export const runPath = (repo: string, id: string) => `${dir(repo)}/runs/${id}.json`;
export const newRunId = (name: string, now: Date) => `${name}-${now.toISOString().replace(/\D/g, "").slice(0, 14)}`;

/** Parse and check a spec file. Never throws. */
export function parseSpec(text: string): { spec?: Spec; errors: string[] } {
  let j: unknown;
  try { j = JSON.parse(text); } catch { return { errors: ["not valid JSON"] }; }
  if (!j || typeof j !== "object" || Array.isArray(j)) return { errors: ["a workflow must be a JSON object"] };
  const spec = j as Spec;
  if (typeof spec.name !== "string" || !NAME.test(spec.name)) return { errors: ["name must be lowercase letters, digits and hyphens"] };
  const errors = validateSpec(spec);
  return errors.length ? { errors } : { spec, errors };
}

/** Every step's `do` must name an enabled skill in the registry, so each step maps to a reviewed, versioned capability. */
export function checkSkills(spec: Spec, reg: Registry): string[] {
  return spec.steps.flatMap((s) => {
    const k = Object.hasOwn(Object.fromEntries(reg.skills), s.do) ? reg.skills.get(s.do) : undefined;
    return !k ? [`step "${s.id}": "${s.do}" is not a skill in the registry`] : k.status !== "enabled" ? [`step "${s.id}": skill "${s.do}" is ${k.status}, not enabled`] : [];
  });
}

/** Parse a run file; the run must match its own spec exactly. Never throws. */
export function parseRunFile(text: string): { file?: RunFile; error?: string } {
  try {
    const f = JSON.parse(text) as RunFile;
    if (!f || typeof f.id !== "string" || !f.spec || !f.run) return { error: "missing id, spec or run" };
    const errs = validateSpec(f.spec);
    if (errs.length) return { error: errs[0] };
    const ids = f.spec.steps.map((s) => s.id);
    if (typeof f.run.steps !== "object" || !f.run.steps || Object.keys(f.run.steps).length !== ids.length) return { error: "run steps do not match the spec" };
    for (const id of ids) {
      const st = f.run.steps[id];
      if (!st || !STATES.includes(st.state) || !Number.isInteger(st.attempts) || st.attempts < 0) return { error: `bad state for step "${id}"` };
    }
    return { file: f };
  } catch { return { error: "not valid JSON" }; }
}

export function makeStore(io: WorkflowIo, now: () => Date = () => new Date()) {
  const save = async (repo: string, f: Omit<RunFile, "saved">) => io.write(runPath(repo, f.id), JSON.stringify({ ...f, saved: now().toISOString() }, null, 1) + "\n");
  return {
    save,
    async load(repo: string, id: string) { return parseRunFile(await io.read(runPath(repo, id)).catch(() => "")); },
    /** Every readable run, newest first, plus the files that could not be read (reported, never dropped silently). */
    async list(repo: string) {
      const names = (await io.list(`${dir(repo)}/runs`).catch(() => [])).filter((n) => n.endsWith(".json"));
      const runs: RunFile[] = [], bad: { file: string; error: string }[] = [];
      for (const n of names) { const r = parseRunFile(await io.read(`${dir(repo)}/runs/${n}`).catch(() => "")); if (r.file) runs.push(r.file); else bad.push({ file: n, error: r.error ?? "unreadable" }); }
      return { runs: runs.sort((a, b) => b.saved.localeCompare(a.saved)), bad };
    },
    /** After a restart: resume every run saved as running (waiting runs need no change), and save it again. Returns the resumed ids. */
    async resumeAll(repo: string): Promise<string[]> {
      const out: string[] = [];
      for (const f of (await this.list(repo)).runs) {
        if (f.run.status !== "running") continue;
        await save(repo, { id: f.id, spec: f.spec, run: resume(f.spec, f.run) });
        out.push(f.id);
      }
      return out;
    },
  };
}
