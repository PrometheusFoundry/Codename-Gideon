// Tests for scripts/gealib.mjs (GEA verification library). Run: node --test --experimental-strip-types tests/
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore plain .mjs without types
import * as L from "../scripts/gealib.mjs";

const c = (id: string, status: string, extra: object = {}) => ({ id, required: true, status, ...extra });
const std = L.resolveProfile("standard");
const allPass = () => std.required.map((id: string) => c(id, "PASS"));

test("rollUp: all required pass is VERIFIED", () => {
  assert.equal(L.rollUp(std, allPass()).verdict, "VERIFIED");
});
test("rollUp: a failed check fails the run", () => {
  const cs = allPass().map((x: any) => x.id === "regression" ? c("regression", "FAIL") : x);
  const r = L.rollUp(std, cs);
  assert.equal(r.verdict, "FAILED");
  assert.match(r.reasons[0], /regression: failed/);
});
test("rollUp: NOT_RUN or BLOCKED is INCOMPLETE, never VERIFIED", () => {
  for (const s of ["NOT_RUN", "BLOCKED"]) {
    const cs = allPass().map((x: any) => x.id === "rust-test" ? c("rust-test", s, { reason: "cargo not found" }) : x);
    const r = L.rollUp(std, cs);
    assert.equal(r.verdict, "INCOMPLETE");
    assert.match(r.reasons.join(), /rust-test/);
  }
});
test("rollUp: a required check that is absent is INCOMPLETE", () => {
  assert.equal(L.rollUp(std, allPass().slice(1)).verdict, "INCOMPLETE");
});
test("rollUp: nothing passed is INCOMPLETE even when nothing failed", () => {
  const q = L.resolveProfile("quick");
  assert.equal(L.rollUp(q, [c("typecheck", "NOT_APPLICABLE"), c("lint", "NOT_APPLICABLE"), c("arch", "NOT_APPLICABLE"), c("test", "NOT_APPLICABLE")]).verdict, "INCOMPLETE");
  assert.equal(L.rollUp(q, [c("typecheck", "PASS"), c("lint", "PASS"), c("arch", "PASS"), c("test", "NOT_APPLICABLE")]).verdict, "VERIFIED");
});
test("rollUp: optional NOT_RUN does not block, optional FAIL does", () => {
  const deep = L.resolveProfile("deep");
  const base = deep.required.map((id: string) => c(id, "PASS"));
  assert.equal(L.rollUp(deep, [...base, c("runtime", "NOT_RUN")]).verdict, "VERIFIED");
  assert.equal(L.rollUp(deep, [...base, c("performance", "FAIL")]).verdict, "FAILED");
});
test("rollUp: release stops at AWAITING_APPROVAL", () => {
  const rel = L.resolveProfile("release");
  assert.equal(L.rollUp(rel, rel.required.map((id: string) => c(id, "PASS"))).verdict, "AWAITING_APPROVAL");
});
test("resolveProfile rejects an unknown profile", () => {
  assert.throws(() => L.resolveProfile("fast"), /unknown profile/);
});
test("every profile check exists in the catalogue", () => {
  for (const p of Object.values(L.PROFILES) as any[]) for (const id of [...p.required, ...p.optional]) assert.ok(L.CHECKS[id], id);
});
test("implemented checks are declared as such", () => {
  assert.equal(L.CHECKS.runtime.impl, true);
  assert.equal(L.CHECKS.lint.impl, true);
});

