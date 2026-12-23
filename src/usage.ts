// Usage page maths: Claude Code transcript rows (Rust usage_scan) plus llm-usage.jsonl rows. Pure: types only from budget.ts and models.ts.
import type { UsageRow } from "./budget.ts";
import { PRICES, type Price } from "./models.ts";
export type { Price };

export type ClaudeRow = { at: number; model: string; input: number; output: number; cacheRead: number; cacheWrite5m: number; cacheWrite1h: number };
export type Totals = { calls: number; fresh: number; cached: number; costUsd: number; unpriced: number };
export const COST_LABEL = "estimate (API-equivalent, not a bill)";
const H = 3_600_000, DAY = 24 * H;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
const empty = (): Totals => ({ calls: 0, fresh: 0, cached: 0, costUsd: 0, unpriced: 0 });

/** Rows from Rust (snake_case). Anything that is not a row with a usable time is dropped. */
export function claudeRows(raw: unknown[]): ClaudeRow[] {
  const out: ClaudeRow[] = [];
  for (const r of Array.isArray(raw) ? raw : []) {
    const o = r as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || !(num(o.at) > 0)) continue;
    out.push({ at: num(o.at), model: String(o.model ?? ""), input: num(o.input), output: num(o.output), cacheRead: num(o.cache_read), cacheWrite5m: num(o.cache_write_5m), cacheWrite1h: num(o.cache_write_1h) });
  }
  return out;
}

/** Longest listed prefix of the model id. The rest of the id may only be a date stamp ("-20260101"), so "claude-opus-5-1" is unknown, not Opus 5. */
export function priceFor(model: string, table: Record<string, Price> = PRICES): Price | undefined {
  const m = String(model ?? "");
  const key = Object.keys(table).filter((k) => m === k || new RegExp(`^${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-\\d{8}$`).test(m)).sort((a, b) => b.length - a.length)[0];
  return key ? table[key] : undefined;
}

/** USD for one row, or undefined when the model has no listed price. Never a guess. */
export function costOf(r: ClaudeRow, table: Record<string, Price> = PRICES): number | undefined {
  const p = priceFor(r.model, table);
  return p ? (r.input * p.input + r.output * p.output + r.cacheRead * p.read + r.cacheWrite5m * p.write5m + r.cacheWrite1h * p.write1h) / 1e6 : undefined;
}

function addClaude(t: Totals, r: ClaudeRow) {
  const c = costOf(r);
  t.calls++; t.fresh += r.input + r.output; t.cached += r.cacheRead + r.cacheWrite5m + r.cacheWrite1h;
  if (c === undefined) t.unpriced++; else t.costUsd += c;
}
const addLlm = (t: Totals, r: UsageRow) => { if (r.ok) { t.calls++; t.fresh += r.tokens; if (r.provider === "antigravity") t.unpriced++; } }; // NVIDIA and Ollama are free: cost stays 0; Antigravity cost per token is unknown, so each call counts as unpriced

/** Per model id over [sinceMs, untilMs). Claude cost comes only from Claude rows. */
export function totals(rows: ClaudeRow[], llm: UsageRow[], sinceMs: number, untilMs = Infinity): Record<string, Totals> {
  const out: Record<string, Totals> = {};
  for (const r of rows) if (r.at >= sinceMs && r.at < untilMs) addClaude((out[r.model] ??= empty()), r);
  for (const r of llm) if (r.at >= sinceMs && r.at < untilMs) addLlm((out[r.model] ??= empty()), r);
  return out;
}

function sum(rows: ClaudeRow[], llm: UsageRow[], a: number, b: number): Totals {
  const t = empty();
  for (const x of Object.values(totals(rows, llm, a, b))) { t.calls += x.calls; t.fresh += x.fresh; t.cached += x.cached; t.costUsd += x.costUsd; t.unpriced += x.unpriced; }
  return t;
}

/** Local day windows [start, end) of the last `days` days, oldest first, the last one being today. The Rust summary (usage_summary) takes these from here, so local time (DST included) stays in one place. */
export function dayBounds(nowMs: number, days: number): { day: string; start: number; end: number }[] {
  const out: { day: string; start: number; end: number }[] = [];
  const now = new Date(nowMs);
  for (let i = days - 1; i >= 0; i--) {
    const a = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i), b = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i + 1);
    out.push({ day: `${a.getFullYear()}-${String(a.getMonth() + 1).padStart(2, "0")}-${String(a.getDate()).padStart(2, "0")}`, start: a.getTime(), end: b.getTime() });
  }
  return out;
}

