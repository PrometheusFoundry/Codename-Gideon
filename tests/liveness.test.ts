// Tests for src/liveness.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { answerBefore, countsAsWork, endStaleSubs, interruptedByRestart, orphanCheck, trustWait, sessionUnused, missionView, GRACE_MS } from "../src/liveness.ts";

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

test("the folder trust prompt pauses the clock and rings once, unless Gideon answers it itself", () => {
  const screen = " ❯ No, exit\n   Yes, I trust this folder";
  assert.deepEqual(trustWait({ screen, running: true }), { waiting: true, notify: true });
  assert.deepEqual(trustWait({ screen, running: true, notified: true }), { waiting: true, notify: false });
  assert.deepEqual(trustWait({ screen, running: true, autoTrust: true }), { waiting: false, notify: false });
  assert.deepEqual(trustWait({ screen, running: false }), { waiting: false, notify: false }); // old scrollback, no Claude behind it
  assert.deepEqual(trustWait({ screen: "ready", running: true }), { waiting: false, notify: false });
  assert.deepEqual(trustWait({ screen, running: true, worked: true }), { waiting: false, notify: false }); // GIDEON printed those words 3 hours in: the clock keeps running
});

test("an unused chat session is unused until work is sent or tokens are counted", () => {
  assert.equal(sessionUnused({ chat: true, status: "ready", fresh: 0 }), true);
  assert.equal(sessionUnused({ chat: true, status: "ready", sends: 1, fresh: 0 }), false);
  assert.equal(sessionUnused({ chat: true, status: "ready", fresh: 5 }), false);
  assert.equal(sessionUnused({ chat: false, status: "ready", fresh: 0 }), false);
  assert.equal(sessionUnused({ chat: true, status: "starting", fresh: 0 }), false);
});

test("missionView checks its cases in order", () => {
  const live = { has: true, running: true, status: "ready" };
  assert.deepEqual(missionView({ has: false, capped: true }), { tone: "dim", text: "GIDEON is not started", actions: ["start"] });
  assert.deepEqual(missionView({ ...live, capped: true, trustWaiting: true }), { tone: "wait", text: "GIDEON stopped at the 4-hour limit", actions: ["continue"] });
  assert.deepEqual(missionView({ ...live, trustWaiting: true, status: "stopped" }), { tone: "wait", text: "GIDEON is waiting for you to trust this folder", actions: ["trust", "console"] });
  for (const status of ["stopped", "done"]) assert.deepEqual(missionView({ ...live, status, running: false }), { tone: "dim", text: "GIDEON is stopped", actions: ["continue"] });
  assert.deepEqual(missionView({ ...live, running: false }), { tone: "dim", text: "GIDEON's console has exited", actions: ["continue"] });
  assert.deepEqual(missionView({ ...live, status: "needs-you" }), { tone: "wait", text: "GIDEON needs you in its console", actions: ["console"] });
  assert.deepEqual(missionView({ ...live, status: "running" }), { tone: "run", text: "GIDEON is working", actions: ["console"] });
  assert.deepEqual(missionView({ ...live, status: "starting", task: "fix it" }), { tone: "run", text: "GIDEON is working: fix it", actions: ["console"] });
  assert.equal(missionView({ ...live, status: "running", task: "x".repeat(90) }).text, "GIDEON is working: " + "x".repeat(80) + "…");
  assert.deepEqual(missionView(live), { tone: "ok", text: "GIDEON is ready", actions: ["console"] });
});

test("a one-line answer above the marker reaches the chat", () => {
  assert.equal(answerBefore(["old", "", "pong", "second line", "", "@@DONE"], 5), "pong second line");
  assert.equal(answerBefore(["@@DONE"], 0), "");
});

test("a trust prompt on screen is not work, though its output marks the console working", () => {
  assert.equal(countsAsWork(true, false), false);
  assert.equal(countsAsWork(true, true), true);
  assert.equal(countsAsWork(false, true), false);
});

test("a session saved mid-task counts as interrupted at startup; idle, stopped and capped ones do not", () => {
  for (const status of ["running", "starting", "needs-you"]) assert.equal(interruptedByRestart({ chat: true, status }), true);
  for (const status of ["ready", "stopped", "done"]) assert.equal(interruptedByRestart({ chat: true, status }), false);
  assert.equal(interruptedByRestart({ chat: true, status: "running", capped: true }), false);
  assert.equal(interruptedByRestart({ status: "running" }), false);
});

test("sub-agents saved as running are ended at startup; finished ones keep their result", () => {
  const cards = [{ status: "running" }, { status: "done", result: "ok", endedAt: 5 }] as { status: string; endedAt?: number; result?: string }[];
  assert.equal(endStaleSubs(cards, 9), 1);
  assert.deepEqual(cards[0], { status: "done", endedAt: 9, result: "Stopped: Gideon restarted before this sub-agent finished." });
  assert.deepEqual(cards[1], { status: "done", result: "ok", endedAt: 5 });
});
