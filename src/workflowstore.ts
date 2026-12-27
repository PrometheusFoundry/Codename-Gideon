// Workflow files: specs and run state under <repo>/.paddock/workflows. File access is injected (like the outcomes log), so this is testable without Tauri.
// A run file holds the spec snapshot and the run state, so a run survives a restart and a later edit of the spec does not change a run in progress.
import { validateSpec, resume, settle, type Run, type Spec, type StepState } from "./workflow.ts";
import type { Registry } from "./skillcontract.ts";

export type RunFile = { id: string; spec: Spec; run: Run; saved: string; head?: string /* repo commit when the run started */ };
export interface WorkflowIo { read(path: string): Promise<string>; write(path: string, text: string): Promise<void>; list(dir: string): Promise<string[]> }

const MAX_RUN_FILES = 100;
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const STATES: StepState[] = ["pending", "waiting-approval", "running", "ok", "failed", "skipped"];
export const dir = (repo: string) => `${repo}/.paddock/workflows`;
const safe = (n: string) => { if (typeof n !== "string" || !NAME.test(n.replace(/\d{14,}$/, "x"))) throw new Error(`unsafe name "${n}"`); return n; };
export const specPath = (repo: string, name: string) => `${dir(repo)}/${safe(name)}.workflow.json`;
export const runPath = (repo: string, id: string) => `${dir(repo)}/runs/${safe(id)}.json`;
/** Name, then the time to the millisecond, then a short random suffix, so two runs started together never share an id. */
export const newRunId = (name: string, now: Date, salt = Math.random().toString(36).slice(2, 6)) => `${safe(name)}-${now.toISOString().replace(/\D/g, "")}-${salt.replace(/[^a-z0-9]/g, "") || "0"}`;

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
    const k = reg.skills.get(s.do);
    return !k ? [`step "${s.id}": "${s.do}" is not a skill in the registry`] : k.status !== "enabled" ? [`step "${s.id}": skill "${s.do}" is ${k.status}, not enabled`] : [];
  });
}

/** Parse a run file; the run must match its own spec and be a state `settle` could have produced. Never throws.
 *  Limit: a plain file cannot prove who approved a step, so someone who can edit the file can set `approved`. The files sit in the user's own repo, which is inside the trust boundary. */
export function parseRunFile(text: string): { file?: RunFile; error?: string } {
  try {
    const f = JSON.parse(text) as RunFile;
    if (!f || typeof f.id !== "string" || !NAME.test(f.id.replace(/\d{14,}/, "x")) || typeof f.saved !== "string" || !f.spec || !f.run) return { error: "missing or unsafe id, saved time, spec or run" };
    const errs = validateSpec(f.spec);
    if (errs.length) return { error: errs[0] };
    if (typeof f.spec.name !== "string" || !NAME.test(f.spec.name) || f.run.name !== f.spec.name) return { error: "run name does not match the spec name" };
    const ids = f.spec.steps.map((s) => s.id);
    if (typeof f.run.steps !== "object" || !f.run.steps || Object.keys(f.run.steps).length !== ids.length) return { error: "run steps do not match the spec" };
    for (const sp of f.spec.steps) {
      const st = f.run.steps[sp.id];
      if (!st || !STATES.includes(st.state) || !Number.isInteger(st.attempts) || st.attempts < 0) return { error: `bad state for step "${sp.id}"` };
      if (st.approved && !sp.approve) return { error: `step "${sp.id}" is marked approved but needs no approval` };
      if (["ok", "failed", "running"].includes(st.state) && sp.approve && !st.approved && st.state !== "failed") return { error: `step "${sp.id}" ran without approval` };
      if (["ok", "failed", "running", "waiting-approval"].includes(st.state) && (sp.needs ?? []).some((n) => !["ok", "failed", "skipped"].includes(f.run.steps[n].state))) return { error: `step "${sp.id}" is ahead of its needs` };
    }
    const settled = settle(f.spec, f.run);
    if (settled.status !== f.run.status || ids.some((id) => settled.steps[id].state !== f.run.steps[id].state)) return { error: "run state is not consistent with its spec" };
    return { file: f };
  } catch { return { error: "not valid JSON" }; }
}

