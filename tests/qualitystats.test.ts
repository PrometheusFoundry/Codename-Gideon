import { test } from "node:test";
import assert from "node:assert/strict";
import { qualityStats, MIN_TASKS } from "../src/agentstats.ts";
import { parseOutcomes, type OutcomeIn } from "../src/agile.ts";

let t = 0;
const row = (o: Partial<OutcomeIn>): OutcomeIn => ({ at: ++t, kind: "run", role: "coder", model: "sonnet", verdict: "done", project: "p", ...o });
const task = (id: string, verdict: string, runs: Partial<OutcomeIn>[]) => [...runs.map((r) => row({ mission: id, task: id, ...r })), row({ kind: "mission", role: "orchestrator", mission: id, task: id, verdict })];

test("verified rate, cost per verified task, rework and time come from run and mission rows", () => {
  const rows = [
    ...task("a", "verified", [{ cost: 0.02, secs: 10 }]),
    ...task("b", "verified", [{ cost: 0.02, secs: 30, verdict: "stopped" }, { cost: 0.02, secs: 20 }]), // a stopped run, then a rerun: rework
    ...task("c", "failed", [{ cost: 0.04, secs: 40 }]),
    ...task("d", "unverified", [{ cost: 0.02, secs: 20 }]),
  ];
  const q = qualityStats(rows).find((x) => x.id === "forge")!;
  assert.equal(q.tasks, 4); assert.equal(q.judged, 4); assert.equal(q.verified, 2); assert.equal(q.verifiedRate, 0.5); assert.equal(q.failedRuns, 1);
  assert.ok(Math.abs(q.costUsd! - 0.12) < 1e-9); assert.ok(Math.abs(q.costPerVerified! - 0.06) < 1e-9); // failed work still costs: the total is divided by verified tasks only
  assert.equal(q.rework, 0.25); assert.equal(q.avgSecs, 24); assert.equal(q.enough, false); // 4 judged tasks, under the minimum
});
test("volume does not win: an agent with many failures ranks below one with few verified tasks, and enough data sorts first", () => {
  const rows: OutcomeIn[] = [];
  for (let i = 0; i < MIN_TASKS + 3; i++) rows.push(...task(`busy${i}`, "failed", [{ role: "coder" }]));
  for (let i = 0; i < MIN_TASKS; i++) rows.push(...task(`calm${i}`, "verified", [{ role: "tester", verdict: "pass" }]));
  const order = qualityStats(rows).map((x) => x.id);
  assert.deepEqual(order, ["sentinel", "forge"]);
});
test("unpriced runs are counted, not allowed to hide the priced ones; escalations and difficulty come from dispatch rows", () => {
  const rows = [...task("a", "verified", [{ cost: 0.01 }, {}]), row({ kind: "dispatch", role: "coder", mission: "a", escalation: "sonnet>opus", score: 6 }), row({ kind: "dispatch", role: "coder", mission: "b", score: 2 })];
  const q = qualityStats(rows).find((x) => x.id === "forge")!;
  assert.equal(q.costUsd, 0.01); assert.equal(q.unpriced, 1); assert.equal(q.costPerVerified, 0.01); assert.equal(q.escalations, 1); assert.equal(q.avgScore, 4);
  assert.equal(qualityStats(task("z", "verified", [{}])).find((x) => x.id === "forge")!.costUsd, undefined); // nothing priced at all: unknown, not zero
});
test("two consoles or projects that reuse a task id never merge, and a task still running is not counted as judged", () => {
  const inProject = (p: string, l: OutcomeIn[]) => l.map((r) => ({ ...r, project: p }));
  const rows = [...inProject("a", task("m1", "verified", [{}])), ...inProject("b", task("m1", "failed", [{}])), row({ mission: "open", task: "open" })];
  const q = qualityStats(rows).find((x) => x.id === "forge")!;
  assert.deepEqual([q.tasks, q.judged, q.verified], [3, 2, 1]);
});
test("parallel runs of one agent in one task are not rework", () => {
  const q = qualityStats(task("p", "verified", [{}, {}])).find((x) => x.id === "forge")!;
  assert.equal(q.rework, 0);
});
test("enough data means judged tasks, not tasks that merely started", () => {
  const rows = Array.from({ length: MIN_TASKS }, (_, i) => row({ mission: `r${i}`, task: `r${i}` }));
  assert.equal(qualityStats(rows)[0].enough, false);
});
test("parseOutcomes reads the new fields and ignores wrong types", () => {
  const line = JSON.stringify({ ts: "2026-12-26T10:00:00.000Z", kind: "run", role: "coder", model: "m", task: "t1", gea: "gea-1", escalation: "haiku>opus", secs: 5, cost: 0.5, score: 3, review_rounds: 2 });
  const bad = JSON.stringify({ ts: "2026-12-26T10:00:01.000Z", kind: "run", role: "coder", model: "m", secs: "5", cost: -1, score: null });
  const [a, b] = parseOutcomes(line + "\n" + bad, "p");
  assert.deepEqual([a.task, a.gea, a.escalation, a.secs, a.cost, a.score, a.review_rounds], ["t1", "gea-1", "haiku>opus", 5, 0.5, 3, 2]);
  assert.deepEqual([b.secs, b.cost, b.score], [undefined, undefined, undefined]);
});

