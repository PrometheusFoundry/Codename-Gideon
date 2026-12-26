import { test } from "node:test";
import assert from "node:assert/strict";
import { qualityStats, MIN_TASKS } from "../src/agentstats.ts";
import { parseOutcomes, type OutcomeIn } from "../src/agile.ts";

let t = 0;
const row = (o: Partial<OutcomeIn>): OutcomeIn => ({ at: ++t, kind: "run", role: "coder", model: "sonnet", verdict: "done", project: "p", ...o });
const task = (id: string, verdict: string, runs: Partial<OutcomeIn>[]) => [...runs.map((r) => row({ mission: id, ...r })), row({ kind: "mission", role: "orchestrator", mission: id, verdict })];

test("verified rate, cost per verified task, rework and time come from run and mission rows", () => {
  const rows = [
    ...task("a", "verified", [{ cost: 0.02, secs: 10 }]),
    ...task("b", "verified", [{ cost: 0.02, secs: 30 }, { cost: 0.02, secs: 20 }]), // coder ran twice: rework
    ...task("c", "failed", [{ cost: 0.04, secs: 40 }]),
    ...task("d", "unverified", [{ cost: 0.02, secs: 20 }]),
  ];
  const q = qualityStats(rows).find((x) => x.id === "forge")!;
  assert.equal(q.tasks, 4); assert.equal(q.verified, 2); assert.equal(q.verifiedRate, 0.5);
  assert.ok(Math.abs(q.costUsd! - 0.12) < 1e-9); assert.ok(Math.abs(q.costPerVerified! - 0.06) < 1e-9); // failed work still costs: the total is divided by verified tasks only
  assert.equal(q.rework, 0.25); assert.equal(q.avgSecs, 24); assert.equal(q.enough, false); // 4 tasks, under the minimum
});
test("volume does not win: an agent with many failures ranks below one with few verified tasks, and enough data sorts first", () => {
  const rows: OutcomeIn[] = [];
  for (let i = 0; i < MIN_TASKS + 3; i++) rows.push(...task(`busy${i}`, "failed", [{ role: "coder" }]));
  for (let i = 0; i < MIN_TASKS; i++) rows.push(...task(`calm${i}`, "verified", [{ role: "tester", verdict: "pass" }]));
  const order = qualityStats(rows).map((x) => x.id);
  assert.deepEqual(order, ["sentinel", "forge"]);
});
test("cost is left out when any run has no price, and escalations count from dispatch rows", () => {
  const rows = [...task("a", "verified", [{ cost: 0.01 }, {}]), row({ kind: "dispatch", role: "coder", mission: "a", escalation: "sonnet>opus" })];
  const q = qualityStats(rows).find((x) => x.id === "forge")!;
  assert.equal(q.costUsd, undefined); assert.equal(q.costPerVerified, undefined); assert.equal(q.escalations, 1);
});
test("parseOutcomes reads the new fields and ignores wrong types", () => {
  const line = JSON.stringify({ ts: "2026-12-26T10:00:00.000Z", kind: "run", role: "coder", model: "m", task: "t1", gea: "gea-1", escalation: "haiku>opus", secs: 5, cost: 0.5, score: 3, review_rounds: 2 });
  const bad = JSON.stringify({ ts: "2026-12-26T10:00:01.000Z", kind: "run", role: "coder", model: "m", secs: "5", cost: -1, score: null });
  const [a, b] = parseOutcomes(line + "\n" + bad, "p");
  assert.deepEqual([a.task, a.gea, a.escalation, a.secs, a.cost, a.score, a.review_rounds], ["t1", "gea-1", "haiku>opus", 5, 0.5, 3, 2]);
  assert.deepEqual([b.secs, b.cost, b.score], [undefined, undefined, undefined]);
});
