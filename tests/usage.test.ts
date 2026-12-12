// Tests for src/usage.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { claudeRows, priceFor, costOf, totals, byDay, window5h, window7d, limitsView, type ClaudeRow } from "../src/usage.ts";
import { PRICES } from "../src/models.ts";
import { parseUsageLog } from "../src/budget.ts";

const row = (o: Partial<ClaudeRow> = {}): ClaudeRow => ({ at: 1000, model: "claude-opus-5-5", input: 0, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, ...o });
const H = 3_600_000;

test("claudeRows maps snake_case and drops garbage", () => {
  const r = claudeRows([{ at: 5, model: "m", input: 1, output: 2, cache_read: 3, cache_write_5m: 4, cache_write_1h: 5 }, null, 7, { at: "x" }, { model: "no time" }]);
  assert.deepEqual(r, [{ at: 5, model: "m", input: 1, output: 2, cacheRead: 3, cacheWrite5m: 4, cacheWrite1h: 5 }]);
});

test("costOf: Opus 5.5 1M in + 1M out = 24 USD; 5m and 1h writes priced apart; unknown is undefined", () => {
  assert.equal(costOf(row({ input: 1e6, output: 1e6 })), 24);
  assert.equal(costOf(row({ cacheWrite5m: 1e6 })), 5);
  assert.equal(costOf(row({ cacheWrite1h: 1e6 })), 8);
  assert.equal(costOf(row({ cacheRead: 1e6 })), 0.2);
  assert.equal(costOf(row({ model: "claude-mystery-9", input: 1e6 })), undefined);
  assert.equal(priceFor("claude-opus-5-5-20261101")?.input, 4);
  assert.equal(priceFor("claude-opus-5-1"), undefined);
  assert.equal(priceFor("claude-opus-5")?.input, 5);
});

test("totals: unknown model counts as unpriced, cost unchanged; llm rows are free and failures are not calls", () => {
  const llm = parseUsageLog([
    `{"at":2,"provider":"nvidia","model":"n","ok":true,"usage":{"total_tokens":15}}`,
    `{"at":2,"provider":"nvidia","model":"n","ok":false,"usage":null}`,
    `{"at":3,"provider":"ollama","model":"q","ok":true,"usage":{"prompt_tokens":7,"completion_tokens":3}}`,
    `{"at":4,"provider":"ollama","model":"q","ok":true,"usage":{"prompt_tokens":1,"completion_tokens":1}}`,
  ].join("\n"));
  const t = totals([row({ at: 2000, input: 10, output: 5, cacheRead: 100 }), row({ at: 2000, model: "claude-mystery-9", input: 1 })], llm, 0);
  assert.equal(t["claude-opus-5-5"].fresh, 15); assert.equal(t["claude-opus-5-5"].cached, 100);
  assert.equal(t["claude-mystery-9"].unpriced, 1); assert.equal(t["claude-mystery-9"].costUsd, 0);
  assert.equal(t.n.calls, 1); assert.equal(t.n.fresh, 15); assert.equal(t.n.costUsd, 0);
  assert.equal(t.q.calls, 2); assert.equal(t.q.fresh, 12);
  assert.equal(Object.values(t).filter((x) => x.costUsd === 0).length >= 2, true);
});

test("byDay buckets by local day", () => {
  const d = (h: number, m: number) => new Date(2026, 10, 7, h, m).getTime();
  const days = byDay([row({ at: d(23, 59), input: 1 }), row({ at: new Date(2026, 10, 8, 0, 1).getTime(), input: 2 })], [], new Date(2026, 10, 8, 12, 0).getTime(), 2);
  assert.deepEqual(days.map((x) => [x.day, x.total.fresh]), [["2026-11-07", 1], ["2026-11-08", 2]]);
});

test("window5h: block rule, live vs expired, none without rows", () => {
  assert.equal(window5h([], 10 * H), undefined);
  const rows = [row({ at: 1 * H, input: 1 }), row({ at: 3 * H, input: 2 }), row({ at: 7 * H, input: 4 })];
  const live = window5h(rows, 8 * H)!;
  assert.deepEqual([live.startMs, live.endMs, live.live, live.total.fresh], [7 * H, 12 * H, true, 4]);
  const old = window5h(rows.slice(0, 2), 7 * H)!;
  assert.deepEqual([old.startMs, old.live, old.total.fresh], [1 * H, false, 3]);
});

