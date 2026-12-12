// Writes the frozen TS-vs-Rust parity fixture for the usage page (src/usage.ts, parseUsageLog from src/budget.ts, PRICES from src/models.ts).
// `summarize` below is the contract of the Rust `usage_summary` command: it composes the TS functions exactly as the old Usage page did
// (src/command.ts, before 0.9.62). Run: node --experimental-strip-types tests/parity/gen-usage.ts   (npm run parity:gen:usage)
import { parseUsageLog, type UsageRow } from "../../src/budget.ts";
import { PRICES } from "../../src/models.ts";
import { claudeRows, costOf, dayBounds, limitsView, priceFor, totals, window5h, window7d, type ClaudeRow, type Totals } from "../../src/usage.ts";
import { writeFixture, wellFormed } from "./util.ts";

const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 6, 15, 30, 0);
const CLAUDE_ID = /claude|opus|sonnet|haiku/i;
const sumT = (l: Totals[]): Totals => l.reduce((a, t) => ({ calls: a.calls + t.calls, fresh: a.fresh + t.fresh, cached: a.cached + t.cached, costUsd: a.costUsd + t.costUsd, unpriced: a.unpriced + t.unpriced }), { calls: 0, fresh: 0, cached: 0, costUsd: 0, unpriced: 0 });
type Bound = { day: string; start: number; end: number };
type In = { rows: unknown[]; logText: string; limitsRaw: string; nowMs: number; todayStartMs: number; days: Bound[] };

function summarize(i: In) {
  const rows = claudeRows(i.rows), llm = parseUsageLog(i.logText), now = i.nowMs, since = now - 7 * DAY;
  const dayTotals = (r: ClaudeRow[], l: UsageRow[]) => i.days.map((d) => ({ day: d.day, total: sumRange(r, l, d.start, d.end) }));
  const facts: Record<string, { claudeLast7: number; claudeLastAll: number; llmLast7: number; llmLastAll: number; llmFail7: number }> = {};
  const f = (m: string) => (facts[m] ??= { claudeLast7: 0, claudeLastAll: 0, llmLast7: 0, llmLastAll: 0, llmFail7: 0 });
  for (const r of rows) { const x = f(r.model); x.claudeLastAll = Math.max(x.claudeLastAll, r.at); if (r.at >= since) x.claudeLast7 = Math.max(x.claudeLast7, r.at); }
  for (const r of llm) { const x = f(r.model); x.llmLastAll = Math.max(x.llmLastAll, r.at); if (r.at >= since) { x.llmLast7 = Math.max(x.llmLast7, r.at); if (!r.ok) x.llmFail7++; } }
  return JSON.parse(JSON.stringify({
    nowMs: now,
    claudeToday: sumT(Object.entries(totals(rows, llm, i.todayStartMs)).filter(([k]) => CLAUDE_ID.test(k)).map(([, t]) => t)),
    tot7: totals(rows, llm, since), w7: window7d(rows, now), w5: window5h(rows, now), limits: limitsView(i.limitsRaw, now),
    days: { claude: dayTotals(rows, []), nvidia: dayTotals([], llm.filter((r) => r.provider === "nvidia")), ollama: dayTotals([], llm.filter((r) => r.provider === "ollama")) },
    facts,
  }));
}
// One day bucket: the same sum byDay() takes over [start, end).
function sumRange(r: ClaudeRow[], l: UsageRow[], a: number, b: number): Totals {
  const t = { calls: 0, fresh: 0, cached: 0, costUsd: 0, unpriced: 0 };
  for (const x of Object.values(totals(r, l, a, b))) { t.calls += x.calls; t.fresh += x.fresh; t.cached += x.cached; t.costUsd += x.costUsd; t.unpriced += x.unpriced; }
  return t;
}

// ---- deterministic randomness ----
let seed = 20261206;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)];
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

const MODELS = ["claude-opus-5-5", "claude-opus-5-5-20261001", "claude-opus-5", "claude-opus-5-1", "claude-sonnet-5-5", "claude-sonnet-4-6-20260101", "claude-haiku-5-5", "claude-haiku-4-5", "claude-fable-5-2", "<synthetic>", "", "qwen3.5:0.8b", "nvidia/nemotron-3.5-bolt-e4b", "gpt-oss"];
const rowOf = (at: number, o: Record<string, unknown> = {}) => ({ at, model: "claude-opus-5-5", input: 1000, output: 500, cache_read: 2000, cache_write_5m: 300, cache_write_1h: 100, ...o });
const llmLine = (atSec: unknown, o: Record<string, unknown> = {}) => JSON.stringify({ at: atSec, provider: "nvidia", model: "minimaxai/minimax-m3.1-flash", ok: true, ms: 800, usage: { prompt_tokens: 100, completion_tokens: 50 }, ...o });
const days7 = (now: number) => dayBounds(now, 7);
const sod = (now: number) => { const d = new Date(now); d.setHours(0, 0, 0, 0); return d.getTime(); };
const mk = (o: Partial<In> = {}): In => { const nowMs = o.nowMs ?? NOW; return { rows: [], logText: "", limitsRaw: "", nowMs, todayStartMs: sod(nowMs), days: days7(nowMs), ...o }; };

