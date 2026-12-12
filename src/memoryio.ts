// Memory runs in Rust (gideon-core, `memory` command in src-tauri/src/memory_cmd.rs): file access is scope-checked there and
// one memory operation runs at a time. These wrappers keep the call shapes the UI had; the old TS logic is gone (0.9.61), only the frozen parity fixtures in tests/fixtures/parity remember it.
import { invoke } from "@tauri-apps/api/core";
import type { Memory } from "./memory";
import type { LProposal } from "./learning";
import type { MemoryCaller } from "./memorycli";

/** A rejected invoke arrives as a plain string; callers read `.message`, so rethrow it as an Error. */
export const call = <T>(op: string, args: Record<string, unknown>) =>
  invoke<T>("memory", { op, args }).catch((e) => { throw e instanceof Error ? e : new Error(String(e)); });

export const memoryCommand = (caller: MemoryCaller, pos: string[], flags: Record<string, string>) => call<string>("command", { caller, pos, flags });
export const memoryAll = (vault: string) => call<{ notes: Memory[]; unreadable: number }>("all", { vault });
export const openProposals = (vault: string) => call<LProposal[]>("openProposals", { vault });
export const recordCorrection = (vault: string, text: string, task: string, session: string) => call<void>("recordCorrection", { vault, text, task, session });
/** Every 5th finished mission Rust runs the learning pass; it reads the outcomes log itself (scope-checked), only when the pass is due. */
export const missionFinished = (vault: string, outcomesPath: string) => call<void>("missionFinished", { vault, outcomesPath });

/** Phase 2 context pack: the vault memory relevant to a task, as an envelope of data. Never throws; "" when there is nothing. */
export async function memoryPackFor(vault: string, project: string, task: string): Promise<string> {
  if (!vault || !task.trim()) return "";
  // A slow vault never holds a task back: after 3 s the task goes without memory.
  const timeout = new Promise<string>((ok) => setTimeout(() => ok(""), 3000));
  return Promise.race([call<string>("pack", { vault, project, task }).catch(() => ""), timeout]);
}
