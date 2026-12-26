// Floor checkpoints from the UI side: runs the pure wscheckpoint.ts over the app's git-only command (`git_run`, src-tauri/src/gitcmd.rs) and logs each capture in the run log.
// Best effort: a failure is written to the console and never stops the floor action. Nothing here restores a checkpoint; restore needs its own approval step.
import { invoke } from "@tauri-apps/api/core";
import { capture, type Git, type Kind } from "./wscheckpoint";
import { appendRun } from "./runlogio";

/** The repo's .paddock folder holds the throwaway index; one file per floor. */
const indexFile = (repo: string, task: string) => `${repo}/.paddock/gideon-index-${task}`;

function runnerFor(cwd: string, index: string): Git {
  return async (args, env) => {
    const r = await invoke<{ code: number; stdout: string; stderr: string }>("git_run", { cwd, args, index: env?.GIT_INDEX_FILE ? index : null });
    if (r.code !== 0) throw new Error(`git ${args[0]} failed: ${(r.stderr || r.stdout).trim().slice(0, 300)}`);
    return r.stdout;
  };
}

/** Snapshot the floor's files (root = the floor's worktree) and log it under the floor's task id in the repo's run log. Never throws. */
export async function floorCheckpoint(repo: string, root: string, name: string, kind: Kind): Promise<void> {
  const task = `floor-${name}`;
  try {
    const { checkpoint, event } = await capture(runnerFor(root, indexFile(repo, name)), { root, task: name, kind, tmpIndex: indexFile(repo, name) });
    await appendRun(repo, { kind: "event", task, type: event.type, payload: { n: checkpoint.n, kind, ref: checkpoint.ref, tree: checkpoint.tree } });
  } catch (e) { console.warn("floor checkpoint failed:", e); }
}