const cases: { name: string; input: In }[] = [];
const add = (name: string, input: In) => { wellFormed(input); cases.push({ name, input }); };
const limitsOk = (extra: Record<string, unknown> = {}) => JSON.stringify({ written_at: NOW - 60_000, rate_limits: { five_hour: { used_percentage: 42.5, resets_at: (NOW + 3_600_000) / 1000 }, seven_day: { used_percentage: 7, resets_at: (NOW + 3 * DAY) / 1000 } }, ...extra });

add("empty", mk());
add("one row", mk({ rows: [rowOf(NOW - 1000)] }));
add("zero tokens", mk({ rows: [rowOf(NOW - 1000, { input: 0, output: 0, cache_read: 0, cache_write_5m: 0, cache_write_1h: 0 })] }));
add("huge tokens", mk({ rows: [rowOf(NOW - 1000, { input: 9e15, output: 1e15, cache_read: 123456789012345, cache_write_5m: 1e12, cache_write_1h: 7e11 }), rowOf(NOW - 2000, { model: "claude-sonnet-5-5", input: 1e300, output: 1e300 })] }));
add("unknown models count as unpriced", mk({ rows: MODELS.map((m, i) => rowOf(NOW - 1000 * (i + 1), { model: m })) }));
add("cache tokens only", mk({ rows: [rowOf(NOW - 5000, { input: 0, output: 0, cache_read: 5e6, cache_write_5m: 2e6, cache_write_1h: 1e6 })] }));
add("negative, NaN-ish and string fields are zeroed or dropped", mk({ rows: [rowOf(NOW - 1, { input: -5, output: "7", cache_read: null, cache_write_5m: 1e400 }), rowOf(0), rowOf(-5), rowOf("x"), rowOf(NOW - 2, { model: 42 }), rowOf(NOW - 3, { model: null }), null, 5, "row", [], {}, rowOf(NOW - 4, { at: NOW - 4 })] }));
add("rows in the future are excluded from windows", mk({ rows: [rowOf(NOW + 1000), rowOf(NOW + 5 * DAY, { model: "claude-sonnet-5-5" }), rowOf(NOW - 1000)] }));
add("5 h window: gap restarts the block", mk({ rows: [rowOf(NOW - 20 * 3600_000), rowOf(NOW - 14 * 3600_000), rowOf(NOW - 6 * 3600_000 - 1), rowOf(NOW - 6 * 3600_000), rowOf(NOW - 1 * 3600_000)] }));
add("5 h window: block ended", mk({ rows: [rowOf(NOW - 9 * 3600_000), rowOf(NOW - 8 * 3600_000), rowOf(NOW - 5 * 3600_000 - 1)] }));
add("5 h window: exact 5 h boundary", mk({ rows: [rowOf(NOW - 5 * 3600_000), rowOf(NOW - 3600_000)] }));
add("5 h window: a row exactly 5 h after the block start opens a new block", mk({ rows: [rowOf(NOW - 6 * 3600_000), rowOf(NOW - 3600_000, { model: "claude-sonnet-5-5" })] }));
add("7 d window edges", mk({ rows: [rowOf(NOW - 7 * DAY), rowOf(NOW - 7 * DAY - 1, { input: 99999 }), rowOf(NOW)] }));
add("rows older than 8 days", mk({ rows: [rowOf(NOW - 9 * DAY), rowOf(NOW - 30 * DAY, { model: "claude-haiku-5-5" })] }));
add("multiple days and models", mk({ rows: Array.from({ length: 80 }, (_, i) => rowOf(NOW - i * 5 * 3600_000 - 123 * i, { model: MODELS[i % MODELS.length], input: i * 1111, output: i * 37, cache_read: i * 10000 })) }));
add("log: nvidia ollama antigravity mix", mk({ logText: [
  llmLine(NOW / 1000 - 10), llmLine(NOW / 1000 - 20, { provider: "ollama", model: "qwen3.5:0.8b", usage: { total_tokens: 900, prompt_tokens: 1, completion_tokens: 1 } }),
  llmLine(NOW / 1000 - 30, { provider: "antigravity", model: "agy:gemini-3.8-flash-low", ok: false }), llmLine(NOW / 1000 - 40, { ok: false }), llmLine(NOW / 1000 - 50, { ok: null }),
  llmLine(NOW / 1000 - 8 * 86400, { provider: "ollama", model: "qwen3.5:0.8b" }), llmLine(NOW / 1000 - 5 * 86400, { provider: "ollama", model: "qwen3.5:0.8b", ok: false }),
].join("\n") }));
add("log: garbled, blank, CRLF, odd shapes", mk({ logText: ["", "   ", "not json", "{", "[]", "[1,2]", "5", '"s"', "null", "true", '{"at":"5"}', '{"at":null}', '{"model":"x"}',
  llmLine(NOW / 1000 - 1), llmLine(NOW / 1000 - 2, { usage: "oops" }), llmLine(NOW / 1000 - 3, { usage: [] }), llmLine(NOW / 1000 - 4, { usage: null }), llmLine(NOW / 1000 - 5, { usage: { total_tokens: -4, prompt_tokens: 3, completion_tokens: "x" } }),
  llmLine(NOW / 1000 - 6, { provider: 7, model: 1.5 }), llmLine(NOW / 1000 - 7, { provider: null, model: null }), llmLine(NOW / 1000 - 8, { provider: ["a", null, 2], model: { x: 1 } }), llmLine(NOW / 1000 - 9, { provider: true, model: false }),
  llmLine(NOW / 1000 - 10, { usage: { total_tokens: 1e15 } }), llmLine(NOW / 1000 - 11, { usage: { prompt_tokens: 1e300, completion_tokens: 1e300 } }), '{"at":1e999}', '{"at":-3,"model":"neg"}', '{"at":0,"model":"zero"}'].join("\r\n") }));
