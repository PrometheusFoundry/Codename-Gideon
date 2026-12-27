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
  for (const r of rows) if (r.role && r.kind !== "run") { const l = by.get(r.role); if (l) l.push(r); else by.set(r.role, [r]); }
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
  return rows.filter((r) => r.kind !== "run").sort((a, b) => b.at - a.at).slice(0, limit).map((r) => ({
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

// ----- Quality, not volume: how often an agent's work ends verified, what that costs, how often it is redone or moved up -----
// Reads kind "run" rows (one per sub-agent run), "mission" rows (the task verdict) and "dispatch" rows (escalation, difficulty score).
// An agent is never ranked by how many tasks it ran or how fast it was. A task is keyed by project and task id, so two consoles or projects never merge.
export type Quality = {
  id: string; tasks: number; judged: number; verified: number; verifiedRate?: number; runs: number; failedRuns: number;
  costUsd?: number; unpriced: number /* runs in judged tasks with no price */; costPerVerified?: number;
  rework: number /* share of judged tasks where a failed or stopped run was followed by another run of this agent */;
  escalations: number; avgSecs?: number; avgScore?: number /* mean difficulty of what it was given (0 to 10) */; models: string[]; enough: boolean;
};
export const MIN_TASKS = 5; // judged tasks below this: shown as "not enough data" and sorted last
const key = (r: OutcomeIn) => `${r.project}|${r.task ?? r.mission ?? "?" + r.at}`;

export function qualityStats(rows: OutcomeIn[]): Quality[] {
  const verdictOf = new Map<string, string>();
  for (const r of [...rows].sort((a, b) => a.at - b.at)) if (r.kind === "mission" && (r.task ?? r.mission)) verdictOf.set(key(r), r.verdict);
  const id = (role: string) => personaFor(role).id;
  const by = new Map<string, { runs: OutcomeIn[]; esc: number; scores: number[] }>();
  const slot = (k: string) => by.get(k) ?? by.set(k, { runs: [], esc: 0, scores: [] }).get(k)!;
  for (const r of rows) {
    if (r.kind === "run" && r.role) slot(id(r.role)).runs.push(r);
    else if (r.kind === "dispatch" && r.role) { const s = slot(id(r.role)); if (r.escalation) s.esc++; if (r.score !== undefined) s.scores.push(r.score); }
  }
  return [...by.entries()].filter(([, v]) => v.runs.length).map(([pid, { runs, esc, scores }]) => {
    const perTask = new Map<string, OutcomeIn[]>();
    for (const r of runs) (perTask.get(key(r)) ?? perTask.set(key(r), []).get(key(r))!).push(r);
    const judged = [...perTask.keys()].filter((k) => verdictOf.has(k)), verified = judged.filter((k) => verdictOf.get(k) === "verified").length;
    const jr = judged.flatMap((k) => perTask.get(k)!), priced = jr.filter((r) => r.cost !== undefined), costUsd = priced.length ? priced.reduce((a, r) => a + (r.cost ?? 0), 0) : undefined;
    const redone = judged.filter((k) => { const l = [...perTask.get(k)!].sort((a, b) => a.at - b.at); return l.some((r, i) => BAD.test(r.verdict) && i < l.length - 1); }).length;
    const timed = runs.filter((r) => r.secs !== undefined);
    return { id: pid, tasks: perTask.size, judged: judged.length, verified, verifiedRate: judged.length ? verified / judged.length : undefined, runs: runs.length, failedRuns: runs.filter((r) => BAD.test(r.verdict)).length,
      costUsd, unpriced: jr.length - priced.length, costPerVerified: costUsd !== undefined && verified ? costUsd / verified : undefined,
      rework: judged.length ? redone / judged.length : 0, escalations: esc, avgSecs: timed.length ? timed.reduce((a, r) => a + (r.secs ?? 0), 0) / timed.length : undefined,
      avgScore: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : undefined, models: [...new Set(runs.map((r) => r.model).filter(Boolean))].sort(), enough: judged.length >= MIN_TASKS };
  }).sort((a, b) => Number(b.enough) - Number(a.enough) || (b.verifiedRate ?? -1) - (a.verifiedRate ?? -1) || (a.costPerVerified ?? Infinity) - (b.costPerVerified ?? Infinity) || a.id.localeCompare(b.id));
}

export const MIN_TREND = 3; // judged tasks needed in EACH period before a trend is shown
export type Trend = { now?: number; before?: number; delta?: number; modelChange: boolean };
/** Verified rate in the last `days` against the `days` before. A trend needs MIN_TREND judged tasks in both; `modelChange` says the agent ran on different models in the two periods, so a move may be the model and not the agent. */
export function qualityTrend(rows: OutcomeIn[], now: number, days = 14): Record<string, Trend> {
  const span = days * 86_400_000;
  const doneAt = new Map<string, number>(); // a task belongs to the period its verdict row is in, so its runs and verdict are never split
  for (const r of rows) if (r.kind === "mission" && (r.task ?? r.mission)) doneAt.set(key(r), r.at);
  const when = (r: OutcomeIn) => doneAt.get(key(r)) ?? r.at;
  const recent = rows.filter((r) => when(r) > now - span && when(r) <= now), prior = rows.filter((r) => when(r) > now - 2 * span && when(r) <= now - span);
  const a = new Map(qualityStats(recent).map((q) => [q.id, q])), b = new Map(qualityStats(prior).map((q) => [q.id, q]));
  const out: Record<string, Trend> = {};
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(id), y = b.get(id), ok = !!x && !!y && x.judged >= MIN_TREND && y.judged >= MIN_TREND && x.verifiedRate !== undefined && y.verifiedRate !== undefined;
    out[id] = { ...(ok ? { now: x.verifiedRate, before: y.verifiedRate, delta: x.verifiedRate! - y.verifiedRate! } : {}), modelChange: !!x && !!y && x.models.join() !== y.models.join() };
  }
  return out;
}

// ----- Routing advice from the same log. Advice only: nothing here picks or changes a model. -----
const WEAK = 0.6, STRONG = 0.8; // verified rate below WEAK: step up; a cheaper model at STRONG or better: step down
/** One line per agent whose record argues for another model than its default, from MIN_TASKS judged tasks. Opus is never suggested (no Opus sub-agents).
 *  The verdict belongs to the whole task, so agents that worked on it share it. */
export function routeHints(rows: OutcomeIn[], defaults: Record<string, string>): Record<string, string> {
  const verdict = new Map<string, string>();
  for (const r of [...rows].sort((a, b) => a.at - b.at)) if (r.kind === "mission") verdict.set(key(r), r.verdict);
  const tally = new Map<string, Map<string, boolean>>(); // "agent|family" -> judged task -> verified
  for (const r of rows) {
    const f = /haiku|sonnet/i.exec(r.model)?.[0].toLowerCase(), v = verdict.get(key(r));
    if (r.kind !== "run" || !r.role || !f || v === undefined) continue;
    const k = `${r.role}|${f}`; // by roster role: coder and quick-edit share a persona but do different jobs
    (tally.get(k) ?? tally.set(k, new Map()).get(k)!).set(key(r), v === "verified");
  }
  const rec = (id: string, f: string) => { const m = tally.get(`${id}|${f}`); if (!m || m.size < MIN_TASKS) return; const ok = [...m.values()].filter(Boolean).length; return { rate: ok / m.size, text: `${ok} of ${m.size} tasks verified on ${f}` }; };
  const out: Record<string, string> = {};
  for (const [id, model] of Object.entries(defaults)) {
    const h = rec(id, "haiku"), s = rec(id, "sonnet");
    if (/haiku/i.test(model) && h && h.rate < WEAK && (!s || s.rate > h.rate)) out[id] = `${h.text}${s ? `, ${s.text}` : ""}: try sonnet`;
    else if (/sonnet/i.test(model) && h && s && h.rate >= STRONG && h.rate >= s.rate) out[id] = `${h.text}, ${s.text}: haiku does as well and is cheaper`;
  }
  return out;
}
export const hintBlock = (hints: Record<string, string>) => {
  const l = Object.entries(hints).map(([id, t]) => `- ${id}: ${t}`);
  return l.length ? `\n\n## Track record in this project\nAdvice only, from past runs. A model the user asked for always wins.\n${l.join("\n")}\n` : "";
};
