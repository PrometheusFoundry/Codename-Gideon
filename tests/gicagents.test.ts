// Tests for src/gicagents.ts (GIC phase 2). Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { agentCells, recommendAgents } from "../src/gicagents.ts";
import type { TaskExecution } from "../src/taskexec.ts";

let n = 0;
const t = (agents: string[], verified: boolean | undefined, o: Partial<TaskExecution> = {}): TaskExecution => ({ id: "p|" + n, project: "p", task: "t" + n++, at: n, judged: verified !== undefined, verdict: verified === undefined ? undefined : verified ? "verified" : "failed", verified,
  unpricedRuns: 0, runs: agents.length, failedRuns: 0, escalations: 0, approvals: 0, agents, models: [], gea: false, warnings: [], category: { kind: "bugfix", size: "small", risk: "low", source: "summary" }, ...o });
const many = (agents: string[], ok: number, bad: number) => [...Array(ok)].map(() => t(agents, true)).concat([...Array(bad)].map(() => t(agents, false)));

test("cells: verified rate per agent and type; the verdict is shared by every agent on the task", () => {
  const c = agentCells([...many(["FORGE", "SENTINEL"], 4, 1), t(["FORGE"], undefined)]);
  const f = c.find((x) => x.agent === "FORGE" && x.kind === "bugfix")!, s = c.find((x) => x.agent === "SENTINEL" && x.kind === "all")!;
  assert.equal(f.judged, 5); assert.equal(f.verifiedRate, 0.8); assert.equal(f.tasks, 6); assert.equal(f.enough, true);
  assert.equal(s.verifiedRate, 0.8);
});

test("too few judged tasks is not enough data, never a ranking", () => {
  const cells = agentCells(many(["FORGE"], 2, 0));
  assert.equal(cells[0].enough, false);
  assert.equal(recommendAgents(cells, "bugfix").ranked.length, 0);
  assert.match(recommendAgents(cells, "bugfix").note, /Not enough data/);
});

test("ranking is by verified rate, not volume or speed", () => {
  const cells = agentCells([...many(["A"], 9, 1).map((x) => ({ ...x, secs: 500 })), ...many(["B"], 5, 0).map((x) => ({ ...x, secs: 1 }))]);
  assert.deepEqual(recommendAgents(cells, "bugfix").ranked.map((r) => r.agent), ["B", "A"]);
});

test("tasks without a category count only under all; cost per verified needs every verified task priced", () => {
  const cells = agentCells(many(["A"], 5, 0).map((x) => ({ ...x, category: undefined, costUsd: 1 })));
  assert.deepEqual(cells.map((c) => c.kind), ["all"]); assert.equal(cells[0].costPerVerified, 1);
  const half = agentCells(many(["A"], 5, 0).map((x, i) => ({ ...x, costUsd: i ? 1 : undefined })));
  assert.equal(half.find((c) => c.kind === "all")!.costPerVerified, undefined);
});
