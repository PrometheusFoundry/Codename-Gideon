// Run log feed (T3 Code T5): plain-English lines for the rows of the run log, and the merge of several logs into one list. Pure: the Tauri call is passed in.
// Read-only. Rows are shown only when the Rust side says the chain is intact; a damaged log is reported, never half-shown.
import type { RunRow } from "./runlogio.ts";

export interface FeedRow { seq: number; ts: string; kind: RunRow["kind"]; task: string; id: string; type: string; payload: Record<string, unknown> | null; destructive: boolean }
export interface Tail { total: number; chainOk: boolean; error: string | null; rows: FeedRow[] }
export interface Line { repo: string; ts: string; seq: number; text: string; tone: "info" | "warn" | "error" }
export interface Feed { lines: Line[]; problems: { repo: string; why: string }[]; total: number }
export type Invoke = (cmd: string, args: Record<string, unknown>) => Promise<unknown>;

const WHAT: Record<string, string> = { "floor.land": "Landing a floor", "floor.discard": "Discarding a floor", "floor.created": "Floor created" };
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** One plain sentence for a row. Unknown types are shown by their name, never hidden. */
export function describeRow(r: FeedRow): { text: string; tone: Line["tone"] } {
  const p = r.payload ?? {}, at = str(p.branch) ? ` (${str(p.branch)})` : "";
  if (r.type.startsWith("mission.")) return { text: str(p.text) || r.type, tone: r.type === "mission.error" ? "error" : r.type === "mission.warn" ? "warn" : "info" };
  if (r.type.startsWith("checkpoint.")) return { text: `Checkpoint ${r.type.slice(11)}${str(p.error) ? `: ${str(p.error)}` : ""}`, tone: r.type === "checkpoint.failed" ? "error" : "info" };
  const what = WHAT[r.type] ?? r.type;
  if (r.kind === "effect_start") return { text: `${what}${at} started`, tone: "info" };
  if (r.kind === "effect_done") return { text: `${what}${at} finished${str(p.result) ? `: ${str(p.result)}` : ""}`, tone: str(p.result) === "reviewed-by-user" ? "warn" : "info" };
  return { text: `${what}${at}`, tone: "info" };
}

/** The mission event that goes into the run log (one row per Activity entry that belongs to a console). */
export const missionRow = (node: string, text: string, kind: "info" | "warn" | "error"): RunRow => ({ kind: "event", task: `node-${node}`, type: `mission.${kind === "info" ? "note" : kind}`, payload: { text: text.slice(0, 240) } });

const same = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

/** Reads the last rows of each repo's log (the same folder written two ways counts once) and merges them, newest first. Never throws, never writes. */
export async function readFeed(inv: Invoke, repos: string[], limit = 200): Promise<Feed> {
  const lines: Line[] = [], problems: Feed["problems"] = [], seen = new Set<string>();
  let total = 0;
  for (const repo of repos.filter(Boolean)) {
    if (seen.has(same(repo))) continue;
    seen.add(same(repo));
    try {
      const t = (await inv("runlog_read", { repo, limit })) as Tail;
      total += t.total;
      if (!t.chainOk) problems.push({ repo, why: t.error ?? "the chain check failed" });
      for (const r of t.rows) lines.push({ repo, ts: r.ts, seq: r.seq, ...describeRow(r) });
    } catch (e) { problems.push({ repo, why: `could not read it: ${String(e).slice(0, 200)}` }); }
  }
  lines.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : a.repo === b.repo ? b.seq - a.seq : 0));
  return { lines: lines.slice(0, limit), problems, total };
}
