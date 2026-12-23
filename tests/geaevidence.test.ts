import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeGea, type GeaRecord } from "../src/geaevidence.ts";
import { missionVerdict, type SubRecord } from "../src/evidence.ts";

const T0 = Date.parse("2026-12-23T18:00:00Z");
const rec = (over: Partial<GeaRecord> = {}): GeaRecord => ({ id: "gea-1", profile: "quick", verdict: "VERIFIED", finishedAt: "2026-12-23T18:05:00Z", git: { head: "abc" }, checks: [{ id: "typecheck", status: "PASS" }, { id: "test", status: "PASS" }], ...over });
const sum = (records: GeaRecord[], o: Partial<Parameters<typeof summarizeGea>[1]> = {}) => summarizeGea(records, { since: T0, head: "abc", chainOk: true, ...o });

test("summarizeGea picks the newest record in the task window for this head", () => {
  const s = sum([rec({ id: "old", finishedAt: "2026-12-23T17:00:00Z" }), rec({ id: "a" }), rec({ id: "b", finishedAt: "2026-12-23T18:30:00Z", verdict: "FAILED" })]);
  assert.equal(s?.id, "b"); assert.equal(s?.verdict, "FAILED");
});
test("a record for another commit or before the task is ignored", () => {
  assert.equal(sum([rec({ git: { head: "zzz" } })]), undefined);
  assert.equal(sum([rec({ finishedAt: "2026-12-23T17:59:00Z" })]), undefined);
  assert.equal(sum([rec({ finishedAt: "nonsense" })]), undefined);
});
test("a record without a commit hash is ignored, and order in the list does not matter", () => {
  assert.equal(sum([rec({ git: {} })]), undefined);
  assert.equal(sum([rec({ id: "late", finishedAt: "2026-12-23T18:40:00Z" }), rec({ id: "early" })])?.id, "late");
});
test("testsPass needs a PASS test or regression check; trust comes from the chain check", () => {
  assert.equal(sum([rec()])?.testsPass, true);
  assert.equal(sum([rec({ checks: [{ id: "test", status: "NOT_APPLICABLE" }] })])?.testsPass, false);
  assert.equal(sum([rec()], { chainOk: false })?.trusted, false);
});

const reviewer: SubRecord = { type: "reviewer", status: "done", result: "SPEC: pass\nQUALITY: pass" };
const coder: SubRecord = { type: "coder", status: "done", result: "edited src/a.ts" };
const tester = (r: string): SubRecord => ({ type: "tester", status: "done", result: r });
const gea = (o: Partial<NonNullable<ReturnType<typeof sum>>> = {}) => ({ ...sum([rec()])!, ...o });

test("without a GEA record the verdict is exactly the old rule", () => {
  assert.equal(missionVerdict([coder, reviewer], false, []), "unverified");
  assert.equal(missionVerdict([coder, tester("pass"), reviewer], false, []), "verified");
});
test("a trusted VERIFIED record replaces a missing tester report but the reviewer is still required", () => {
  assert.equal(missionVerdict([coder, reviewer], false, [], gea()), "verified");
  assert.equal(missionVerdict([coder], false, [], gea()), "unverified");
});
test("a record never overrides a failing tester or reviewer", () => {
  assert.equal(missionVerdict([coder, tester("fail"), reviewer], false, [], gea()), "failed");
});
test("a trusted FAILED record fails the task even with passing reports", () => {
  assert.equal(missionVerdict([coder, tester("pass"), reviewer], false, [], gea({ verdict: "FAILED" })), "failed");
});
test("an untrusted chain caps the task at unverified and never upgrades", () => {
  assert.equal(missionVerdict([coder, tester("pass"), reviewer], false, [], gea({ trusted: false })), "unverified");
  assert.equal(missionVerdict([coder, reviewer], false, [], gea({ trusted: false })), "unverified");
});
test("INCOMPLETE or a record without passing tests does not stand in for tests", () => {
  assert.equal(missionVerdict([coder, reviewer], false, [], gea({ verdict: "INCOMPLETE" })), "unverified");
  assert.equal(missionVerdict([coder, reviewer], false, [], gea({ testsPass: false })), "unverified");
});
