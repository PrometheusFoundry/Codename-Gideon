// GAIL Phase 1: where checkpoints are written. The pure model is checkpoint.ts. Best effort: a failed read or write never stops a task.
import { invoke } from "@tauri-apps/api/core";
import { addCheckpoint, checkpointPath, parseCheckpoints, serializeCheckpoints } from "./checkpoint";
import type { TaskRecord } from "./taskrecord";

/** Appends one checkpoint for `rec` to `<cwd>/.paddock/tasks/<id>.checkpoints.json`. `head` is the repository HEAD, when known. */
export function saveCheckpoint(cwd: string, rec: TaskRecord, head?: string, tokensLeft?: number): Promise<void> {
  const path = checkpointPath(cwd, rec.id);
  const run = async () => {
    try {
      const old = parseCheckpoints(await invoke<string>("read_text", { path }).catch(() => ""));
      const cps = addCheckpoint(old, rec, { at: new Date().toISOString(), gitRef: head, tokensLeft });
      await invoke("write_file", { path, text: serializeCheckpoints(cps) });
    } catch { /* the task record and the handoff still say where the task stands */ }
  };
  // Writers for one file run one after the other, so two overlapping task-end writes cannot both read the same old list.
  const next = (queue.get(path) ?? Promise.resolve()).then(run);
  queue.set(path, next);
  void next.then(() => { if (queue.get(path) === next) queue.delete(path); });
  return next;
}
const queue = new Map<string, Promise<void>>();
