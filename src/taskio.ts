// Phase 3 task continuity: where a task record is written. The record and its note are built by the pure taskrecord.ts; the files are
// written by the `task_files` command in Rust (gideon-core taskrecord.rs, scope-checked in src-tauri/src/task_cmd.rs). The old TS logic is gone (0.9.61);
// only the frozen parity fixtures in tests/fixtures/parity/taskrecord remember it.
import { invoke } from "@tauri-apps/api/core";
import type { TaskRecord } from "./taskrecord";

/**
 * Write a task record: `<repo>/.paddock/tasks/<id>.json` and the vault task note under the project's Tasks folder. GIDEON's own
 * tasks (`gideon: true`) also write `.paddock/tasks/CURRENT.md`, which Continue from handoff reads first, and refresh the generated
 * "Current state" block at the top of an existing HANDOFF.md (the rest of the file is kept). Team runs and the pipeline work in
 * their own worktrees and never touch either. Best effort: a failed write never stops the work.
 */
export async function writeTaskFiles(cwd: string, vault: string, rec: TaskRecord, opts: { gideon?: boolean } = {}): Promise<void> {
  try { await invoke("task_files", { cwd, vault, record: rec, gideon: !!opts.gideon }); } catch { /* the run log and the chat report still say what happened */ }
}