test("window7d boundary is inclusive at now-7d", () => {
  const now = 20 * 24 * H;
  const t = window7d([row({ at: now - 7 * 24 * H, input: 1 }), row({ at: now - 7 * 24 * H - 1, input: 10 }), row({ at: now, input: 100 })], now);
  assert.equal(t.fresh, 101);
});

test("limitsView: none, garbage, expired window dropped, age, pct clamped, strings ignored", () => {
  const now = 1_000_000_000_000;
  assert.deepEqual(limitsView("", now), { state: "none" });
  assert.deepEqual(limitsView("not json", now), { state: "none" });
  assert.deepEqual(limitsView(JSON.stringify({ rate_limits: {} }), now), { state: "none" });
  const v = limitsView(JSON.stringify({ written_at: now - 60_000, rate_limits: {
    five_hour: { used_percentage: 140, resets_at: now / 1000 + 100 }, seven_day: { used_percentage: 50, resets_at: now / 1000 - 1 } } }), now);
  assert.deepEqual(v, { state: "ok", ageMs: 60_000, fiveHour: { pct: 100, resetsAt: now + 100_000 }, sevenDay: undefined });
  const s = limitsView(JSON.stringify({ written_at: now, rate_limits: { five_hour: { used_percentage: "<b>9</b>", resets_at: "x" } } }), now);
  assert.deepEqual(s, { state: "ok", ageMs: 0, fiveHour: undefined, sevenDay: undefined });
});

const near = (a: number | undefined, b: number) => assert.ok(a !== undefined && Math.abs(a - b) < 1e-9, `expected ${b}, got ${a}`);

test("claudeRows: non-array input, negative or string numbers and non-numeric times are dropped or zeroed", () => {
  assert.deepEqual(claudeRows(null as unknown as unknown[]), []);
  assert.deepEqual(claudeRows("x" as unknown as unknown[]), []);
  assert.deepEqual(claudeRows([{ at: -5, model: "m" }, { at: "5", model: "m" }]), []);
  assert.deepEqual(claudeRows([{ at: 9, model: "m", input: -10, output: "3", cache_read: -1 }]),
    [{ at: 9, model: "m", input: 0, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0 }]);
});

test("PRICES pins the Opus 5.5 row; 1M in + 1M out = 24 USD by that table", () => {
  assert.deepEqual(PRICES["claude-opus-5-5"], { input: 4, write5m: 5, write1h: 8, read: 0.2, output: 20 });
  near(costOf(row({ input: 1e6, output: 1e6 })), PRICES["claude-opus-5-5"].input + PRICES["claude-opus-5-5"].output);
  near(costOf(row({ input: 5e5, output: 5e5 })), 12);
  near(costOf(row({ model: "claude-sonnet-5-5", input: 1e6, output: 1e6 })), 12);
  near(costOf(row({ model: "claude-haiku-5-5", input: 1e6 })), 0.1);
  assert.equal(costOf(row({ input: 0, output: 0 })), 0);
});

test("costOf: 5m and 1h cache writes, reads, input and output summed per component", () => {
  const r = row({ input: 1, output: 2, cacheRead: 3, cacheWrite5m: 4, cacheWrite1h: 5 });
  near(costOf(r), (1 * 4 + 2 * 20 + 3 * 0.2 + 4 * 5 + 5 * 8) / 1e6);
  const t = totals([r], [], 0)["claude-opus-5-5"];
  assert.deepEqual([t.calls, t.fresh, t.cached, t.unpriced], [1, 3, 12, 0]);
});

test("unknown models are never priced: undefined cost, unpriced count, no family fallback", () => {
  for (const m of ["claude-opus-6-0", "claude-opus", "", "claude-sonnet-5-50", "claude-opus-5-5-2026110", "claude-opus-5-5-202611011"]) {
    assert.equal(priceFor(m), undefined, `priceFor(${JSON.stringify(m)})`);
    assert.equal(costOf(row({ model: m, input: 1e6, cacheWrite1h: 1e6 })), undefined, `costOf(${JSON.stringify(m)})`);
  }
  const t = totals([row({ model: "claude-opus-6-0", input: 7 })], [], 0)["claude-opus-6-0"];
  assert.deepEqual([t.calls, t.fresh, t.costUsd, t.unpriced], [1, 7, 0, 1]);
});

