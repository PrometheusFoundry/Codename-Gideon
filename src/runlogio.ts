// Run log from the UI side: one call per row, appended in Rust (gideon-core runlog.rs, `runlog_append` in src-tauri/src/task_cmd.rs) to <repo>/.paddock/gideon-runlog.jsonl.
// Best effort like outlog.ts: never throws, rows go out in the order they were made. Validation, redaction and the hash chain are in Rust.
import { invoke } from "@tauri-apps/api/core";

export interface RunRow { kind: "command" | "event" | "effect_start" | "effect_done"; task: string; id?: string; type: string; payload?: Record<string, unknown>; destructive?: boolean }

let chain: Promise<unknown> = Promise.resolve();

export const appendRun = (repo: string, row: RunRow): Promise<void> => {
  const job = chain.then(() => invoke<void>("runlog_append", { repo, row })).catch((e) => { console.warn("run log failed:", e); });
  chain = job;
  return job;
};

/** Ids for effects that happen once per action: the same text twice would be a retry. */
export const effectId = (what: string, subject: string, at = Date.now()) => `${what}-${subject}-${at}`.slice(0, 120);
