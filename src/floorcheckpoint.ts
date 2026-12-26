// Floor checkpoints (pure: the Tauri calls are passed in; src/floorcheckpointui.ts holds them): runs the pure wscheckpoint.ts over the app's git-only command (`git_run`, src-tauri/src/gitcmd.rs) and logs each capture in the run log.
// Best effort: a failure never stops the floor action, but it is written to the run log as `checkpoint.failed` so the trail shows the gap.
// Nothing here restores a checkpoint; restore needs its own approval step, and git_run does not allow the restore commands.
import { capture, type Git, type Kind } from "./wscheckpoint.ts";
import type { RunRow } from "./runlogio.ts";

export type Invoke = (cmd: string, args: Record<string, unknown>) => Promise<{ code: number; stdout: string; stderr: string }>;

/** The repo's .paddock folder holds the throwaway index; one small file per floor, reused by every capture of that floor. */
export const indexFile = (repo: string, task: string) => `${repo}/.paddock/gideon-index-${task}`;

/** A floor name made safe for a checkpoint task id and a ref: starts with a letter or digit, only [A-Za-z0-9._-], at most 64, no trailing dot, no ".lock", no Windows device name. */
export const safeTask = (name: string): string => {
  let t = name.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[^A-Za-z0-9]+/, "").replace(/\.\.+/g, ".").slice(0, 64).replace(/[.-]+$/, "");
  t = t.replace(/\.lock$/i, "-lock");
  if (!t) t = "floor";
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(t)) t = `f-${t}`;
  if (t === name) return t;
  // Changed by the clean-up: add a short hash of the original so two names never share an id (and so a checkpoint ref, and an index file).
  let h = 5381;
  for (const c of name) h = ((h * 33) ^ c.codePointAt(0)!) >>> 0;
  return `${t.slice(0, 54)}-${h.toString(16).padStart(8, "0")}`;
};

/** Passes the index file to git only when the call sets GIT_INDEX_FILE; any other call runs on the real index. A non-zero exit becomes an error. */
export const runnerFor = (inv: Invoke, cwd: string, index: string): Git => async (args, env) => {
  const r = await inv("git_run", { cwd, args, index: env?.GIT_INDEX_FILE ? index : null });
  if (r.code !== 0) throw new Error(`git ${args[0]} failed: ${(r.stderr || r.stdout).trim().slice(0, 300)}`);
  return r.stdout;
};

/** Snapshot the floor's files (root = the floor's worktree) and log it under the floor's task id in the repo's run log. Never throws.
 *  `inv` calls the git_run command; `append` writes a run-log row. */
export async function floorCheckpoint(inv: Invoke, append: (repo: string, row: RunRow) => Promise<void>, repo: string, root: string, name: string, kind: Kind): Promise<void> {
  const logTask = `floor-${name}`, task = safeTask(name), tmpIndex = indexFile(repo, task);
  try {
    const { checkpoint, event } = await capture(runnerFor(inv, root, tmpIndex), { root, task, kind, tmpIndex });
    await append(repo, { kind: "event", task: logTask, type: event.type, payload: { checkpointTask: task, n: checkpoint.n, kind, ref: checkpoint.ref, tree: checkpoint.tree } });
  } catch (e) {
    console.warn("floor checkpoint failed:", e);
    await append(repo, { kind: "event", task: logTask, type: "checkpoint.failed", payload: { kind, error: String(e instanceof Error ? e.message : e).slice(0, 300) } });
  }
}