add("log: unicode model ids", mk({ logText: [llmLine(NOW / 1000 - 1, { model: "ماڈل-😀" }), llmLine(NOW / 1000 - 2, { model: "ماڈل-😀", ok: false }), llmLine(NOW / 1000 - 3, { provider: "پرووائیڈر" })].join("\n") }));
add("log: duplicate keys and string numbers", mk({ logText: '{"at":1,"at":' + (NOW / 1000 - 5) + ',"model":"dup","usage":{"total_tokens":"9","total_tokens":12}}\n{"at":' + (NOW / 1000 - 6) + ',"model":"strtok","usage":{"total_tokens":"9"}}' }));
add("claude and llm rows of one model id", mk({ rows: [rowOf(NOW - 1000, { model: "shared-model" })], logText: llmLine(NOW / 1000 - 5, { model: "shared-model" }) }));
add("claude-named model in the llm log", mk({ logText: llmLine(NOW / 1000 - 5, { provider: "antigravity", model: "agy:claude-sonnet-4-6" }) }));
add("local day boundaries", (() => { const n = new Date(2026, 10, 8, 9, 0).getTime(); const d0 = sod(n); return mk({ nowMs: n, rows: [rowOf(d0 - 1), rowOf(d0), rowOf(d0 + 1), rowOf(d0 - DAY), rowOf(d0 - 7 * DAY), rowOf(d0 - 6 * DAY)], logText: [llmLine(d0 / 1000), llmLine(d0 / 1000 - 1)].join("\n") }); })());
add("DST week (US spring forward 2026-03-08)", (() => { const n = new Date(2026, 2, 10, 12, 0).getTime(); return mk({ nowMs: n, rows: Array.from({ length: 30 }, (_, i) => rowOf(n - i * 6 * 3600_000)) }); })());
add("explicit odd bounds: empty, reversed, overlapping", mk({ rows: [rowOf(NOW - 1000), rowOf(NOW - 5 * 3600_000)], days: [{ day: "a", start: NOW, end: NOW }, { day: "b", start: NOW, end: NOW - 1 }, { day: "c", start: NOW - 6 * 3600_000, end: NOW }, { day: "d", start: NOW - 3600_000, end: NOW + 1 }], todayStartMs: NOW - 2 * 3600_000 }));
add("no day bounds", mk({ rows: [rowOf(NOW - 1000)], days: [] }));
// limits file
for (const [name, raw] of [["limits ok", limitsOk()], ["limits invalid json", "{nope"], ["limits empty", ""], ["limits null", "null"], ["limits array", "[1]"], ["limits number", "5"], ["limits string", '"x"'],
  ["limits written in epoch ms", limitsOk({ written_at: NOW - 30_000 })], ["limits written in epoch seconds", limitsOk({ written_at: (NOW - 30_000) / 1000 })], ["limits written in the future", limitsOk({ written_at: NOW + 120_000 })],
  ["limits written just inside the skew", limitsOk({ written_at: NOW + 60_000 })], ["limits written_at missing", limitsOk({ written_at: undefined })], ["limits written_at zero", limitsOk({ written_at: 0 })], ["limits written_at string", limitsOk({ written_at: "123" })],
  ["limits no rate_limits", JSON.stringify({ written_at: NOW - 5 })], ["limits rate_limits null", JSON.stringify({ written_at: NOW - 5, rate_limits: null })],
  ["limits reset passed", JSON.stringify({ written_at: NOW - 5, rate_limits: { five_hour: { used_percentage: 50, resets_at: (NOW - 1000) / 1000 }, seven_day: { used_percentage: 5, resets_at: (NOW + 1000) / 1000 } } })],
  ["limits reset exactly now", JSON.stringify({ written_at: NOW - 5, rate_limits: { five_hour: { used_percentage: 50, resets_at: NOW / 1000 } } })],
  ["limits pct clamped", JSON.stringify({ written_at: NOW - 5, rate_limits: { five_hour: { used_percentage: 250, resets_at: (NOW + 1000) / 1000 }, seven_day: { used_percentage: -9, resets_at: (NOW + 1000) / 1000 } } })],
  ["limits bad window values", JSON.stringify({ written_at: NOW - 5, rate_limits: { five_hour: { used_percentage: "50", resets_at: (NOW + 1000) / 1000 }, seven_day: { used_percentage: 50, resets_at: null } } })],
  ["limits window not an object", JSON.stringify({ written_at: NOW - 5, rate_limits: { five_hour: 7, seven_day: [] } })],
  ["limits fractional", JSON.stringify({ written_at: NOW - 5.5, rate_limits: { five_hour: { used_percentage: 33.333333333333336, resets_at: (NOW + 1234) / 1000 + 0.0005 } } })]] as const) add(name, mk({ limitsRaw: raw, rows: [rowOf(NOW - 1000)] }));

