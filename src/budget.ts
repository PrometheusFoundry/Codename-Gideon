// Token budget: tally LLM usage (llm-usage.jsonl + Mission history) and grade it against a limit. Pure, so node tests can import it.
export type UsageRow = { at: number; provider: string; model: string; ok: boolean; tokens: number };
export type HistoryRow = { at: number; fresh?: number; cached?: number };
export type BudgetLevel = "off" | "ok" | "warn" | "stop";

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** One JSON object per line; blank, garbled or non-object lines are skipped. `at` is unix seconds in the file, ms in the rows. */
export function parseUsageLog(text: string): UsageRow[] {
  const rows: UsageRow[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let o: any;
    try { o = JSON.parse(line); } catch { continue; }
    if (!o || typeof o !== "object" || !Number.isFinite(o.at)) continue;
    const u = o.usage && typeof o.usage === "object" ? o.usage : {};
    const tokens = num(u.total_tokens) || num(u.prompt_tokens) + num(u.completion_tokens);
    rows.push({ at: o.at * 1000, provider: String(o.provider ?? "unknown"), model: String(o.model ?? ""), ok: o.ok !== false, tokens });
  }
  return rows;
}

/** Token totals since the cutoff. Claude mission tokens are the fresh ones, under "claude"; cached ones are reported apart and not in total. */
export function tally(rows: UsageRow[], missionHistory: HistoryRow[], sinceMs: number): { byProvider: Record<string, number>; total: number; cachedClaude: number } {
  const byProvider: Record<string, number> = {};
  let cachedClaude = 0;
  for (const r of rows) if (r.at >= sinceMs && r.tokens) byProvider[r.provider] = (byProvider[r.provider] ?? 0) + r.tokens;
  for (const h of missionHistory) if (h.at >= sinceMs) {
    const f = num(h.fresh);
    if (f) byProvider.claude = (byProvider.claude ?? 0) + f;
    cachedClaude += num(h.cached);
  }
  return { byProvider, total: Object.values(byProvider).reduce((a, b) => a + b, 0), cachedClaude };
}

/** limit <= 0 means no budget. Warn from 80%, stop from 100%. */
export const budgetLevel = (used: number, limit: number): BudgetLevel =>
  !(limit > 0) ? "off" : used >= limit ? "stop" : used >= limit * 0.8 ? "warn" : "ok";

/** Per-task cap on fresh Claude tokens (claudeSpend: cached and free-model tokens are not in `spent`). limit <= 0 = off. Same 80% / 100% grades as the daily budget. */
export const taskBudgetVerdict = (spent: number, limit: number): BudgetLevel => budgetLevel(spent, limit);

const k = (n: number) => Math.round(n / 1e3) >= 1000 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(Math.round(n));
export const budgetMessage = (used: number, limit: number, label = "today") =>
  limit > 0 ? `Tokens ${label}: ${k(used)} of ${k(limit)} (${Math.round((used / limit) * 100)}%)` : `Tokens ${label}: ${k(used)} (no limit)`;

/** Local midnight at or before nowMs. */
export const startOfLocalDay = (nowMs: number) => { const d = new Date(nowMs); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Claude tokens of one task for the daily budget: every family of its per-family delta except "free". An empty delta map counts the whole task (fail closed). */
export function claudeSpend(byModel: Record<string, number>, delta: number): number {
  const keys = Object.keys(byModel ?? {});
  if (!keys.length) return Math.max(0, delta);
  return keys.reduce((a, f) => a + (f === "free" ? 0 : Math.max(0, byModel[f] ?? 0)), 0); // unknown families count: the budget fails closed
}
/** True only for a model id positively known to be free: the free proxy reports "nv:<id>" or "local:<id>" (freeproxy.rs:259, 300); bare NVIDIA/Qwen ids too. */
export const isFreeModelId = (id: string) => /^\s*(nv|local):|^(nvidia|minimaxai)\/|qwen|nemotron|minimax/i.test(String(id ?? ""));
