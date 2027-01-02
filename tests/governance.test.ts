import { test } from "node:test";
import assert from "node:assert/strict";
import { checkAction, checkBudget, checkWorkOrder, limitsFor, DEFAULT_LIMITS, mayChangeGovernance, parseBlocker, nextStep, resumeRecord, parseResume } from "../src/governance.ts";
import { CONTRACTS } from "../src/agentcontracts.ts";

test("a contract is a ceiling: a granted tier above it does not widen it", () => {
  assert.equal(checkAction("critic", "full", "write-file").allow, false); // critic is read-only
  assert.equal(checkAction("forge", "read", "write-file").allow, false);  // granted below the contract
  assert.equal(checkAction("forge", "write", "write-file").allow, true);
});
test("push, destructive and settings need the USER's approval; an agent cannot supply it", () => {
  const no = checkAction("release", "full", "push"); assert.equal(no.allow, false); assert.equal(no.needsApproval, true);
  assert.equal(checkAction("release", "full", "push", ["push"]).allow, true);
  assert.equal(checkAction("forge", "write", "push", ["push"]).allow, false); // approval does not beat the tier ceiling
});
test("unknown agents and unknown actions are refused", () => {
  assert.equal(checkAction("nobody", "full", "read").allow, false);
  assert.equal(checkAction("forge", "write", "format-disk" as any).allow, false);
  assert.equal(checkAction("forge", "root" as any, "read").allow, true); // unknown tier counts as read, read is allowed
});
test("no agent may change governance; only the user", () => {
  for (const c of CONTRACTS) assert.equal(mayChangeGovernance(c.id), false);
  assert.equal(mayChangeGovernance("user"), true);
});
test("budget: warn, stop, invalid numbers stop, missing numbers do not hide a breach", () => {
  assert.equal(checkBudget({ contextPct: 50 }).status, "ok");
  assert.equal(checkBudget({ contextPct: 72 }).status, "warn");
  assert.equal(checkBudget({ contextPct: 85 }).status, "stop");
  assert.equal(checkBudget({ consecutiveFailures: 3 }).status, "stop");
  assert.equal(checkBudget({ turns: NaN }).status, "stop");
  assert.equal(checkBudget({ depth: 3 }).status, "stop");
  assert.equal(checkBudget({ depth: 2 }).status, "ok");
  assert.equal(checkBudget({ contextPct: 10, turns: 500 }).status, "stop");
});
test("per-agent limits can only tighten the defaults", () => {
  assert.equal(limitsFor("sentinel").maxConsecutiveFailures, 2);
  const loose = limitsFor("oracle", { ...DEFAULT_LIMITS, maxTurns: 40 }); assert.equal(loose.maxTurns, 40);
  assert.equal(limitsFor("forge").maxMinutes, DEFAULT_LIMITS.maxMinutes);
});
test("work orders for write agents need a goal and a definition of done", () => {
  assert.equal(checkWorkOrder("forge", "Goal: fix x\nDone when: tests pass").ok, true);
  assert.deepEqual(checkWorkOrder("forge", "fix the thing").missing, ["Goal", "Done when"]);
  assert.deepEqual(checkWorkOrder("forge", "## Goal\nx").missing, ["Done when"]);
  assert.equal(checkWorkOrder("oracle", "where is X?").ok, true);
});
test("blocker reports: code, reason, evidence; weak without evidence; unknown code becomes OTHER", () => {
  const b = parseBlocker("@@BLOCKED UNSAFE: would delete the backup | evidence: src/a.ts:4; cmd rm -rf")!;
  assert.equal(b.code, "UNSAFE"); assert.deepEqual(b.evidence, ["src/a.ts:4", "cmd rm -rf"]); assert.equal(b.weak, false);
  assert.equal(nextStep(b).route, "ask-user");
  const w = parseBlocker("@@BLOCKED it is hard")!; assert.equal(w.code, "OTHER"); assert.ok(w.weak); assert.equal(nextStep(w).route, "ask-for-evidence");
  assert.equal(parseBlocker("all good"), undefined);
  assert.equal(nextStep(parseBlocker("@@BLOCKED OVER_BUDGET: context 86% | evidence: status line")!).route, "resume-after-handoff");
  assert.ok(parseBlocker("@@BLOCKED LOOP: x | evidence: y\u202e z")!.evidence[0].indexOf("\u202e") < 0); // control characters are cleaned
});
test("a stopped task round-trips through its resume record", () => {
  const r = { task: "migrate boards", agent: "forge", step: "step 3 of 5", done: ["a", "b"], next: ["c"], files: ["src/x.ts"], reason: "context 86%", at: "2027-01-02T05:00:00Z" };
  assert.deepEqual(parseResume(resumeRecord(r)), r);
  assert.equal(parseResume("nothing"), undefined);
  assert.equal(parseResume("# Resume\n- Task: x"), undefined); // missing agent/step
});
