// Tests for src/gicmodels.ts (GIC phase 3). Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { modelCells, recommendModels } from "../src/gicmodels.ts";
import type { TaskExecution } from "../src/taskexec.ts";

let n = 0;
const t = (models: string[], verified: boolean, o: Partial<TaskExecution> = {}): TaskExecution => ({ id: "p|" + n, project: "p", task: "t" + n++, at: n, judged: true, verdict: verified ? "verified" : "failed", verified,
  unpricedRuns: 0, runs: 1, failedRuns: 0, escalations: 0, approvals: 0, agents: ["FORGE"], models, gea: false, warnings: [], category: { kind: "feature", size: "small", risk: "low", source: "summary" }, ...o });
const many = (models: string[], ok: number, bad: number, o: Partial<TaskExecution> = {}) => [...Array(ok)].map(() => t(models, true, o)).concat([...Array(bad)].map(() => t(models, false, o)));

test("cells: verified rate, cost per verified and shared-task count per model and type", () => {
  const c = modelCells([...many(["claude-sonnet-5-5"], 4, 1, { costUsd: 2, secs: 10 }), ...many(["claude-sonnet-5-5", "claude-haiku-5-5"], 1, 0, { costUsd: 2 })]);
  const s = c.find((x) => x.model === "claude-sonnet-5-5" && x.kind === "feature")!;
  assert.equal(s.judged, 6); assert.equal(s.verified, 5); assert.equal(s.costPerVerified, 2); assert.equal(s.shared, 1); assert.equal(s.enough, true);
  assert.equal(c.find((x) => x.model === "claude-haiku-5-5" && x.kind === "all")!.enough, false);
});

test("advice ranks by verified rate then cheaper cost, and says not enough data when thin", () => {
  const cells = modelCells([...many(["claude-sonnet-5-5"], 5, 0, { costUsd: 3 }), ...many(["claude-haiku-5-5"], 5, 0, { costUsd: 1 }), ...many(["claude-opus-5-5"], 5, 5, { costUsd: 9 })]);
  assert.deepEqual(recommendModels(cells, "feature").ranked.map((r) => r.model), ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"]);
  assert.match(recommendModels(cells, "docs").note, /Not enough data/);
});

test("an escalation model is shown but never recommended", () => {
  const cells = modelCells([...many(["claude-opus-5-6"], 10, 0), ...many(["claude-sonnet-5-5"], 5, 0)]);
  assert.equal(cells.find((c) => c.model === "claude-opus-5-6")!.escalation, true);
  assert.deepEqual(recommendModels(cells, "feature").ranked.map((r) => r.model), ["claude-sonnet-5-5"]);
});