test("totals: llm merge with 4 rows (one ok:false) gives 3 calls, free cost, failed row adds no tokens", () => {
  const llm = parseUsageLog([
    `{"at":2,"provider":"nvidia","model":"n","ok":true,"usage":{"total_tokens":15}}`,
    `{"at":2,"provider":"nvidia","model":"n","ok":false,"usage":null}`,
    `{"at":3,"provider":"ollama","model":"q","ok":true,"usage":{"prompt_tokens":7,"completion_tokens":3}}`,
    `{"at":4,"provider":"ollama","model":"q","ok":true,"usage":{"prompt_tokens":1,"completion_tokens":1}}`,
    `{"at":2,"provider":"nvidia","model":"claude-opus-5-5","ok":true,"usage":{"total_tokens":1000000}}`,
  ].join("\n"));
  const t = totals([row({ at: 2000, input: 1e6, output: 1e6 })], llm, 0);
  assert.deepEqual([t.n.calls, t.n.fresh, t.n.costUsd], [1, 15, 0]);
  assert.deepEqual([t.q.calls, t.q.fresh, t.q.costUsd], [2, 12, 0]);
  // llm row naming a priced Claude model merges into the same key: adds a call and tokens, no cost
  assert.deepEqual([t["claude-opus-5-5"].calls, t["claude-opus-5-5"].fresh], [2, 3_000_000]);
  near(t["claude-opus-5-5"].costUsd, 24);
  assert.equal(parseUsageLog(`{"at":1,"provider":"x","model":"m","ok":false}`)[0].ok, false);
});

test("totals: untilMs excludes rows at or after it, sinceMs includes rows at it", () => {
  const rows = [row({ at: 100, input: 1 }), row({ at: 200, input: 2 }), row({ at: 300, input: 4 })];
  assert.equal(totals(rows, [], 100, 300)["claude-opus-5-5"].fresh, 3);
  assert.equal(totals(rows, [], 201)["claude-opus-5-5"].fresh, 4);
});

test("byDay: local midnight belongs to the new day, 23:59:59.999 to the old one, older rows dropped", () => {
  const mid = new Date(2026, 10, 8, 0, 0, 0, 0).getTime();
  const last = new Date(2026, 10, 7, 23, 59, 59, 999).getTime();
  const older = new Date(2026, 10, 6, 23, 59, 59, 999).getTime();
  const days = byDay([row({ at: older, input: 100 }), row({ at: last, input: 1 }), row({ at: mid, input: 2 })], [], new Date(2026, 10, 8, 9, 0).getTime(), 2);
  assert.deepEqual(days.map((x) => [x.day, x.total.fresh]), [["2026-11-07", 1], ["2026-11-08", 2]]);
});

test("window5h: continuous hourly run 0..31 h starts a new block every row at or after start+5 h", () => {
  const rows = Array.from({ length: 32 }, (_, h) => row({ at: h * H, input: 1 }));
  const w = window5h(rows, 32 * H)!;
  // blocks start at 0,5,10,...,30 h; the block at 30 h holds 30 h and 31 h
  assert.deepEqual([w.startMs, w.endMs, w.live, w.total.fresh], [30 * H, 35 * H, true, 2]);
});

test("window5h: a row exactly 5 h after block start opens a new block; one ms earlier stays in it", () => {
  const exact = window5h([row({ at: 0, input: 1 }), row({ at: 5 * H, input: 2 })], 5 * H)!;
  assert.deepEqual([exact.startMs, exact.total.fresh], [5 * H, 2]);
  const early = window5h([row({ at: 0, input: 1 }), row({ at: 5 * H - 1, input: 2 })], 5 * H)!;
  assert.deepEqual([early.startMs, early.total.fresh], [0, 3]);
});

