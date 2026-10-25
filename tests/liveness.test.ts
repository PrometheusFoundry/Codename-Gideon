// Tests for src/liveness.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { orphanCheck, GRACE_MS } from "../src/liveness.ts";

const p = (o: Partial<Parameters<typeof orphanCheck>[0]> = {}) => ({ status: "running", running: true, hooked: true, trustPrompt: false, now: 1_000_000, ...o });

test("a running, hooked orchestrator is healthy and clears the timer", () => {
  assert.deepEqual(orphanCheck(p({ since: 5 })), { stale: false, since: undefined });
});

test("not hooked: the timer starts, and it goes stale only after the grace period", () => {
  const first = orphanCheck(p({ hooked: false }));
  assert.deepEqual(first, { stale: false, since: 1_000_000 });
  assert.equal(orphanCheck(p({ hooked: false, since: 1_000_000, now: 1_000_000 + GRACE_MS - 1 })).stale, false);
  assert.equal(orphanCheck(p({ hooked: false, since: 1_000_000, now: 1_000_000 + GRACE_MS })).stale, true);
});

test("console not running (app restarted) goes stale after the grace period, even if a hook was seen", () => {
  assert.equal(orphanCheck(p({ running: false, since: 0, now: GRACE_MS })).stale, true);
  assert.equal(orphanCheck(p({ running: false, hooked: false, since: 0, now: GRACE_MS })).stale, true);
});

test("starting and needs-you are checked; ready, done and stopped never are", () => {
  for (const status of ["starting", "needs-you"]) assert.equal(orphanCheck(p({ status, hooked: false, since: 0, now: GRACE_MS })).stale, true);
  for (const status of ["ready", "done", "stopped"]) assert.deepEqual(orphanCheck(p({ status, running: false, since: 0, now: GRACE_MS })), { stale: false, since: undefined });
});

test("a trust prompt waiting for the user is a slow start, not an orphan: the timer resets", () => {
  assert.deepEqual(orphanCheck(p({ hooked: false, trustPrompt: true, since: 0, now: GRACE_MS * 5 })), { stale: false, since: undefined });
});

test("a hook that arrives inside the grace period wins over the timer", () => {
  assert.equal(orphanCheck(p({ hooked: true, since: 0, now: GRACE_MS * 5 })).stale, false);
});
