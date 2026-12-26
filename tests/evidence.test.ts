import { test } from "node:test";
import assert from "node:assert/strict";
import { gatherEvidence, completionVerdict, verdictLabel, parseGitSnap, gitChangedSource, staleReport, sendMark, type Evidence } from "../src/evidence.ts";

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

test("gitChangedSource: shell edits to source files count, notes and untouched files do not", () => {
  const before = parseGitSnap("abc\n", " M README.md\n?? notes.txt\n", "1\t0\tREADME.md\n");
  assert.equal(gitChangedSource(before, parseGitSnap("abc", " M README.md\n?? notes.txt\n", "1\t0\tREADME.md\n")), false);
  assert.equal(gitChangedSource(before, parseGitSnap("abc", " M README.md\n M src/a.ts\n?? notes.txt\n", "1\t0\tREADME.md\n2\t1\tsrc/a.ts\n")), true);
  assert.equal(gitChangedSource(before, parseGitSnap("abc", " M README.md\n?? notes.txt\n?? check.txt\n", "1\t0\tREADME.md\n")), false);
  assert.equal(gitChangedSource(before, parseGitSnap("def", " M README.md\n?? notes.txt\n", "1\t0\tREADME.md\n"), ["src/lib.rs"]), true);
  assert.equal(gitChangedSource(parseGitSnap("a", " M src/a.ts\n", "1\t0\tsrc/a.ts\n"), parseGitSnap("a", " M src/a.ts\n", "3\t0\tsrc/a.ts\n")), true);
  assert.equal(gitChangedSource(parseGitSnap("a", "R  old.ts -> new.ts\n", ""), parseGitSnap("a", "", "")), true);
});

test("staleReport: an identical report counts once the new task's echo sits above it", () => {
  const old = ["fix the build", "@@DONE all good"], mark = sendMark("fix   the build");
  assert.equal(staleReport(old, 1, "all good", "all good", mark), false); // echo above the marker: a fresh report
  assert.equal(staleReport([...old, "fix the build"], 1, "all good", "all good", mark), true); // sent again, no new marker yet
  assert.equal(staleReport(["@@DONE all good"], 0, "all good", "all good", mark), true); // echo scrolled off: old rule
  assert.equal(staleReport(["@@DONE other"], 0, "other", "all good", mark), false);
  assert.equal(staleReport([...old, "fix the build: done"], 1, "all good fix the build: done", "all good fix the build: done", mark), false); // the report quotes the task
  assert.equal(staleReport(["@@DONE all good"], 0, "all good", "all good", undefined), true);
});

// ----- Phase 4: numbered acceptance criteria -----
import { parseAcs, evidenceRows, missingAcs, missionVerdict as mv } from "../src/evidence.ts";
const brief = "Goal: export\nAC-1: CSV export works offline\n- AC-2: the button shows a spinner\n**AC-3**: errors are shown\nNot an ac: AC-four";
const tester = (result: string) => ({ type: "tester", status: "done", result });
const reviewer = (result: string) => ({ type: "reviewer", status: "done", result });
const coder = (result: string) => ({ type: "coder", status: "done", result });

test("acceptance criteria are read from a brief", () => {
  assert.deepEqual(Object.keys(parseAcs(brief)), ["AC-1", "AC-2", "AC-3"]);
  assert.equal(parseAcs(brief)["AC-2"], "the button shows a spinner");
});

test("a seeded task with 3 ACs where one is skipped ends done (unverified), naming it", () => {
  const subs = [coder("Edited src/export.ts"), tester("pass\nEVIDENCE AC-1 | PASS | csv written offline | npm test\nEVIDENCE AC-3 | PASS | error toast seen | tests/export.test.ts"), reviewer("SPEC: pass\nQUALITY: pass")];
  assert.equal(mv(subs, true, ["AC-1", "AC-2", "AC-3"]), "unverified");
  assert.deepEqual(missingAcs(subs, ["AC-1", "AC-2", "AC-3"]), ["AC-2"]);
});

test("all three PASS rows from verifiers make it verified; any FAIL fails it", () => {
  const ok = [coder("src/export.ts"), tester("pass\nEVIDENCE AC-1 | PASS | a | b\nEVIDENCE AC-2 | PASS | c | d"), reviewer("SPEC: pass\nQUALITY: pass\nEVIDENCE AC-3 | PASS | e | src/x.ts:4")];
  assert.equal(mv(ok, true, ["AC-1", "AC-2", "AC-3"]), "verified");
  assert.equal(evidenceRows(ok).length, 3);
  const bad = [...ok.slice(0, 2), reviewer("SPEC: pass\nQUALITY: pass\nEVIDENCE AC-3 | FAIL | no error shown | src/x.ts:4")];
  assert.equal(mv(bad, true, ["AC-1", "AC-2", "AC-3"]), "failed");
});

