import { test } from "node:test";
import assert from "node:assert/strict";
import { gatherEvidence, completionVerdict, verdictLabel, type Evidence } from "../src/evidence.ts";

const sub = (type: string, result?: string, status = "done") => ({ type, status, result });
const E = (tests: Evidence["tests"], review: Evidence["review"], codeChanged: boolean): Evidence => ({ tests, review, codeChanged });

test("completionVerdict branches", () => {
  assert.equal(completionVerdict(E("pass", "pass", true)), "verified");
  assert.equal(completionVerdict(E("pass", "none", false)), "verified");
  assert.equal(completionVerdict(E("pass", "none", true)), "unverified");
  assert.equal(completionVerdict(E("none", "pass", true)), "unverified");
  assert.equal(completionVerdict(E("none", "none", false)), "unverified");
  assert.equal(completionVerdict(E("fail", "pass", true)), "failed");
  assert.equal(completionVerdict(E("pass", "fail", false)), "failed");
});

test("verdictLabel", () => {
  assert.equal(verdictLabel("verified"), "done");
  assert.equal(verdictLabel("unverified"), "done (unverified)");
  assert.equal(verdictLabel("failed"), "failed");
});

test("gatherEvidence: real-looking tester and reviewer replies", () => {
  const e = gatherEvidence({ subs: [
    sub("coder", "Files changed: src/a.ts. gate: npm test, exit 0"),
    sub("tester", "pass\n$ npm test\nexit status 0\n# tests 40 # fail 0"),
    sub("reviewer", "SPEC: pass\nQUALITY: pass\n- [minor] src/a.ts:3 - naming - rename\nNOT VERIFIED: none"),
  ] });
  assert.deepEqual(e, E("pass", "pass", true));
  assert.equal(completionVerdict(e), "verified");
});

test("gatherEvidence: failures", () => {
  assert.equal(gatherEvidence({ subs: [sub("tester", "Fail\nsrc/x.test.ts: expected 1")] }).tests, "fail");
  assert.equal(gatherEvidence({ subs: [sub("tester", "status: not-run")] }).tests, "none");
  assert.equal(gatherEvidence({ subs: [sub("reviewer", "SPEC: pass\nQUALITY: fail\n[blocking] x")] }).review, "fail");
  assert.equal(gatherEvidence({ subs: [sub("reviewer", "SPEC FAIL - missing test")] }).review, "fail");
  assert.equal(gatherEvidence({ subs: [sub("reviewer", "spec pass")] }).review, "pass");
});

test("gatherEvidence: latest tester run wins; running or empty subs ignored", () => {
  const subs = [sub("tester", "fail\nx"), sub("coder", "fixed"), sub("tester", "pass\nexit 0")];
  assert.equal(gatherEvidence({ subs }).tests, "pass");
  assert.equal(gatherEvidence({ subs: [sub("tester", "pass", "running")] }).tests, "none");
  assert.equal(gatherEvidence({ subs: [sub("tester")] }).tests, "none");
  assert.deepEqual(gatherEvidence({ subs: [] }), E("none", "none", false));
});

test("gatherEvidence: codeChanged inferred or overridden; non-verdict prose is none", () => {
  assert.equal(gatherEvidence({ subs: [sub("quick-edit", "done")] }).codeChanged, true);
  assert.equal(gatherEvidence({ subs: [sub("Explore", "found")] }).codeChanged, false);
  assert.equal(gatherEvidence({ subs: [], codeChanged: true }).codeChanged, true);
  assert.equal(gatherEvidence({ subs: [sub("tester", "The suite ran; nothing failed, I think")] }).tests, "none");
});

test("gatherEvidence: node summary counts are not verdicts; bold reviewer labels parse", () => {
  assert.equal(gatherEvidence({ subs: [sub("tester", "ℹ pass 160\nℹ fail 7\nstatus: fail")] }).tests, "fail");
  assert.equal(gatherEvidence({ subs: [sub("tester", "ℹ pass 160\nℹ fail 0")] }).tests, "none");
  assert.equal(gatherEvidence({ subs: [sub("tester", "pass\nℹ pass 160\nℹ fail 0")] }).tests, "pass");
  assert.equal(gatherEvidence({ subs: [sub("reviewer", "**SPEC:** pass\n**QUALITY:** pass")] }).review, "pass");
});

test("gatherEvidence: a coder that only wrote a text file is not a code change", () => {
  const e = gatherEvidence({ subs: [sub("coder", "C:\p\check.txt"), sub("tester", "pass: cat check.txt")] });
  assert.equal(e.codeChanged, false);
  assert.equal(completionVerdict(e), "verified");
  assert.equal(gatherEvidence({ subs: [sub("coder", "Files changed: src/a.ts"), sub("tester", "pass")] }).codeChanged, true);
});

test("fail lines: a zero count or 'fail-safe' is not a verdict; real FAIL lines still fail", () => {
  for (const t of ["pass\nFail: 0", "pass\nFail-safe mode checked", "pass\nfail: 0\n"]) assert.equal(gatherEvidence({ subs: [sub("tester", t)] }).tests, "pass", t);
  for (const t of ["FAIL", "fail: 3", "pass\nFAIL src/x.test.ts"]) assert.equal(gatherEvidence({ subs: [sub("tester", t)] }).tests, "fail", t);
});

test("missionVerdict: no sub-agents is verified unless the orchestrator wrote files; with subs the evidence decides", async () => {
  const { missionVerdict } = await import("../src/evidence.ts");
  assert.equal(missionVerdict([], false), "verified");
  assert.equal(missionVerdict([], undefined), "verified");
  assert.equal(missionVerdict([], true), "unverified");
  assert.equal(missionVerdict([sub("tester", "pass"), sub("coder", "x")], false), "unverified");
  assert.equal(missionVerdict([sub("tester", "fail")], false), "failed");
  assert.equal(missionVerdict([sub("tester", "pass")], true), "unverified"); // the orchestrator edited files itself: tests alone are not enough
  assert.equal(missionVerdict([sub("tester", "pass"), sub("reviewer", "SPEC: pass\nQUALITY: pass")], true), "verified");
});
