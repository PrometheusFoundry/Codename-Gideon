// Tests for scripts/perflib.mjs. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore plain .mjs
import { parse, pct, stats, table, parseBaseline, regressions } from "../scripts/perflib.mjs";

const line = (o: object) => JSON.stringify({ at: 100, provider: "nvidia", model: "m", ok: true, ms: 10, usage: { total_tokens: 5 }, ...o });

test("parse skips garbage; pct is nearest-rank", () => {
  assert.equal(parse(`${line({})}\nnot json\n\n{"x":1}`).length, 1);
  assert.equal(pct([], 50), null);
  assert.equal(pct([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 90), 9);
  assert.equal(pct([5], 90), 5);
});

test("stats: latency from successes only, failure rate, window", () => {
  const rows = parse([line({ ms: 10 }), line({ ms: 30 }), line({ ok: false, ms: 999 }), line({ at: 1, ms: 5 })].join("\n"));
  const [s] = stats(rows, 50);
  assert.equal(s.calls, 3); assert.equal(s.max, 30); assert.equal(s.tokens, 15);
  assert.ok(Math.abs(s.failRate - 1 / 3) < 1e-9);
  assert.equal(stats(rows)[0].calls, 4);
});

test("baseline round trip and 50% regression gate with 10-call minimum", () => {
  const mk = (ms: number, n: number) => parse(Array.from({ length: n }, () => line({ ms })).join("\n"));
  const base = parseBaseline("### All time\n\n" + table("All time", stats(mk(100, 12))).split("\n").slice(2).join("\n"));
  assert.deepEqual(base["nvidia/m"], { calls: 12, p50: 100, p90: 100 });
  assert.equal(regressions(base, stats(mk(151, 12))).length, 2);
  assert.equal(regressions(base, stats(mk(149, 12))).length, 0);
  assert.equal(regressions(base, stats(mk(500, 9))).length, 0, "under 10 calls is ignored");
});