export function makeStore(io: WorkflowIo, now: () => Date = () => new Date()) {
  const queues = new Map<string, Promise<unknown>>(); // one write at a time per run, so a resume cannot overwrite a newer save
  const save = async (repo: string, f: Omit<RunFile, "saved">) => {
    const path = runPath(repo, f.id), job = (queues.get(path) ?? Promise.resolve()).catch(() => {}).then(() => io.write(path, JSON.stringify({ ...f, saved: now().toISOString() }, null, 1) + "\n"));
    queues.set(path, job);
    return job;
  };
  /** Load, change and save one run inside the same queued job, so a concurrent save (such as an Approve click) is never overwritten by a stale copy. Throws if the file cannot be read or `fn` throws. */
  const update = (repo: string, id: string, fn: (f: RunFile) => Run): Promise<RunFile> => {
    const path = runPath(repo, id), job = (queues.get(path) ?? Promise.resolve()).catch(() => {}).then(async () => {
      const r = parseRunFile(await io.read(path).catch(() => ""));
      if (!r.file) throw new Error(r.error ?? "run file cannot be read");
      const f = { ...r.file, run: fn(r.file), saved: now().toISOString() };
      await io.write(path, JSON.stringify(f, null, 1) + "\n");
      return f;
    });
    queues.set(path, job);
    return job;
  };
  const load = async (repo: string, id: string) => parseRunFile(await io.read(runPath(repo, id)).catch(() => ""));
  /** Every readable run, newest first, plus the files that could not be read (reported, never dropped silently). */
  const list = async (repo: string) => {
    const names = (await io.list(`${dir(repo)}/runs`).catch(() => [])).filter((n) => n.endsWith(".json")).sort().reverse().slice(0, MAX_RUN_FILES); // ids start with the workflow name then the start time; cap the cost of each poll
    const runs: RunFile[] = [], bad: { file: string; error: string }[] = [];
    for (const n of names) {
      const r = parseRunFile(await io.read(`${dir(repo)}/runs/${n}`).catch(() => ""));
      if (r.file && `${r.file.id}.json` === n) runs.push(r.file); else bad.push({ file: n, error: r.error ?? "file name does not match the run id" });
    }
    return { runs: runs.sort((a, b) => (a.saved < b.saved ? 1 : a.saved > b.saved ? -1 : a.id < b.id ? -1 : 1)), bad };
  };
  /** Call once at start, before any executor runs. Resumes every run saved as running that actually changes; a failed write is reported and does not stop the others. */
  const resumeAll = async (repo: string): Promise<{ resumed: string[]; failed: string[] }> => {
    const resumed: string[] = [], failed: string[] = [];
    for (const f of (await list(repo)).runs) {
      if (f.run.status !== "running") continue;
      const run = resume(f.spec, f.run);
      if (JSON.stringify(run) === JSON.stringify(f.run)) continue;
      try { await update(repo, f.id, (x) => resume(x.spec, x.run)); resumed.push(f.id); } catch { failed.push(f.id); } // from the fresh file, so an Approve made meanwhile survives
    }
    return { resumed, failed };
  };
  /** Names of the saved workflow specs in this repo (files named <name>.workflow.json). */
  const specs = async (repo: string) => (await io.list(dir(repo)).catch(() => [] as string[])).filter((n) => n.endsWith(".workflow.json")).map((n) => n.slice(0, -14)).filter((n) => NAME.test(n)).sort();
  return { save, update, load, list, resumeAll, specs };
}

export type RunView = { id: string; name: string; status: Run["status"]; saved: string; steps: { id: string; do: string; verify?: string; state: StepState; attempts: number }[]; done: number };
/** What the Workflows tab shows for one run: no logic beyond counting. */
export const describeRun = (f: RunFile): RunView => ({
  id: f.id, name: f.spec.name, status: f.run.status, saved: f.saved, done: f.spec.steps.filter((s) => ["ok", "skipped"].includes(f.run.steps[s.id].state)).length,
  steps: f.spec.steps.map((s) => ({ id: s.id, do: s.do, verify: s.verify, state: f.run.steps[s.id].state, attempts: f.run.steps[s.id].attempts })),
});
