// The Tauri file commands behind `gideon memory` and the Memory tab. `scope.rs` keeps every path inside the vault.
import { invoke } from "@tauri-apps/api/core";
import { memoryAll, type MemoryIo } from "./memorycli";
import { recall, packText } from "./recall";

/** A missing file or folder (os error 2 or 3) reads as empty; any other error stops the memory write. */
const missing = (e: unknown) => /os error [23]\b/.test(String(e));
export const memoryIo: MemoryIo = {
  list: (root) => invoke<string[]>("list_files", { root, ext: "md" }).catch((e) => { if (missing(e)) return []; throw e; }),
  read: (path) => invoke<string>("read_text", { path }).catch((e) => { if (missing(e)) return ""; throw e; }),
  write: (path, text) => invoke<void>("write_file", { path, text }),
};

/** Phase 2 context pack: the vault memory relevant to a task, as an envelope of data. Never throws; "" when there is nothing. */
export async function memoryPackFor(vault: string, project: string, task: string): Promise<string> {
  if (!vault || !task.trim()) return "";
  // A slow vault never holds a task back: after 3 s the task goes without memory.
  const timeout = new Promise<string>((ok) => setTimeout(() => ok(""), 3000));
  const pack = memoryAll(memoryIo, vault).then(({ notes }) => packText(recall(notes, { task, project, now: new Date().toISOString() })), () => "");
  return Promise.race([pack, timeout]);
}
