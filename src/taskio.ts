// Phase 3 task continuity: where a task record is written. The record and its note are built by the pure taskrecord.ts.
import { invoke } from "@tauri-apps/api/core";
import { renderTaskNote, taskNotePath, currentStateBlock, mergeHandoff, serializeRecord, type TaskRecord } from "./taskrecord";

/**
 * Write a task record: `<repo>/.paddock/tasks/<id>.json` and the vault task note under the project's Tasks folder. GIDEON's own
 * tasks (`gideon: true`) also write `.paddock/tasks/CURRENT.md`, which Continue from handoff reads first, and refresh the generated
 * "Current state" block at the top of an existing HANDOFF.md (the rest of the file is kept). Team runs and the pipeline work in
 * their own worktrees and never touch either. Best effort: a failed write never stops the work.
 */
export async function writeTaskFiles(cwd: string, vault: string, rec: TaskRecord, opts: { gideon?: boolean } = {}): Promise<void> {
  try {
    const dir = `${cwd}/.paddock`, note = renderTaskNote(rec), file = rec.id.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "_").slice(0, 80);
    await invoke("write_file", { path: `${dir}/.gitignore`, text: "*\n" }).catch(() => {});
    await invoke("write_file", { path: `${dir}/tasks/${file}.json`, text: serializeRecord(rec) });
    if (vault) await invoke("write_file", { path: `${vault}/${taskNotePath(rec)}`, text: note }).catch(() => {});
    if (opts.gideon) {
      await invoke("write_file", { path: `${dir}/tasks/CURRENT.md`, text: note });
      const handoff = await invoke<string>("read_text", { path: `${cwd}/HANDOFF.md` }).catch(() => "");
      if (handoff) await invoke("write_file", { path: `${cwd}/HANDOFF.md`, text: mergeHandoff(handoff, currentStateBlock(rec)) });
    }
  } catch { /* the run log and the chat report still say what happened */ }
}
