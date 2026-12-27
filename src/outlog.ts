// The outcomes log is appended in Rust (gideon-core outcomes.rs, `outcome_append` in src-tauri/src/task_cmd.rs): validation, redaction, the hash chain,
// rotation to unique archives and the scope check all happen there, one append at a time. The old TS appender (makeAppender in outcomes.ts) is no longer called.
import { invoke } from "@tauri-apps/api/core";
import { parseOutcomes, type OutcomeIn } from "./agile.ts";

let chain: Promise<unknown> = Promise.resolve();

/** Append one outcome row to <repo>/.paddock/gideon-outcomes.jsonl (rotates to unique archives). Never throws. Calls run in the order they were made. */
export const appendOutcome = (repo: string, partial: unknown): Promise<void> => {
  const job = chain.then(() => invoke<void>("outcome_append", { repo, row: partial })).catch((e) => { console.warn("outcome log failed:", e); });
  chain = job;
  return job;
};

/** The project's current outcomes log; empty when there is none. shortcut: rotated archives are not read, add them when advice goes quiet after a rotation. */
export const readOutcomes = async (repo: string): Promise<OutcomeIn[]> =>
  repo ? parseOutcomes(await invoke<string>("read_text", { path: `${repo}/.paddock/gideon-outcomes.jsonl` }).catch(() => ""), repo) : [];