/** The last `days` local days, oldest first, the last one being today. */
export const byDay = (rows: ClaudeRow[], llm: UsageRow[], nowMs: number, days: number): { day: string; total: Totals }[] =>
  dayBounds(nowMs, days).map((d) => ({ day: d.day, total: sum(rows, llm, d.start, d.end) }));

/** Estimated 5 h window: a block starts at the first row and runs 5 h; the next row at or after its end (or after a 5 h gap) starts a new block. Local activity only, so always an estimate. */
export function window5h(rows: ClaudeRow[], nowMs: number): { startMs: number; endMs: number; live: boolean; total: Totals } | undefined {
  const at = rows.map((r) => r.at).filter((t) => t <= nowMs).sort((a, b) => a - b);
  if (!at.length) return undefined;
  let start = at[0];
  for (const t of at) if (t >= start + 5 * H) start = t;
  const end = start + 5 * H, t = empty();
  for (const r of rows) if (r.at >= start && r.at < end && r.at <= nowMs) addClaude(t, r);
  return { startMs: start, endMs: end, live: nowMs < end, total: t };
}

/** Rolling [now - 7 d, now]. */
export function window7d(rows: ClaudeRow[], nowMs: number): Totals {
  return sum(rows.filter((r) => r.at <= nowMs), [], nowMs - 7 * DAY, Infinity);
}

export type LimitsView = { state: "none" } | { state: "ok"; ageMs: number; fiveHour?: { pct: number; resetsAt: number }; sevenDay?: { pct: number; resetsAt: number } };

/** ~/.paddock/claude-limits.json is untrusted: numbers only, pct clamped to 0-100, a window whose reset has passed is dropped. */
export function limitsView(raw: string, nowMs: number): LimitsView {
  let o: any;
  try { o = JSON.parse(raw); } catch { return { state: "none" }; }
  const w0 = num(o?.written_at), w = w0 > 0 && w0 < 1e11 ? w0 * 1000 : w0; // the bridge may write epoch seconds
  if (w > nowMs + 60000) return { state: "none" }; // a future timestamp would look fresh forever (AEGIS)
  if (!w) return { state: "none" };
  const win = (x: any) => {
    const used = x?.used_percentage, reset = x?.resets_at;
    if (typeof used !== "number" || !Number.isFinite(used) || typeof reset !== "number" || !Number.isFinite(reset)) return undefined;
    const resetsAt = reset * 1000; // epoch seconds in the file
    return resetsAt > nowMs ? { pct: Math.min(100, Math.max(0, used)), resetsAt } : undefined;
  };
  const rl = o?.rate_limits;
  return { state: "ok", ageMs: Math.max(0, nowMs - w), fiveHour: win(rl?.five_hour), sevenDay: win(rl?.seven_day) };
}

/** What the Rust `usage_summary` command returns (gideon-core usage.rs `summarize`); computed once per scan at `nowMs`. */
export type UsageSummary = {
  scanFailed: boolean; nowMs: number; claudeToday: Totals; tot7: Record<string, Totals>; w7: Totals;
  w5?: { startMs: number; endMs: number; live: boolean; total: Totals }; limits: LimitsView;
  days: Record<"claude" | "nvidia" | "ollama", { day: string; total: Totals }[]>;
  facts: Record<string, { claudeLast7: number; claudeLastAll: number; llmLast7: number; llmLastAll: number; llmFail7: number }>;
};

/** The limits view of a summary made at `summaryNowMs`, aged to `nowMs`: a window whose reset has passed since is dropped, as limitsView did at render time. */
export function liveLimits(v: LimitsView, summaryNowMs: number, nowMs: number): LimitsView {
  if (v.state !== "ok") return v;
  const keep = (w?: { pct: number; resetsAt: number }) => (w && w.resetsAt > nowMs ? w : undefined);
  return { state: "ok", ageMs: v.ageMs + Math.max(0, nowMs - summaryNowMs), fiveHour: keep(v.fiveHour), sevenDay: keep(v.sevenDay) };
}

