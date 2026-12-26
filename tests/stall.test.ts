// Tests for src/stall.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { isAsking, noReportVerdict, MAX_SETTLE_TRIES } from "../src/stall.ts";

test("a Claude Code permission prompt on screen is asking", () => {
  assert.equal(isAsking(" Bash command\n   npm test 2>&1; echo \"EXIT=$?\"\n Do you want to proceed?\n > 1. Yes"), true);
  assert.equal(isAsking("This command requires approval"), true);
  assert.equal(isAsking("All tests passed\n@@DONE"), false);
});

test("a worker that is still working or still printing is not reported as stopped", () => {
  assert.equal(noReportVerdict({ busy: true, ready: false, tries: 0 }), "ignore"); // new turn started: its own Stop will check again
  assert.equal(noReportVerdict({ busy: false, ready: false, tries: 0 }), "retry"); // output still arriving: report not drawn yet
});

test("a worker that really stopped quietly without a report still alerts", () => {
  assert.equal(noReportVerdict({ busy: false, ready: true, tries: 0 }), "alert");
  assert.equal(noReportVerdict({ busy: false, ready: false, tries: MAX_SETTLE_TRIES }), "alert"); // never settles: do not wait forever
});

import { loopVerdict, stepSignatures, LOOP_WARN, LOOP_NUDGE, LOOP_ALERT, PINGPONG_NUDGE, PINGPONG_ALERT } from "../src/stall.ts";
const rep = (n: number, ...p: string[]) => Array.from({ length: n }, (_, i) => p[i % p.length]);

test("the same call repeated escalates warn, nudge, alert", () => {
  assert.equal(loopVerdict(rep(LOOP_WARN - 1, "A")), "ok");
  assert.equal(loopVerdict(rep(LOOP_WARN, "A")), "warn");
  assert.equal(loopVerdict(rep(LOOP_NUDGE, "A")), "nudge");
  assert.equal(loopVerdict(rep(LOOP_ALERT, "A")), "alert");
  assert.equal(loopVerdict([...rep(LOOP_ALERT, "A"), "B"]), "ok"); // progress resets the run
});

test("A-B-A-B ping-pong is caught, varied work is not", () => {
  assert.equal(loopVerdict(rep(PINGPONG_NUDGE - 1, "A", "B")), "ok");
  assert.equal(loopVerdict(rep(PINGPONG_NUDGE, "A", "B")), "nudge");
  assert.equal(loopVerdict(rep(PINGPONG_ALERT, "A", "B")), "alert");
  assert.equal(loopVerdict(["A", "B", "C", "A", "B", "C", "A", "B"]), "ok");
});

test("stepSignatures reads Claude Code tool lines and ignores other output", () => {
  const s = stepSignatures(["● Bash(npm test 12)", "  ⎿ ok", "● Read(src/a.ts)", "plain text", "  ● Bash(npm  test 99)"]);
  assert.equal(s.length, 3);
  assert.equal(s[0], s[2]); // digits and spacing normalised
});

test("isAsking sees edit and create prompts too; loop signatures keep file digits apart", async () => {
  const { stepSignatures } = await import("../src/stall.ts");
  assert.ok(isAsking("Do you want to make this edit to a.ts?")); assert.ok(isAsking("Do you want to create b.ts?"));
  assert.notEqual(stepSignatures(["● Read(a1.ts)"])[0], stepSignatures(["● Read(a2.ts)"])[0]);
  assert.equal(stepSignatures(["● Bash(sleep 1)"])[0], stepSignatures(["● Bash(sleep 2)"])[0]);
});

import { quietSub, QUIET_MS } from "../src/stall.ts";
test("quietSub flags a running sub-agent once, after QUIET_MS without a tool call", () => {
  const s = { status: "running", startedAt: 0 };
  assert.equal(quietSub(s, QUIET_MS - 1), false);
  assert.equal(quietSub(s, QUIET_MS), true);
  assert.equal(quietSub({ ...s, lastAt: QUIET_MS }, QUIET_MS * 1.5), false); // a recent tool call resets the clock
  assert.equal(quietSub({ ...s, stalled: true }, QUIET_MS * 3), false); // flagged already
  assert.equal(quietSub({ ...s, status: "done" }, QUIET_MS * 3), false);
});