test("window5h: live is false exactly at block end (now < end is strict)", () => {
  assert.equal(window5h([row({ at: 0, input: 1 })], 5 * H - 1)!.live, true);
  assert.equal(window5h([row({ at: 0, input: 1 })], 5 * H)!.live, false);
});

test("window5h: rows after now do not count toward the block total (window7d already excludes them)", () => {
  // Candidate bug: block start ignores rows after now, but the total loop does not filter them.
  const w = window5h([row({ at: 1 * H, input: 1 }), row({ at: 3 * H, input: 2 }), row({ at: 7 * H, input: 4 })], 2 * H)!;
  assert.deepEqual([w.startMs, w.total.fresh], [1 * H, 1]);
});

test("window7d: a row after now is excluded and a row exactly at now is included", () => {
  const now = 20 * 24 * H;
  const t = window7d([row({ at: now + 1, input: 1000 }), row({ at: now, input: 3 })], now);
  assert.equal(t.fresh, 3);
});

test("limitsView: missing written_at, zero/negative/string written_at, non-object JSON are all state none", () => {
  const now = 1_000_000_000_000;
  const win = { five_hour: { used_percentage: 10, resets_at: now / 1000 + 100 } };
  assert.deepEqual(limitsView(JSON.stringify({ rate_limits: win }), now), { state: "none" });
  assert.deepEqual(limitsView(JSON.stringify({ written_at: 0, rate_limits: win }), now), { state: "none" });
  assert.deepEqual(limitsView(JSON.stringify({ written_at: -1, rate_limits: win }), now), { state: "none" });
  assert.deepEqual(limitsView(JSON.stringify({ written_at: String(now), rate_limits: win }), now), { state: "none" });
  for (const raw of ["[]", "null", "5", "\"text\""]) assert.deepEqual(limitsView(raw, now), { state: "none" }, raw);
});

test("limitsView: age from written_at; written_at more than 60 s in the future is state none; within 60 s clamps age to 0", () => {
  const now = 1_000_000_000_000;
  assert.deepEqual(limitsView(JSON.stringify({ written_at: now + 5000 }), now), { state: "ok", ageMs: 0, fiveHour: undefined, sevenDay: undefined });
  assert.deepEqual(limitsView(JSON.stringify({ written_at: now + 61_000 }), now), { state: "none" });
  assert.deepEqual(limitsView(JSON.stringify({ written_at: now - 3_600_000 }), now), { state: "ok", ageMs: 3_600_000, fiveHour: undefined, sevenDay: undefined });
});

test("limitsView: pct clamped to 0..100 at both ends, exact 0 and 100 kept, reset exactly now is dropped", () => {
  const now = 1_000_000_000_000;
  const v = limitsView(JSON.stringify({ written_at: now - 1, rate_limits: {
    five_hour: { used_percentage: -5, resets_at: now / 1000 + 10 },
    seven_day: { used_percentage: 100, resets_at: now / 1000 + 10 } } }), now);
  assert.deepEqual(v, { state: "ok", ageMs: 1, fiveHour: { pct: 0, resetsAt: now + 10_000 }, sevenDay: { pct: 100, resetsAt: now + 10_000 } });
  const edge = limitsView(JSON.stringify({ written_at: now, rate_limits: { five_hour: { used_percentage: 0, resets_at: now / 1000 } } }), now);
  assert.deepEqual(edge, { state: "ok", ageMs: 0, fiveHour: undefined, sevenDay: undefined });
});

test("limitsView: non-number pct or reset (object, boolean, string) drops only that window; missing five_hour keeps seven_day", () => {
  const now = 1_000_000_000_000;
  const v = limitsView(JSON.stringify({ written_at: now, rate_limits: {
    seven_day: { used_percentage: 42, resets_at: now / 1000 + 60 } } }), now);
  assert.deepEqual(v, { state: "ok", ageMs: 0, fiveHour: undefined, sevenDay: { pct: 42, resetsAt: now + 60_000 } });
  const junk = limitsView(JSON.stringify({ written_at: now, rate_limits: {
    five_hour: { used_percentage: {}, resets_at: now / 1000 + 60 }, seven_day: { used_percentage: true, resets_at: now / 1000 + 60 } } }), now);
  assert.deepEqual(junk, { state: "ok", ageMs: 0, fiveHour: undefined, sevenDay: undefined });
});