/** One source per call, each with its own hard timeout (FAFO idea): a hung or failing source gives `fallback` and ok:false
 *  instead of blanking every other source on the page. Never rejects. */
export function settle<T>(p: Promise<T>, ms: number, fallback: T): Promise<{ ok: boolean; value: T }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<{ ok: boolean; value: T }>((res) => { timer = setTimeout(() => res({ ok: false, value: fallback }), ms); });
  return Promise.race([p.then((value) => ({ ok: true, value }), () => ({ ok: false, value: fallback })), late]).finally(() => clearTimeout(timer));
}

// ---- periods (Session / Day / Week / Month / Year views) ---------------------------------------------------------------
export type Period = "session" | "day" | "week" | "month" | "year";
export const PERIODS: Period[] = ["session", "day", "week", "month", "year"];
/** Days the history request covers: enough for 5 calendar years is overkill; the store keeps this many (gideon-core KEEP_DAYS). */
export const HISTORY_DAYS = 800;
export type Bucket = { key: string; label: string; total: Totals };
export type SessionBlock = { startMs: number; endMs: number; live: boolean; total: Totals };

export const addTotals = (a: Totals, b: Totals): Totals => ({ calls: a.calls + b.calls, fresh: a.fresh + b.fresh, cached: a.cached + b.cached, costUsd: a.costUsd + b.costUsd, unpriced: a.unpriced + b.unpriced });
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Group daily buckets ("YYYY-MM-DD", oldest first) into the last `count` weeks (Monday start), months or years. Empty periods inside the range are kept at zero so a gap shows as a gap.
 *  Years run from the first year with activity to the current one. Malformed day keys are dropped. */
export function rollup(days: { day: string; total: Totals }[], period: "day" | "week" | "month" | "year", nowMs: number, count = 12): Bucket[] {
  const zero = (): Totals => ({ calls: 0, fresh: 0, cached: 0, costUsd: 0, unpriced: 0 });
  const keyOf = (day: string): { key: string; label: string } | undefined => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
    if (!m) return undefined;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (period === "day") return { key: day, label: day.slice(5) };
    if (period === "month") return { key: day.slice(0, 7), label: `${MONTHS[+m[2] - 1]} ${m[1].slice(2)}` };
    if (period === "year") return { key: m[1], label: m[1] };
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return { key: ymd(d), label: `Wk ${ymd(d).slice(5)}` };
  };
  const map = new Map<string, Bucket>();
  for (const d of days) { const k = keyOf(d.day); if (k) { const b = map.get(k.key) ?? { ...k, total: zero() }; b.total = addTotals(b.total, d.total); map.set(k.key, b); } }
  const now = new Date(nowMs), keys: { key: string; label: string }[] = [];
  const first = [...map.keys()].sort()[0];
  for (let i = period === "year" ? -1 : count - 1; i >= 0; i--) {
    const d = period === "day" ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
      : period === "week" ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7 * i)
      : period === "month" ? new Date(now.getFullYear(), now.getMonth() - i, 1) : now;
    const k = keyOf(ymd(d)); if (k) keys.push(k);
  }
  if (period === "year") {
    const y0 = first ? Math.min(+first, now.getFullYear()) : now.getFullYear();
    for (let y = y0; y <= now.getFullYear(); y++) keys.push({ key: String(y), label: String(y) });
    keys.splice(0, keys.length - count);
  }
  return keys.map((k) => map.get(k.key) ?? { ...k, total: zero() });
}

/** Parse the `sessions` list of usage_history: numbers only, newest last. A block with a bad time is dropped. */
export function sessionBlocks(raw: unknown): SessionBlock[] {
  const t = (v: any): Totals => ({ calls: num(v?.calls), fresh: num(v?.fresh), cached: num(v?.cached), costUsd: num(v?.costUsd), unpriced: num(v?.unpriced) });
  return (Array.isArray(raw) ? raw : []).flatMap((x: any) => num(x?.startMs) > 0 && num(x?.endMs) > num(x?.startMs) ? [{ startMs: num(x.startMs), endMs: num(x.endMs), live: x.live === true, total: t(x.total) }] : []);
}

/** What `usage_history` returns (gideon-core `sessions` + `merge_days`, usage_cmd.rs). */
export type UsageHistory = { scanFailed: boolean; nowMs: number; days: { day: string; total: Totals }[]; sessions: SessionBlock[]; limits: LimitsView };
