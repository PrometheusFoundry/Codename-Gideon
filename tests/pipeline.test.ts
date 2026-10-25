import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeDecision } from "../src/approval.ts";
import { buildRow } from "../src/outcomes.ts";

const pass = { security: "pass", ux: "pass", ui: "pass", code: "pass" };

test("approve with all reviews passing merges", () => {
  assert.deepEqual(mergeDecision({ approver: { verdict: "approve", issues: [] }, reviews: pass }), { action: "merge", reasons: [] });
  assert.equal(mergeDecision({ approver: { verdict: "approve", confidence: "high" }, reviews: pass, gateExit: 0 }).action, "merge");
  assert.equal(mergeDecision({ approver: { verdict: "approve", confidence: 0.9 }, reviews: pass }).action, "merge");
});

test("any review asking for changes goes to a human", () => {
  const d = mergeDecision({ approver: { verdict: "approve" }, reviews: { ...pass, ux: "changes" } });
  assert.equal(d.action, "human"); assert.deepEqual(d.reasons, ["review ux requested changes"]);
});

test("human verdict goes to a human with its issues", () => {
  const d = mergeDecision({ approver: { verdict: "human", issues: ["touches auth"] }, reviews: pass });
  assert.equal(d.action, "human"); assert.deepEqual(d.reasons, ["approver unsure", "touches auth"]);
});

test("low confidence goes to a human", () => {
  for (const c of ["low", "LOW", 0.5, "0.3", "banana", true, {}, NaN, -1]) assert.equal(mergeDecision({ approver: { verdict: "approve", confidence: c }, reviews: pass }).action, "human", String(c));
  for (const c of ["medium", "high", "0.7", 1, "", undefined, null]) assert.equal(mergeDecision({ approver: { verdict: "approve", confidence: c }, reviews: pass }).action, "merge", String(c));
});

test("unparseable or odd approver output goes to a human", () => {
  for (const a of [null, undefined, "approve", [], {}, { verdict: 1 }]) assert.equal(mergeDecision({ approver: a, reviews: pass }).action, "human");
  assert.ok(mergeDecision({ approver: null, reviews: pass }).reasons.includes("approver output unparseable"));
  assert.equal(mergeDecision({ approver: { verdict: "Approve" }, reviews: pass }).action, "human");
});

test("no reviews or failed gate goes to a human", () => {
  assert.equal(mergeDecision({ approver: { verdict: "approve" }, reviews: {} }).action, "human");
  assert.equal(mergeDecision({ approver: { verdict: "approve" }, reviews: pass, gateExit: 1 }).action, "human");
  assert.equal(mergeDecision({ approver: { verdict: "approve" }, reviews: pass, gateExit: null }).action, "human");
});

test("approval outcome row is accepted and redacted", () => {
  const r = buildRow({ kind: "approval", mission: "abc", role: "approver", model: "opus", verdict: "human", who: "gideon", reasons: ["approver unsure", "leaked sk-ant-abcdefghijkl1234"] });
  assert.ok(r.ok);
  if (r.ok) {
    const row = JSON.parse(r.line);
    assert.equal(row.kind, "approval"); assert.equal(row.who, "gideon"); assert.equal(row.mission, "abc");
    assert.deepEqual(row.reasons, ["approver unsure", "leaked [redacted]"]);
  }
});

test("approval row rejects bad who and reasons", () => {
  const base = { kind: "approval", role: "approver", model: "opus", verdict: "merged" };
  assert.equal(buildRow({ ...base, who: "robot" }).ok, false);
  assert.equal(buildRow({ ...base, reasons: [1] }).ok, false);
  assert.equal(buildRow({ ...base, who: "user", reasons: ["merged by user"] }).ok, true);
});

test("approval verdict is a fixed set", () => {
  const base = { kind: "approval", role: "approver", model: "opus", who: "gideon" };
  for (const v of ["approve", "human", "merged", "discarded"]) assert.equal(buildRow({ ...base, verdict: v }).ok, true, v);
  for (const v of ["approved", "merge", "", undefined]) assert.equal(buildRow({ ...base, verdict: v }).ok, false, String(v));
  assert.equal(buildRow({ kind: "review", role: "x", model: "y", verdict: "pass" }).ok, true);
});
