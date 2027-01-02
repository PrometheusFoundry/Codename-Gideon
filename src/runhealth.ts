// Run health: failure classes, "needs attention" and bottlenecks, computed from the outcomes log. Pure: no I/O, no DOM, no Tauri.
// Idea from FAFO (Apache-2.0, https://github.com/ChiefGyk3D/FAFO), studied as a reference: one pure function over data that was
// already collected, a line only ever carries ids, kinds and numbers (never prompt text), and it never claims more than the data says.
// No code was copied. Gideon's own log is the data source, so nothing new is recorded and nothing is sent anywhere.
// It reports. It never stops, retries or reroutes a task (GIDEON decides that; model routing lives in modelpolicy.ts).
import { isFail } from "./agile.ts";

export interface HealthRow {
  at?: number; kind?: string; role?: string; model?: string; verdict?: string; task?: string; mission?: string;
  retries?: number; secs?: number; cost?: number; tokens?: number; gate_exit?: number | null; warnings?: string[]; reasons?: string[];
}

export const FAILURE_CLASSES = ["safeguard", "provider", "budget", "stopped", "gate", "review", "check", "other"] as const;
export type FailureClass = (typeof FAILURE_CLASSES)[number];

const PROVIDER_FLAGS = ["model-unavailable", "rate-limited", "provider-down", "provider-error"];
const RUN_KINDS = new Set(["run", "mission", "review", "approver"]);

/** Why a finished row failed, or undefined when it did not fail. Rows that only describe a plan (routing, dispatch, approval) are never failures. */
export function classifyFailure(r: HealthRow): FailureClass | undefined {
  if (!RUN_KINDS.has(r.kind ?? "")) return undefined;
  const w = r.warnings ?? [];
  const failed = isFail(r.verdict ?? "") || (typeof r.gate_exit === "number" && r.gate_exit !== 0);
  if (!failed) return undefined;
  if (w.includes("safeguard")) return "safeguard";
  if (w.some((x) => PROVIDER_FLAGS.includes(x))) return "provider";
  if ([...w, ...(r.reasons ?? [])].some((x) => /budget|token-cap/i.test(x))) return "budget";
  if (/stopped/i.test(r.verdict ?? "")) return "stopped";
  if (typeof r.gate_exit === "number" && r.gate_exit !== 0) return "gate";
  if (r.kind === "review" || r.kind === "approver" || r.role === "reviewer") return "review";
  if (r.role === "tester") return "check";
  return "other";
}

const median = (v: number[]) => { if (!v.length) return undefined; const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const short = (m?: string) => (m ?? "?").replace(/^claude-/, "");
const key = (r: HealthRow) => `${r.role || "agent"}/${short(r.model)}`;

export interface AttentionItem { id: string; kind: "repeat-failure" | "retries" | "slow" | "cost" | "unverified" | "pace"; severity: "warn" | "error"; text: string; at?: number }
export interface AttentionPolicy {
  repeatFailures: number;   // the last N runs of one role on one model all failed
  retries: number;          // a row that needed at least this many retries
  slowFactor: number;       // latest run took this many times the median of earlier runs of the same role
  slowMinSecs: number;      // ... and at least this long
  costFactor: number; costMinUsd: number;
  minHistory: number;       // earlier runs needed before slow/cost can be judged; with fewer the answer is "not enough data", never a flag
  windowMs: number;         // only rows newer than this are looked at
}
export const DEFAULT_ATTENTION: AttentionPolicy = { repeatFailures: 3, retries: 2, slowFactor: 3, slowMinSecs: 90, costFactor: 3, costMinUsd: 0.25, minHistory: 5, windowMs: 3 * 864e5 };

/** What a person should look at, newest first. Data that is missing never produces a flag. */
export function attention(rows: HealthRow[], now: number, pol: AttentionPolicy = DEFAULT_ATTENTION): AttentionItem[] {
  const recent = rows.filter((r) => r.at !== undefined && now - r.at <= pol.windowMs && RUN_KINDS.has(r.kind ?? "")).sort((a, b) => a.at! - b.at!);
  const out: AttentionItem[] = [];
  const runs = recent.filter((r) => r.kind === "run");
  const by = new Map<string, HealthRow[]>();
  for (const r of runs) (by.get(key(r)) ?? by.set(key(r), []).get(key(r))!).push(r);
  for (const [k, list] of by) {
    const tail = list.slice(-pol.repeatFailures);
    if (tail.length === pol.repeatFailures && tail.every((r) => classifyFailure(r))) {
      const cls = [...new Set(tail.map((r) => classifyFailure(r)))].join(", ");
      out.push({ id: `repeat:${k}`, kind: "repeat-failure", severity: "error", text: `${k}: the last ${tail.length} runs failed (${cls})`, at: tail.at(-1)!.at });
    }
    const last = list.at(-1)!, before = list.slice(0, -1);
    const secs = before.map((r) => r.secs).filter((n): n is number => typeof n === "number"), m = median(secs);
    if (last.secs !== undefined && m !== undefined && secs.length >= pol.minHistory && last.secs >= pol.slowMinSecs && last.secs > m * pol.slowFactor)
      out.push({ id: `slow:${k}`, kind: "slow", severity: "warn", text: `${k}: latest run took ${Math.round(last.secs)} s, about ${Math.round(last.secs / Math.max(1, m))}x the usual ${Math.round(m)} s`, at: last.at });
    const costs = before.map((r) => r.cost).filter((n): n is number => typeof n === "number"), mc = median(costs);
    if (last.cost !== undefined && mc !== undefined && costs.length >= pol.minHistory && last.cost >= pol.costMinUsd && last.cost > mc * pol.costFactor)
      out.push({ id: `cost:${k}`, kind: "cost", severity: "warn", text: `${k}: latest run cost about $${last.cost.toFixed(2)}, ${Math.round(last.cost / Math.max(0.001, mc))}x the usual`, at: last.at });
  }
  for (const r of recent) {
    if ((r.retries ?? 0) >= pol.retries) out.push({ id: `retries:${r.kind}:${r.task ?? r.mission ?? r.at}:${key(r)}`, kind: "retries", severity: "warn", text: `${key(r)}: needed ${r.retries} retries (${classifyFailure(r) ?? r.verdict ?? "no verdict"})`, at: r.at });
    if (r.kind === "mission" && r.verdict === "unverified") out.push({ id: `unverified:${r.mission ?? r.task ?? r.at}`, kind: "unverified", severity: "warn", text: `A task ended unverified (no test or review evidence for every check)`, at: r.at });
  }
  return out.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1) || (b.at ?? 0) - (a.at ?? 0));
}