test("rows count only from verifier agents, never from the coder", () => {
  const subs = [coder("EVIDENCE AC-1 | PASS | I did it | trust me"), tester("pass")];
  assert.equal(evidenceRows(subs).length, 0);
  assert.equal(mv(subs, true, ["AC-1"]), "unverified");
});

test("without numbered criteria the legacy pass / SPEC: pass rule still decides", () => {
  assert.equal(mv([coder("src/a.ts"), tester("pass"), reviewer("SPEC: pass\nQUALITY: pass")], true), "verified");
  assert.equal(mv([coder("src/a.ts"), tester("pass")], true), "unverified");
  assert.equal(mv([], false), "verified");
  assert.equal(mv([], false, ["AC-1"]), "unverified"); // criteria were set but nobody verified them
});

test("review fixes: a later reviewer PASS cannot erase the tester's FAIL; a rerun by the same verifier can", () => {
  const acs = ["AC-1"];
  assert.equal(mv([coder("src/a.ts"), tester("fail\nEVIDENCE AC-1 | FAIL | crash | npm test"), reviewer("SPEC: pass\nQUALITY: pass\nEVIDENCE AC-1 | PASS | looks right | src/a.ts")], true, acs), "failed");
  assert.equal(mv([coder("src/a.ts"), tester("fail\nEVIDENCE AC-1 | FAIL | crash | npm test"), coder("fixed src/a.ts"), tester("pass\nEVIDENCE AC-1 | PASS | fixed | npm test"), reviewer("SPEC: pass\nQUALITY: pass")], true, acs), "verified");
});

test("review fixes: malformed FAIL rows still fail; pipes are allowed in the observation", () => {
  for (const row of ["EVIDENCE AC-1 | FAIL", "EVIDENCE AC-1 | FAIL | expected a | b | cmd", "EVIDENCE AC-1 FAIL: no output"])
    assert.equal(evidenceRows([tester(`pass\n${row}`)])[0]?.result, "FAIL", row);
  const r = evidenceRows([tester("EVIDENCE AC-1 | PASS | 0 failures | npm test | log.txt")])[0];
  assert.equal(r.result, "PASS"); assert.equal(r.observation, "0 failures"); assert.equal(r.artifact, "npm test | log.txt");
});

test("review fixes: quoted rows are not credited to the verifier", () => {
  assert.equal(evidenceRows([reviewer("The coder wrote:\n> EVIDENCE AC-1 | PASS | done | x\n* EVIDENCE AC-1 | PASS | done | x")]).length, 0);
  assert.equal(evidenceRows([reviewer("- EVIDENCE AC-1 | PASS | seen | src/a.ts:3")]).length, 1);
});

test("review fixes: AC ids are normalised, capped, and never span lines", () => {
  assert.deepEqual(Object.keys(parseAcs("AC-01: x")), ["AC-1"]);
  assert.deepEqual(Object.keys(parseAcs("see AC-1\n- next line")), []);
  assert.equal(Object.keys(parseAcs(Array.from({ length: 30 }, (_, i) => `AC-${i + 1}: c${i}`).join("\n"))).length, 10);
  assert.equal(evidenceRows([tester("EVIDENCE AC-01 | PASS | ok | t")])[0].ac, "AC-1");
});

test("a copied format line is not a verdict", () => {
  for (const t of ["Status: pass, fail or not-run", "Pass or fail: could not run the suite, no node installed", "pass / fail"]) assert.equal(gatherEvidence({ subs: [sub("tester", t)] }).tests, "none", t);
  for (const t of ["I could not finish. Format asked: SPEC: pass or fail, QUALITY: pass or fail.", "SPEC: fail or pass? unsure"]) assert.equal(gatherEvidence({ subs: [sub("reviewer", t)] }).review, "none", t);
  // a real verdict still counts, with or without a trailing note
  assert.equal(gatherEvidence({ subs: [sub("tester", "pass: all 12 tests")] }).tests, "pass");
  assert.equal(gatherEvidence({ subs: [sub("reviewer", "SPEC: pass\nQUALITY: fail")] }).review, "fail");
  assert.equal(gatherEvidence({ subs: [sub("reviewer", "SPEC: pass (AC-1, AC-2)\nQUALITY: pass")] }).review, "pass");
});
