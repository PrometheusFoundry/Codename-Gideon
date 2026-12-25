// Agent run history derived from the outcomes log (no new store, so there is one source of truth). Pure; no I/O.
// Idea from FounderOS (concept only): see each agent's activity, health and cost, and one timeline of what happened.
import { isFail, type OutcomeIn } from "./agile.ts";
import { personaFor } from "./personas.ts";

export type AgentStat = {
  role: string; runs: number; last: number; models: string[]; tokens: number;
  verdicts: Record<string, number>; failed: number;
  health: "ok" | "watch" | "failing" | "new";
};
const BAD = { test: (v: string) => isFail(v) || /discard/i.test(v) }; // the app's own fail test, plus a discarded approval

/** One row per role, busiest first. Health: "new" under 3 runs with a verdict; "failing" when at least half of the last 5 verdicts are bad; "watch" when one of the last five is bad. */
export function agentStats(rows: OutcomeIn[]): AgentStat[] {
  const by = new Map<string, OutcomeIn[]>();
  for (const r of rows) if (r.role) { const l = by.get(r.role); if (l) l.push(r); else by.set(r.role, [r]); }
  return [...by.entries()].map(([role, rs]) => {
    rs = [...rs].sort((a, b) => a.at - b.at);
    const verdicts: Record<string, number> = {};
    for (const r of rs) if (r.verdict) verdicts[r.verdict] = (verdicts[r.verdict] ?? 0) + 1;
    const recent = rs.slice(-5).filter((r) => r.verdict), bad = recent.filter((r) => BAD.test(r.verdict)).length;
    const failed = rs.filter((r) => BAD.test(r.verdict)).length;
    const health: AgentStat["health"] = rs.filter((r) => r.verdict).length < 3 ? "new" : recent.length && bad * 2 >= recent.length ? "failing" : bad ? "watch" : "ok";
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

export type Record5 = { health: AgentStat["health"]; runs: number; failed: number };
/** Run record per persona id (the hive and matrix key), folding every role that maps to the same persona into one. */
export function crewRecord(rows: OutcomeIn[]): Record<string, Record5> {
  const out: Record<string, Record5> = {};
  for (const s of agentStats(rows.filter((r) => r.role).map((r) => ({ ...r, role: personaFor(r.role).id })))) out[s.role] = { health: s.health, runs: s.runs, failed: s.failed };
  return out;
}