/** Token pace for a day: used so far against the share of the day that has passed. `undefined` when there is no limit or too little of the day has passed to judge. */
export function tokenPace(used: number, limit: number, nowMs: number, startOfDayMs: number): AttentionItem | undefined {
  if (!(limit > 0) || !(used >= 0)) return undefined;
  const elapsed = (nowMs - startOfDayMs) / 864e5;
  if (!(elapsed >= 0.1) || elapsed > 1) return undefined; // the first 2.4 hours say little
  const share = used / limit;
  if (share >= 1) return undefined; // already past the limit: the budget check says so
  const projected = share / elapsed;
  if (projected < 1.25 || share < 0.25) return undefined;
  return { id: "pace:tokens", kind: "pace", severity: "warn", text: `Token use is on pace to reach about ${Math.round(projected * 100)}% of today's limit (${Math.round(share * 100)}% used, ${Math.round(elapsed * 100)}% of the day gone)` };
}

export interface Bottleneck { role: string; runs: number; failed: number; failRate: number; medianSecs: number | undefined; totalSecs: number; retries: number; classes: Partial<Record<FailureClass, number>> }
/** Where time and failures concentrate, by role, slowest total first. A role needs at least `minRuns` runs to be listed. */
export function bottlenecks(rows: HealthRow[], minRuns = 3, top = 5): Bottleneck[] {
  const by = new Map<string, HealthRow[]>();
  for (const r of rows) if (r.kind === "run") (by.get(r.role || "agent") ?? by.set(r.role || "agent", []).get(r.role || "agent")!).push(r);
  const out: Bottleneck[] = [];
  for (const [role, list] of by) {
    if (list.length < minRuns) continue;
    const classes: Bottleneck["classes"] = {};
    let failed = 0;
    for (const r of list) { const c = classifyFailure(r); if (c) { failed++; classes[c] = (classes[c] ?? 0) + 1; } }
    const secs = list.map((r) => r.secs).filter((n): n is number => typeof n === "number");
    out.push({ role, runs: list.length, failed, failRate: Math.round((failed / list.length) * 1000) / 10, medianSecs: median(secs), totalSecs: secs.reduce((a, b) => a + b, 0), retries: list.reduce((a, r) => a + (r.retries ?? 0), 0), classes });
  }
  return out.sort((a, b) => b.totalSecs - a.totalSecs || b.failed - a.failed).slice(0, top);
}

/** Counts per failure class over all rows. */
export function failureCounts(rows: HealthRow[]): Partial<Record<FailureClass, number>> {
  const o: Partial<Record<FailureClass, number>> = {};
  for (const r of rows) { const c = classifyFailure(r); if (c) o[c] = (o[c] ?? 0) + 1; }
  return o;
}

/** One plain line for the Activity & Logs Health tab. */
export function describeAttention(i: AttentionItem): { text: string; tone: "warn" | "error" } { return { text: i.text, tone: i.severity }; }
export function describeBottleneck(b: Bottleneck): string {
  const cls = Object.entries(b.classes).map(([k, n]) => `${k} ${n}`).join(", ");
  return `${b.role}: ${b.runs} runs, ${b.failed} failed (${b.failRate}%)${b.medianSecs !== undefined ? `, median ${Math.round(b.medianSecs)} s` : ""}${b.retries ? `, ${b.retries} retries` : ""}${cls ? ` · ${cls}` : ""}`;
}
