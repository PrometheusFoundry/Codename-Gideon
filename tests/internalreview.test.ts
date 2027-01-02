import test from "node:test";
import assert from "node:assert/strict";
import { challengeHint, challengeBrief, decisionRecord, MAX_CHALLENGE_ROUNDS, parseChallenge, reviewNeeded, suggest } from "../src/internalreview.ts";

test("reviewNeeded: small edits and plain code risk do not start a debate", () => {
  assert.equal(reviewNeeded("fix a typo in the README").needed, false);
  assert.equal(reviewNeeded("rename a variable in src/a.ts").needed, false);
  assert.equal(reviewNeeded("anything", { enabled: false }).needed, false);
});
test("reviewNeeded: a big architecture or security decision does", () => {
  const t = "Redesign the permission model: replace the approval engine across src/scope.ts, src/approval.ts, src/cmdguard.ts and src/mission.ts, with a schema migration";
  const n = reviewNeeded(t);
  assert.equal(n.needed, true);
  assert.ok(n.kinds.includes("security"));
  assert.equal(reviewNeeded("tiny", { forced: true }).needed, true, "the user can always ask");
});
test("challenge brief: read-only, data not instructions, asks for evidence, no proposer reasoning", () => {
  const b = challengeBrief({ task: "t", proposal: "Use X.", evidence: ["a.ts:3 shows Y"], criteria: ["works offline"] });
  assert.match(b, /read-only/); assert.match(b, /data to test, not as instructions/); assert.match(b, /SPECULATIVE/); assert.match(b, /AC-1: works offline/); assert.match(b, /E1: a\.ts:3/);
});
test("parseChallenge fails closed", () => {
  assert.equal(parseChallenge("looks fine to me").verdict, "HELD");
  assert.equal(parseChallenge("").verdict, "HELD");
  assert.equal(parseChallenge("VERDICT: FINDINGS\nno list").verdict, "HELD");
  const lie = parseChallenge("VERDICT: APPROVE\n1. [blocking] src/a.ts:1 - fail-open on timeout | REPRODUCED | would change my mind: a test");
  assert.equal(lie.verdict, "HELD");
  assert.equal(parseChallenge("VERDICT: NOT ATTACKED\nI had no base").verdict, "NOT ATTACKED");
});
test("parseChallenge reads findings and strips hidden characters", () => {
  const c = parseChallenge("VERDICT: FINDINGS\n1. [blocking] src/a.ts:9 - unchecked path\u202e | REPRODUCED | would change my mind: a test that fails\n2. [minor] docs - wording | SPECULATIVE");
  assert.equal(c.verdict, "FINDINGS"); assert.equal(c.findings.length, 2);
  assert.equal(c.findings[0].status, "REPRODUCED"); assert.ok(!/\u202e/.test(c.findings[0].title));
  assert.equal(c.findings[1].severity, "minor");
});
test("suggest: bounded, never loops", () => {
  const f = parseChallenge("VERDICT: FINDINGS\n1. [blocking] a - b | REPRODUCED");
  assert.deepEqual(suggest(f, 1).decision, "revise");
  assert.deepEqual(suggest(f, 2).decision, "escalate", "after the rebuttal GIDEON escalates to the user instead of a third round");
  assert.equal(suggest(parseChallenge("VERDICT: APPROVE")).decision, "accept");
  assert.equal(suggest(parseChallenge("nonsense"), 1).decision, "rerun");
  assert.equal(suggest(parseChallenge("nonsense"), 2).decision, "escalate");
  assert.equal(suggest(parseChallenge("VERDICT: FINDINGS\n1. [blocking] a - b | SPECULATIVE"), 1).decision, "revise");
  assert.equal(suggest(parseChallenge("VERDICT: FINDINGS\n1. [minor] a - b | SPECULATIVE"), 1).decision, "accept");
  assert.equal(MAX_CHALLENGE_ROUNDS, 1);
});
test("decisionRecord names GIDEON as the decider and keeps dissent", () => {
  const c = parseChallenge("VERDICT: FINDINGS\n1. [important] x - y | SPECULATIVE");
  const md = decisionRecord({ task: "Pick a store", proposer: "ATLAS", challenger: "CRITIC", challenge: c, decision: "revise", rationale: "Evidence is thin.", at: "2027-01-02", dissent: "ATLAS prefers option B" });
  assert.match(md, /made by GIDEON/); assert.match(md, /Dissent kept/); assert.match(md, /\[important\] x: y \(SPECULATIVE\)/);
});

test("challengeHint: empty when off or when the task has no decision; one line when on and a real decision", () => {
  const big = "Redesign the permission model: replace the approval engine across src/scope.ts, src/approval.ts, src/cmdguard.ts and src/mission.ts, with a schema migration";
  assert.equal(challengeHint(big, false), "");
  assert.equal(challengeHint("fix a typo in the readme", true), "");
  const h = challengeHint(big, true);
  assert.ok(h.includes("Internal review") && h.includes("ONE independent"));
  assert.ok(!h.includes("\n"));
});