test("totals: antigravity rows count as calls with unknown cost, not free", () => {
  const llm = parseUsageLog(`{"at":2,"provider":"antigravity","model":"agy:gemini-3.8-flash-low","ok":true,"usage":{"prompt_tokens":0,"completion_tokens":0}}\n{"at":3,"provider":"antigravity","model":"agy:gemini-3.8-flash-low","ok":false,"usage":null}`);
  const t = totals([], llm, 0)["agy:gemini-3.8-flash-low"];
  assert.deepEqual([t.calls, t.unpriced, t.costUsd], [1, 1, 0]);
});
test("limitsView: written_at in seconds or ms gives the same age", () => {
  const now = 1_800_000_000_000, rl = { five_hour: { used_percentage: 10, resets_at: (now + 3600_000) / 1000 } };
  const ms = limitsView(JSON.stringify({ written_at: now - 60_000, rate_limits: rl }), now), sec = limitsView(JSON.stringify({ written_at: (now - 60_000) / 1000, rate_limits: rl }), now);
  assert.equal((ms as any).ageMs, 60_000);
  assert.deepEqual(sec, ms);
});

// ----- 0.9.62: the page reads a Rust summary (usage_summary); these guard the TS side of that seam -----
import { dayBounds, liveLimits } from "../src/usage.ts";
import { readFileSync } from "node:fs";
test("dayBounds: seven local days, oldest first, contiguous, the last one holds now", () => {
  const now = new Date(2026, 10, 8, 9, 30).getTime(), d = dayBounds(now, 7);
  assert.equal(d.length, 7); assert.equal(d[6].day, "2026-11-08"); assert.equal(d[0].day, "2026-11-02");
  for (let i = 1; i < 7; i++) assert.equal(d[i].start, d[i - 1].end);
  assert.ok(d[6].start <= now && now < d[6].end);
  assert.deepEqual(dayBounds(now, 0), []);
});
test("liveLimits: ages the file view and drops a window whose reset has passed since the scan", () => {
  const t0 = 1_800_000_000_000, v = limitsView(JSON.stringify({ written_at: t0 - 60_000, rate_limits: { five_hour: { used_percentage: 10, resets_at: (t0 + 30_000) / 1000 }, seven_day: { used_percentage: 5, resets_at: (t0 + 3600_000) / 1000 } } }), t0);
  const a = liveLimits(v, t0, t0 + 10_000) as any; assert.equal(a.ageMs, 70_000); assert.ok(a.fiveHour && a.sevenDay);
  const b = liveLimits(v, t0, t0 + 30_000) as any; assert.equal(b.fiveHour, undefined); assert.ok(b.sevenDay);
  assert.deepEqual(liveLimits({ state: "none" }, t0, t0 + 5), { state: "none" });
});
test("the Usage page asks the Rust core for its numbers", () => {
  const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const cmd = src("../src/command.ts");
  assert.ok(cmd.includes('invoke<UsageSummary>("usage_summary"'));
  for (const gone of ['invoke<unknown[]>("usage_scan"', '"usage_llm_log"', "claude-limits.json"]) assert.ok(!cmd.includes(gone), gone);
  assert.ok(cmd.includes("uBusy = true; uTryAt = Date.now()") && cmd.includes("Date.now() - uTryAt > 60000")); // a failed scan also waits a minute
  assert.ok(src("../src-tauri/src/lib.rs").includes("usage_cmd::usage_summary"));
  assert.ok(src("../src-tauri/src/usage_cmd.rs").includes("pub async fn usage_summary"));
});

test("settle: a hung or failing source falls back without blocking the others", async () => {
  const { settle } = await import("../src/usage.ts");
  const hung = new Promise<number[]>(() => {});
  const [a, b, c] = await Promise.all([settle(Promise.resolve([1]), 50, []), settle(hung, 20, [] as number[]), settle(Promise.reject(new Error("x")), 50, [] as number[])]);
  assert.deepEqual(a, { ok: true, value: [1] });
  assert.deepEqual(b, { ok: false, value: [] });
  assert.deepEqual(c, { ok: false, value: [] });
});
