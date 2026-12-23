import test from "node:test";
import assert from "node:assert/strict";
import { rollup, sessionBlocks, addTotals } from "../src/usage.ts";

const T = (fresh: number, calls = 1) => ({ calls, fresh, cached: 0, costUsd: fresh / 100, unpriced: 0 });
const NOW = new Date(2026, 11, 23, 12).getTime(); // Wed 2026-12-23 local

test("week rollup starts on Monday and sums the days", () => {
  const w = rollup([{ day: "2026-12-21", total: T(10) }, { day: "2026-12-23", total: T(5) }, { day: "2026-12-20", total: T(7) }], "week", NOW, 3);
  assert.deepEqual(w.map((b) => [b.key, b.total.fresh]), [["2026-12-07", 0], ["2026-12-14", 7], ["2026-12-21", 15]]);
});
test("month and day rollups keep empty periods at zero", () => {
  const m = rollup([{ day: "2026-10-31", total: T(4) }, { day: "2026-12-01", total: T(6) }], "month", NOW, 3);
  assert.deepEqual(m.map((b) => [b.key, b.total.fresh]), [["2026-10", 4], ["2026-11", 0], ["2026-12", 6]]);
  const d = rollup([{ day: "2026-12-22", total: T(2) }], "day", NOW, 3);
  assert.deepEqual(d.map((b) => [b.key, b.total.fresh]), [["2026-12-21", 0], ["2026-12-22", 2], ["2026-12-23", 0]]);
});
test("year rollup runs from the first active year to now; bad keys are dropped", () => {
  const y = rollup([{ day: "2025-03-01", total: T(3) }, { day: "nope", total: T(99) }, { day: "2026-01-02", total: T(1) }], "year", NOW);
  assert.deepEqual(y.map((b) => [b.key, b.total.fresh]), [["2025", 3], ["2026", 1]]);
  assert.deepEqual(rollup([], "year", NOW).map((b) => b.key), ["2026"]);
});
test("sessionBlocks keeps valid blocks only", () => {
  const s = sessionBlocks([{ startMs: 1000, endMs: 2000, live: true, total: { fresh: 5, calls: 1 } }, { startMs: "x", endMs: 1 }, null]);
  assert.equal(s.length, 1); assert.equal(s[0].live, true); assert.equal(s[0].total.fresh, 5);
  assert.deepEqual(sessionBlocks("nope"), []);
});
test("addTotals adds every field", () => assert.equal(addTotals(T(1), T(2)).fresh, 3));