import { qualityTrend, MIN_TREND } from "../src/agentstats.ts";
const DAY = 86_400_000, NOW = 100 * DAY;
const at = (daysAgo: number, o: Partial<OutcomeIn>): OutcomeIn => ({ ...row(o), at: NOW - daysAgo * DAY });
const period = (days: number, verdicts: string[], model: string): OutcomeIn[] => verdicts.flatMap((v, i) => [at(days + i * 0.01, { mission: `${days}-${i}`, task: `${days}-${i}`, model }), at(days + i * 0.01 - 0.001, { kind: "mission", role: "orchestrator", mission: `${days}-${i}`, task: `${days}-${i}`, verdict: v })]);

test("a trend needs enough judged tasks in both periods and reports the change in verified rate", () => {
  const rows = [...period(3, ["verified", "verified", "verified", "failed"], "sonnet"), ...period(20, ["verified", "failed", "failed", "failed"], "sonnet")];
  const t = qualityTrend(rows, NOW).forge;
  assert.deepEqual([t.now, t.before, t.delta, t.modelChange], [0.75, 0.25, 0.5, false]);
  assert.equal(qualityTrend(period(3, ["verified", "verified"], "sonnet"), NOW).forge.delta, undefined);
  assert.ok(MIN_TREND >= 3);
});
test("a model change between the periods is flagged so a move is not blamed on the agent", () => {
  const rows = [...period(3, ["verified", "verified", "verified"], "opus"), ...period(20, ["verified", "failed", "verified"], "sonnet")];
  assert.equal(qualityTrend(rows, NOW).forge.modelChange, true);
});

import { agentStats, timeline } from "../src/agentstats.ts";
test("run rows do not double the crew matrix counts or the timeline", () => {
  const rows = [row({ kind: "dispatch", role: "coder", task: "x" }), row({ kind: "run", role: "coder", task: "x" })];
  assert.equal(agentStats(rows)[0].runs, 1);
  assert.equal(timeline(rows).length, 1);
});
test("a task whose runs end just before the window edge stays whole: its verdict row sets the period", () => {
  const DAY = 86_400_000, now = 100 * DAY;
  const mk = (id: string, runAt: number, doneAt: number) => [row({ at: runAt, mission: id, task: id }), row({ at: doneAt, kind: "mission", role: "orchestrator", mission: id, task: id, verdict: "verified" })];
  const recent = [1, 2, 3].flatMap((i) => mk("r" + i, now - 15 * DAY + i, now - 13 * DAY)); // runs 15 days ago, verdict 13 days ago
  const prior = [1, 2, 3].flatMap((i) => mk("p" + i, now - 20 * DAY + i, now - 20 * DAY + 2 * i));
  const tr = qualityTrend([...recent, ...prior], now);
  assert.equal(Object.values(tr)[0].delta, 0); // both periods judged 3 tasks, all verified
});
