// Tests for src/sessionclock.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { clockStep, overLimit, startOrNow, ASSESS_MS, HANDOFF_MS, MISSED_MS, STOP_MS, HOUR_MS } from "../src/sessionclock.ts";

const S = 1_000_000;

test("thresholds are 3h, 3h15, 3h30 and 3h45", () => {
  assert.deepEqual([ASSESS_MS, HANDOFF_MS, MISSED_MS, STOP_MS], [3 * HOUR_MS, 3.25 * HOUR_MS, 3.5 * HOUR_MS, 3.75 * HOUR_MS]);
});

test("before 3h nothing happens", () => {
  assert.deepEqual(clockStep(S + ASSESS_MS - 1, S, 0, true), { step: 0, action: "none" });
});

test("3h and quiet: assess; not quiet: nothing", () => {
  assert.deepEqual(clockStep(S + ASSESS_MS, S, 0, true), { step: 1, action: "assess" });
  assert.deepEqual(clockStep(S + ASSESS_MS, S, 0, false), { step: 0, action: "none" });
});

test("3h15 and quiet: handoff, even if the assess was skipped", () => {
  assert.deepEqual(clockStep(S + HANDOFF_MS, S, 1, true), { step: 2, action: "handoff" });
  assert.deepEqual(clockStep(S + HANDOFF_MS, S, 0, true), { step: 2, action: "handoff" });
  assert.deepEqual(clockStep(S + HANDOFF_MS, S, 1, false), { step: 1, action: "none" });
});

test("handoff never delivered by 3h30: handoff-missed, once", () => {
  const a = clockStep(S + MISSED_MS, S, 1, false);
  assert.deepEqual(a, { step: 3, action: "handoff-missed" });
  assert.deepEqual(clockStep(S + MISSED_MS + 1000, S, a.step, true), { step: 3, action: "none" });
});

test("no handoff-missed when the handoff was delivered", () => {
  assert.deepEqual(clockStep(S + MISSED_MS, S, 2, false), { step: 2, action: "none" });
});

test("3h45 stops even if the console is not quiet", () => {
  assert.deepEqual(clockStep(S + STOP_MS, S, 0, false), { step: 4, action: "stop" });
  assert.deepEqual(clockStep(S + STOP_MS, S, 3, false), { step: 4, action: "stop" });
});

test("time spent waiting for the user does not delay the stop (wall clock only)", () => {
  assert.equal(clockStep(S + STOP_MS, S, 2, true).action, "stop");
});

test("a step already done does not repeat", () => {
  assert.equal(clockStep(S + ASSESS_MS + 1000, S, 1, true).action, "none");
  assert.equal(clockStep(S + HANDOFF_MS + 1000, S, 2, true).action, "none");
  assert.equal(clockStep(S + STOP_MS + 1000, S, 4, true).action, "none");
});

test("pastLimit is true from 3h45 of wall time", async () => {
  const { pastLimit } = await import("../src/sessionclock.ts");
  assert.equal(pastLimit(S + STOP_MS - 1, S), false);
  assert.equal(pastLimit(S + STOP_MS, S), true);
});

test("migrateClock: legacy missions get sessionAt; legacy stopped step 3 becomes capped step 4", async () => {
  const { migrateClock } = await import("../src/sessionclock.ts");
  assert.deepEqual(migrateClock({ startedAt: 5, status: "ready", clock: 1 }), { sessionAt: 5 });
  assert.deepEqual(migrateClock({ startedAt: 5, status: "stopped", clock: 3 }), { sessionAt: 5, clock: 4, capped: true });
  assert.equal(migrateClock({ startedAt: 5, sessionAt: 2, status: "running", clock: 2 }), undefined);
  assert.equal(migrateClock({ startedAt: 5, sessionAt: 2, status: "stopped", clock: 4, capped: true }), undefined);
});

test("overLimit: false before 3h45, true from it, never for a missing start", () => {
  assert.equal(overLimit(S, S + STOP_MS - 1), false);
  assert.equal(overLimit(S, S + STOP_MS), true);
  assert.equal(overLimit(undefined, S + 10 * STOP_MS), false);
});

test("startOrNow keeps a real start and gives old runs a fresh one", () => {
  assert.equal(startOrNow(S, S + 5 * HOUR_MS), S);
  assert.equal(startOrNow(undefined, S), S);
  assert.equal(startOrNow(NaN, S), S);
  assert.equal(overLimit(startOrNow(undefined, S), S + 1000), false);
});

test("migrateClock: a user-stopped step-3 mission that has sessionAt is left alone", async () => {
  const { migrateClock } = await import("../src/sessionclock.ts");
  assert.equal(migrateClock({ startedAt: 5, sessionAt: 2, status: "stopped", clock: 3 }), undefined);
  assert.deepEqual(migrateClock({ startedAt: 5, status: "stopped", clock: 3 }), { sessionAt: 5, clock: 4, capped: true });
});
