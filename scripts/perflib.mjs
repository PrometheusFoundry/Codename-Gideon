// Pure logic for scripts/perf.mjs: LLM latency stats from llm-usage.jsonl. Tested in tests/perf.test.ts.
export function parse(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let o; try { o = JSON.parse(line); } catch { continue; }
    if (!o || typeof o !== "object" || !Number.isFinite(o.at)) continue;
    const u = o.usage && typeof o.usage === "object" ? o.usage : {};
    const n = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
    rows.push({ at: o.at, provider: String(o.provider ?? "unknown"), model: String(o.model ?? ""), ok: o.ok !== false, ms: Number.isFinite(o.ms) ? o.ms : null,
      tokens: n(u.total_tokens) || n(u.prompt_tokens) + n(u.completion_tokens) });
  }
  return rows;
}
/** Nearest-rank percentile of a numeric array; null when empty. */
export function pct(arr, p) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}
/** Per provider/model stats. Latency uses successful calls only. since is unix seconds (0 = all time). */
export function stats(rows, since = 0) {
  const g = new Map();
  for (const r of rows) if (r.at >= since) {
    const k = `${r.provider}/${r.model}`;
    const e = g.get(k) ?? { key: k, calls: 0, fails: 0, ms: [], tokens: 0 };
    e.calls++; e.tokens += r.tokens;
    if (!r.ok) e.fails++; else if (r.ms != null) e.ms.push(r.ms);
    g.set(k, e);
  }
  return [...g.values()].map((e) => ({ key: e.key, calls: e.calls, failRate: e.fails / e.calls, p50: pct(e.ms, 50), p90: pct(e.ms, 90), max: e.ms.length ? Math.max(...e.ms) : null, tokens: e.tokens }))
    .sort((a, b) => b.calls - a.calls || a.key.localeCompare(b.key));
}
export function table(title, st) {
  const h = `### ${title}\n\n| model | calls | fail % | p50 ms | p90 ms | max ms | tokens |\n|---|---|---|---|---|---|---|\n`;
  const f = (v) => (v == null ? "-" : String(v));
  return h + (st.length ? st.map((s) => `| ${s.key} | ${s.calls} | ${(s.failRate * 100).toFixed(1)} | ${f(s.p50)} | ${f(s.p90)} | ${f(s.max)} | ${s.tokens} |`).join("\n") : "| (no calls) | | | | | | |") + "\n";
}
/** Reads the all-time table back out of a baseline file written by table(). */
export function parseBaseline(md) {
  const sec = md.split("### All time")[1] ?? "";
  const out = {};
  for (const l of sec.split("\n")) {
    const c = l.split("|").map((x) => x.trim());
    if (c.length > 7 && c[1].includes("/") && +c[2] >= 0) out[c[1]] = { calls: +c[2], p50: c[4] === "-" ? null : +c[4], p90: c[5] === "-" ? null : +c[5] };
  }
  return out;
}
/** Regression: current is more than 50% slower than baseline on p50 or p90, with at least 10 current calls and a baseline value. */
export function regressions(base, current, minCalls = 10, factor = 1.5) {
  const bad = [];
  for (const c of current) {
    const b = base[c.key];
    if (!b || c.calls < minCalls) continue;
    for (const m of ["p50", "p90"]) if (b[m] && c[m] != null && c[m] > b[m] * factor) bad.push({ key: c.key, metric: m, base: b[m], now: c[m] });
  }
  return bad;
}
