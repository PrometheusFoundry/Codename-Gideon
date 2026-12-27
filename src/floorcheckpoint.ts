// Floor checkpoints (pure: the Tauri calls are passed in; src/floorcheckpointui.ts holds them): runs the pure wscheckpoint.ts over the app's git-only command (`git_run`, src-tauri/src/gitcmd.rs) and logs each capture in the run log.
// Best effort: a failure never stops the floor action, but it is written to the run log as `checkpoint.failed` so the trail shows the gap.
// Restore is the one exception: floorRestore below asks the person first, and its four git steps go to the separate git_restore command (floors only); git_run still refuses them.
import { capture, diff, list, restore, type Checkpoint, type Git, type Kind } from "./wscheckpoint.ts";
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

/** Like runnerFor, but the restore steps (put a tree back, clean, reset, staged-change list) go to `git_restore`, which only runs inside a floor and takes no index file. */
export const restoreRunnerFor = (inv: Invoke, cwd: string, index: string): Git => {
  const base = runnerFor(inv, cwd, index);
  return async (args, env) => {
    const step = (args[0] === "read-tree" && args[1] === "--reset") || args[0] === "clean" || args[0] === "reset" || args[0] === "diff";
    if (!step) return base(args, env);
    const r = await inv("git_restore", { cwd, args });
    if (r.code !== 0) throw new Error(`git ${args[0]} failed: ${(r.stderr || r.stdout).trim().slice(0, 300)}`);
    return r.stdout;
  };
};

export type RestoreResult = { ok: boolean; message: string };
/** Put a floor's files back to a saved checkpoint, after the person has seen what changes and said yes. `pick` chooses a checkpoint (or null to cancel); `confirm` shows the text and returns the person's answer.
 *  The run log gets effect_start (destructive) before and effect_done after, so a crash in the middle is listed by PHOENIX at the next start. Work no checkpoint holds is saved as a "pre-restore" checkpoint first. Never throws. */
export async function floorRestore(inv: Invoke, append: (repo: string, row: RunRow) => Promise<void>, ui: { pick: (cps: Checkpoint[]) => Promise<Checkpoint | null>; confirm: (text: string) => Promise<boolean> },
  repo: string, root: string, name: string): Promise<RestoreResult> {
  const logTask = `floor-${name}`, task = safeTask(name), tmpIndex = indexFile(repo, task), git = restoreRunnerFor(inv, root, tmpIndex);
  try {
    const cps = await list(git, task);
    if (!cps.length) return { ok: false, message: "This floor has no checkpoints yet." };
    const cp = await ui.pick(cps);
    if (!cp) return { ok: false, message: "Nothing was restored." };
    const files = await diff(git, root, cp, tmpIndex);
    const shown = files.slice(0, 15).map((f) => f.replace(/[\u0000-\u001f\u007f]/g, "?")).join("\n") + (files.length > 15 ? `\n... and ${files.length - 15} more` : "");
    const yes = await ui.confirm(`Restore this floor to checkpoint ${cp.n} (${cp.kind})?\n\n${files.length ? `${files.length} file(s) change:\n${shown}` : "No file differs."}\n\nWork that no checkpoint holds is saved first as a "pre-restore" checkpoint. Your branch and its commits do not move.`);
    if (!yes) return { ok: false, message: "Nothing was restored." };
    const id = `restore-${logTask}-${cp.n}-${Date.now()}`.slice(0, 120);
    await append(repo, { kind: "effect_start", task: logTask, id, type: "checkpoint.restore", destructive: true, payload: { checkpointTask: task, n: cp.n, ref: cp.ref } });
    try {
      const ev = await restore(git, root, cp, { tmpIndex, approved: true });
      await append(repo, { kind: "event", task: logTask, type: ev.type, payload: ev.payload });
      await append(repo, { kind: "effect_done", task: logTask, id, type: "checkpoint.restore", payload: { result: "restored" } });
      return { ok: true, message: `Restored checkpoint ${cp.n}.` };
    } catch (e) {
      const why = String(e instanceof Error ? e.message : e).slice(0, 300);
      await append(repo, { kind: "effect_done", task: logTask, id, type: "checkpoint.restore", payload: { result: `failed: ${why}` } });
      return { ok: false, message: why };
    }
  } catch (e) { return { ok: false, message: String(e instanceof Error ? e.message : e).slice(0, 300) }; }
}