test("parseNodeTest reads the summary and refuses a missing one", () => {
  const out = "ℹ tests 471\nℹ suites 0\nℹ pass 470\nℹ fail 1\nℹ cancelled 0\nℹ skipped 2\n";
  assert.deepEqual(L.parseNodeTest(out), { tests: 471, pass: 470, fail: 1, skipped: 2 });
  assert.equal(L.parseNodeTest("nothing here"), null);
});
test("parseNodeTestFailures lists failing files once", () => {
  const out = "✖ tests\\router.test.ts (1ms)\n✖ tests/router.test.ts (2ms)\n✖ tests\\recovery.test.ts (1ms)\n";
  assert.deepEqual(L.parseNodeTestFailures(out), ["tests/router.test.ts", "tests/recovery.test.ts"]);
  assert.deepEqual(L.parseFailedTests("✖ rollUp: a (1.1ms)\n✖ rollUp: a (2ms)\n✖ failing tests:\n✖ tests\\x.test.ts (3ms)"), ["rollUp: a"]);
});
test("parseTsc gives file, line, code", () => {
  const e = L.parseTsc("src\\a.ts(3,5): error TS2322: Type 'x' is not assignable.\nsrc/b.ts(1,1): error TS1005: ';' expected.");
  assert.deepEqual(e[0], { file: "src/a.ts", line: 3, col: 5, code: "TS2322", message: "Type 'x' is not assignable." });
  assert.equal(e.length, 2);
});
test("parseCheckFindings and parseCargoTest", () => {
  assert.deepEqual(L.parseCheckFindings("FAIL secret: key found (a.txt)\nWARN repo: big (b)\ncheck: 1 fail, 1 warn")[0], { level: "FAIL", area: "secret", message: "key found", path: "a.txt" });
  assert.deepEqual(L.parseCargoTest("test result: ok. 5 passed; 0 failed; 1 ignored; 0 measured\ntest result: ok. 3 passed; 0 failed; 0 ignored"), { passed: 8, failed: 0, ignored: 1 });
  assert.equal(L.parseCargoTest("error: could not compile"), null);
});
test("looksOffline spots a network failure", () => {
  assert.ok(L.looksOffline("npm error code ENOTFOUND registry.npmjs.org"));
  assert.ok(!L.looksOffline("found 2 high vulnerabilities"));
});
test("tail keeps the last lines and masks keys", () => {
  const key = "nvapi-" + "a".repeat(30);
  const t = L.tail(`${key}\n` + Array.from({ length: 50 }, (_, i) => `line${i}`).join("\n"), 5);
  assert.equal(t.split("\n").length, 5);
  assert.ok(!t.includes("nvapi-"));
  assert.ok(!L.tail(`x ${key} y`).includes(key));
});

function record(checks: any[], profile = "standard", prev?: string) {
  const p = L.resolveProfile(profile);
  const { verdict, reasons } = L.rollUp(p, checks);
  return L.seal({ schema: L.SCHEMA, id: `r-${Math.random()}`, profile, checks, counts: L.counts(checks), verdict, reasons }, prev);
}
test("a sealed record verifies; an edited one does not", () => {
  const r = record(allPass());
  assert.deepEqual(L.verifyRecord(r), []);
  const bad = structuredClone(r); bad.checks[0].status = "FAIL";
  assert.ok(L.verifyRecord(bad).some((e: string) => /hash mismatch/.test(e)));
});
test("a rewritten verdict with a recomputed hash is still caught", () => {
  const cs = allPass().map((x: any) => x.id === "typecheck" ? c("typecheck", "FAIL") : x);
  const r = record(cs);
  const forged = structuredClone(r); forged.verdict = "VERIFIED"; forged.hash = L.hashRecord(forged);
  const errs = L.verifyRecord(forged);
  assert.ok(errs.some((e: string) => /does not follow from the checks/.test(e)), errs.join());
});
test("the hash chain detects a removed or swapped record", () => {
  const a = record(allPass()), b = record(allPass(), "standard", a.hash), d = record(allPass(), "standard", b.hash);
  assert.deepEqual(L.verifyChain([a, b, d]), []);
  assert.ok(L.verifyChain([a, d]).some((e: string) => /chain broken/.test(e)));
  assert.ok(L.verifyChain([b, a, d]).length > 0);
});
test("hashRecord ignores key order", () => {
  assert.equal(L.hashRecord({ a: 1, b: { c: 2, d: 3 } }), L.hashRecord({ b: { d: 3, c: 2 }, a: 1 }));
});
test("a record survives a write to disk and back (undefined fields are dropped by JSON)", () => {
  const r = record([c("typecheck", "PASS", { files: undefined }), c("regression", "PASS"), c("build", "PASS"), c("rust-test", "PASS"), c("security", "PASS")]);
  const back = JSON.parse(JSON.stringify(r));
  assert.deepEqual(L.verifyRecord(back), []);
  assert.equal(L.hashRecord(back), r.hash);
});
test("a record is verified against the profile definition it was run with", () => {
  const old = { required: ["typecheck"], optional: [], needsApproval: false };
  const checks = [c("typecheck", "PASS")];
  const r = L.seal({ schema: L.SCHEMA, id: "old", profile: "standard", profileDef: old, checks, counts: L.counts(checks), verdict: "VERIFIED", reasons: [] }, null);
  assert.deepEqual(L.verifyRecord(r), []);
});
