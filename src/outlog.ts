import { invoke } from "@tauri-apps/api/core";
import { makeAppender } from "./outcomes";

/** Append one outcome row to <repo>/.paddock/gideon-outcomes.jsonl (rotates to unique archives). Never throws. */
export const appendOutcome = makeAppender({
  read: (path) => invoke<string>("read_text", { path }),
  write: (path, text) => invoke("write_file", { path, text }),
});
