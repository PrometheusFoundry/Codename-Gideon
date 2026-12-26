// Tauri adapter for the workflow store: the app's own read_text, write_file and list_dir commands. No new Rust.
import { invoke } from "@tauri-apps/api/core";
import { makeStore, type WorkflowIo } from "./workflowstore";

export const workflowIo: WorkflowIo = {
  read: (path) => invoke<string>("read_text", { path }),
  write: (path, text) => invoke<void>("write_file", { path, text }),
  list: async (dir) => (await invoke<{ name: string; dir: boolean }[]>("list_dir", { path: dir })).filter((e) => !e.dir).map((e) => e.name),
};
export const workflowStore = makeStore(workflowIo);