// random cases: mixed rows, logs and limits, all well formed enough to be interesting
for (let n = 0; n < 14; n++) {
  const now = NOW + int(-20, 20) * DAY + int(0, 86399) * 1000;
  const rows = Array.from({ length: int(0, 24) }, () => rowOf(now - int(-2, 9 * 24 * 3600) * 1000 - int(0, 999), { model: pick(MODELS), input: int(0, 5e6), output: int(0, 4e5), cache_read: int(0, 9e7), cache_write_5m: int(0, 3e6), cache_write_1h: int(0, 1e6) }));
  const logText = Array.from({ length: int(0, 18) }, () => rnd() < 0.1 ? pick(["garbage", "{", "", "[]"]) : llmLine(Math.floor(now / 1000) - int(0, 10 * 24 * 3600), { provider: pick(["nvidia", "ollama", "antigravity", "other"]), model: pick(MODELS), ok: rnd() < 0.8, usage: rnd() < 0.2 ? {} : { prompt_tokens: int(0, 9000), completion_tokens: int(0, 3000), ...(rnd() < 0.3 ? { total_tokens: int(0, 12000) } : {}) } })).join("\n");
  add(`random ${n}`, mk({ nowMs: now, rows, logText, limitsRaw: rnd() < 0.5 ? limitsOk({ written_at: now - int(0, 3_600_000) }) : "" }));
}
const out = cases.map((c) => ({ ...c, out: summarize(c.input) }));

// price lookup: every listed key, dated variants, near misses, regex metacharacters
const ids = [...Object.keys(PRICES), ...Object.keys(PRICES).flatMap((k) => [`${k}-20261001`, `${k}-2026100`, `${k}-202610011`, `${k}x`, `${k}-`, k.toUpperCase(), ` ${k}`]), "claude-opus-5-1", "claude-opus-5-5-20261001-extra", "claude.opus.5.5", "claude-opus-5.5", "(claude-opus-5-5)", ".*", "", "claude-opus-5-5\n"];
const prices = ids.map((m) => ({ model: m, price: priceFor(m) ?? null, cost: costOf({ at: 1, model: m, input: 1234567, output: 89012, cacheRead: 345678, cacheWrite5m: 4567, cacheWrite1h: 890 }) ?? null }));

const fixture = { now: NOW, cases: out, prices, priceTable: PRICES };
console.log(`usage fixture: ${cases.length} cases, ${prices.length} price lookups, ${writeFixture("usage/summary.json", fixture)} bytes`);
