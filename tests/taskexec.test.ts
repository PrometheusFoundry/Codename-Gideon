// Tests for src/taskexec.ts (GIC phase 1). Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTaskExecutions } from "../src/taskexec.ts";

const r = (kind: string, at: number, o: object = {}) => ({ at, kind, role: "coder", model: "sonnet", verdict: "", project: "p", task: "t1", ...o });

test("joins runs and the mission verdict into one record", () => {
  const [t] = buildTaskExecutions([
    r("dispatch", 1, { escalation: "step-up" }), r("run", 2, { tokens: 100, cost: 0.5, verdict: "done" }), r("run", 3, { tokens: 50, verdict: "failed", retries: 2 }),
    r("mission", 9, { role: "orchestrator", verdict: "verified", secs: 60, tokens: 400, gea: "g1", note: "Fix the login bug in auth.ts" }),
  ]);
  assert.equal(t.judged, true); assert.equal(t.verified, true); assert.equal(t.secs, 60); assert.equal(t.tokens, 400);
  assert.equal(t.runs, 2); assert.equal(t.failedRuns, 1); assert.equal(t.retries, 2); assert.equal(t.escalations, 1);
  assert.equal(t.costUsd, 0.5); assert.equal(t.unpricedRuns, 1); assert.equal(t.gea, true); assert.equal(t.at, 9);
  assert.equal(t.category?.kind, "bugfix");
});

test("unknown stays unknown: no mission row means not judged, no price means no cost", () => {
  const [t] = buildTaskExecutions([r("run", 1, { verdict: "done" })]);
  assert.equal(t.judged, false); assert.equal(t.verified, undefined); assert.equal(t.costUsd, undefined);
  assert.equal(t.secs, undefined); assert.equal(t.retries, undefined); assert.equal(t.category, undefined);
});

test("tasks never merge across projects; rows without an id are skipped; newest first", () => {
  const l = buildTaskExecutions([r("run", 1), r("run", 5, { project: "q" }), r("run", 3, { task: undefined, mission: undefined }), r("log", 4)]);
  assert.deepEqual(l.map((x) => x.project), ["q", "p"]);
});

test("a failed verdict is judged but not verified; approvals count as human touches", () => {
  const [t] = buildTaskExecutions([r("mission", 2, { verdict: "failed" }), r("approval", 1, { task: undefined, mission: "t1", role: "user" })]);
  assert.equal(t.judged, true); assert.equal(t.verified, false);
  const [u] = buildTaskExecutions([r("run", 1, { task: undefined, mission: "m" }), r("approval", 2, { task: undefined, mission: "m" })]);
  assert.equal(u.approvals, 1);
});
