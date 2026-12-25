// Agent run history derived from the outcomes log (no new store, so there is one source of truth). Pure; no I/O.
// Idea from FounderOS (concept only): see each agent's activity, health and cost, and one timeline of what happened.
import type { OutcomeIn } from "./agile";

export type AgentStat = {
  role: string; runs: number; last: number; models: string[]; tokens: number;
  verdicts: Record<string, number>; failed: number;
  health: "ok" | "watch" | "failing" | "new";
};
const BAD = /fail|reject|discard|blocked|error/i;

/** One row per role, busiest first. Health: "new" under 3 runs; "failing" when at least half of the last 5 verdicts are bad; "watch" when one or more is bad or warnings pile up. */
export function agentStats(rows: OutcomeIn[]): AgentStat[] {
  const by = new Map<string, OutcomeIn[]>();
  for (const r of rows) by.set(r.role, [...(by.get(r.role) ?? []), r]);
  return [...by.entries()].map(([role, rs]) => {
    rs = [...rs].sort((a, b) => a.at - b.at);
    const verdicts: Record<string, number> = {};
    for (const r of rs) if (r.verdict) verdicts[r.verdict] = (verdicts[r.verdict] ?? 0) + 1;
    const recent = rs.slice(-5).filter((r) => r.verdict), bad = recent.filter((r) => BAD.test(r.verdict)).length;
    const failed = rs.filter((r) => BAD.test(r.verdict)).length;
    const health: AgentStat["health"] = rs.length < 3 ? "new" : recent.length && bad * 2 >= recent.length ? "failing" : bad ? "watch" : "ok";
    return { role, runs: rs.length, last: rs[rs.length - 1].at, models: [...new Set(rs.map((r) => r.model))], tokens: rs.reduce((n, r) => n + (r.tokens ?? 0), 0),
      verdicts, failed, health };
  }).sort((a, b) => b.runs - a.runs || a.role.localeCompare(b.role));
}

export type TimelineEntry = { at: number; line: string; bad: boolean };
/** Newest first. One readable line per outcome. */
export function timeline(rows: OutcomeIn[], limit = 50): TimelineEntry[] {
  return [...rows].sort((a, b) => b.at - a.at).slice(0, limit).map((r) => ({
    at: r.at, bad: BAD.test(r.verdict),
    line: `${r.kind} · ${r.role} on ${r.model}${r.verdict ? " → " + r.verdict : ""}${r.mission ? " (" + r.mission + ")" : ""}${r.tokens ? ` · ${r.tokens} tokens` : ""}`,
  }));
}
