import { test } from "node:test";
import assert from "node:assert/strict";
import { missionVerdict, geaGap } from "../src/evidence.ts";

const subs = [
  { type: "coder", status: "done", result: "changed src/a.ts" },
  { type: "tester", status: "done", result: "pass" },
  { type: "reviewer", status: "done", result: "SPEC: pass QUALITY: pass" },
];
const rec = (o = {}) => ({ id: "gea-20261226T1", verdict: "VERIFIED", trusted: true, testsPass: true, profile: "standard", ...o });

test("off by default: the text rule alone still verifies a code change", () => {
  assert.equal(missionVerdict(subs, false, [], undefined), "verified");
  assert.equal(geaGap(subs, false, undefined), "no GEA record for this task");
});
test("requireGea: a code change without a trusted VERIFIED record is unverified", () => {
  assert.equal(missionVerdict(subs, false, [], undefined, true), "unverified");
  assert.equal(missionVerdict(subs, false, [], rec({ verdict: "INCOMPLETE" }), true), "unverified");
  assert.equal(missionVerdict(subs, false, [], rec(), true), "verified");
});
test("requireGea does not touch tasks that changed no code, and a failed record still fails", () => {
  assert.equal(missionVerdict([{ type: "tester", status: "done", result: "pass" }], false, [], undefined, true), "verified");
  assert.equal(geaGap([], false, undefined), undefined);
  assert.equal(missionVerdict(subs, false, [], rec({ verdict: "FAILED" }), true), "failed");
});
test("an untrusted chain is reported as a gap", () => assert.equal(geaGap(subs, false, rec({ trusted: false })), "the GEA evidence chain is not intact"));

test("heldForUser: only an unverified result that an enabled rule refuses is held", async () => {
  const { heldForUser } = await import("../src/evidence.ts");
  assert.equal(heldForUser("unverified", "no record", undefined, true, false), true);
  assert.equal(heldForUser("unverified", undefined, "same family", false, true), true);
  assert.equal(heldForUser("unverified", "no record", "same family", false, false), false);
  assert.equal(heldForUser("verified", "no record", undefined, true, true), false);
  assert.equal(heldForUser("failed", "no record", undefined, true, true), false);
});
