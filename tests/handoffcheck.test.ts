import { test } from "node:test";
import assert from "node:assert/strict";
import { reportProblems, openingStatus } from "../src/handoffcheck.ts";

const full = (o: Record<string, string> = {}) => Object.entries({ STATUS: "PROPOSED", OBJECTIVE: "fix x", FILES: "src/a.ts", DECISIONS: "none", EVIDENCE: "none", "NOT RUN": "tests", "OPEN ISSUES": "none", NEXT: "review", ...o }).map(([k, v]) => `${k}: ${v}`).join("\n");

test("VERIFIED without a GEA record id is a problem; with one it is fine", () => {
  assert.equal(reportProblems("VERIFIED\nnpm test passed").length, 1);
  assert.equal(reportProblems("PARTIALLY VERIFIED: ran tests only").length, 1);
  assert.deepEqual(reportProblems("VERIFIED\nEVIDENCE gea-20261226T181000Z-ab12"), []);
});
test("other opening words, tester pass/fail text and empty text make no claim", () => {
  for (const t of ["UNVERIFIED: not run", "BLOCKED", "pass\n160 tests", "SPEC pass QUALITY pass", "", "Notes about VERIFIED things"]) assert.deepEqual(reportProblems(t), [], t);
});
test("markdown marks and 'Status:' before the word are ignored; a longer word is not a prefix hit", () => {
  assert.equal(openingStatus("**VERIFIED** all good"), "VERIFIED");
  assert.equal(openingStatus("Status: PARTIALLY VERIFIED"), "PARTIALLY VERIFIED");
  assert.equal(openingStatus("VERIFIEDISH"), undefined);
  assert.equal(openingStatus("UNVERIFIED"), "UNVERIFIED");
});
test("a full handoff is checked field by field", () => {
  assert.deepEqual(reportProblems(full()), []);
  assert.ok(reportProblems(full({ STATUS: "VERIFIED" })).some((p) => p.startsWith("handoff:")));
  assert.ok(reportProblems(full().replace(/NEXT:.*/, "")).some((p) => p.includes("missing NEXT")));
});
