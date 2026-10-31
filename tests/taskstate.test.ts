import { test } from "node:test";
import assert from "node:assert/strict";
import { TASK_STATES, TERMINAL, TRANSITIONS, canTransition, fromWState, fromMissionStatus, fromPipelineStage, findCycle, phaseOf, WSTATES, MISSION_STATUSES, PIPELINE_STAGES } from "../src/taskstate.ts";

test("legal and illegal transitions", () => {
  assert.ok(canTransition("received", "analyzing"));
  assert.ok(canTransition("running", "verifying"));
  assert.ok(canTransition("paused", "running"));
  assert.ok(!canTransition("received", "completed"));
  assert.ok(!canTransition("completed", "running"));
  assert.ok(!canTransition("queued", "verifying"));
});

test("terminal states have no exits; all targets are known states", () => {
  for (const t of TERMINAL) { assert.equal(TRANSITIONS[t].length, 0); for (const s of TASK_STATES) assert.ok(!canTransition(t, s)); }
  for (const s of TASK_STATES) for (const t of TRANSITIONS[s]) assert.ok(TASK_STATES.includes(t));
});

test("every existing enum value maps to a canonical state", () => {
  for (const w of WSTATES) assert.ok(TASK_STATES.includes(fromWState(w)), w);
  for (const m of MISSION_STATUSES) assert.ok(TASK_STATES.includes(fromMissionStatus(m)), m);
  for (const p of PIPELINE_STAGES) assert.ok(TASK_STATES.includes(fromPipelineStage(p)), p);
});

test("findCycle", () => {
  assert.deepEqual(findCycle({ a: ["b"], b: ["a"] }), ["a", "b", "a"]);
  assert.deepEqual(findCycle({ a: ["b"], b: ["c"], c: ["a"] }), ["a", "b", "c", "a"]);
  assert.equal(findCycle({ a: ["b", "c"], b: ["c"], c: [] }), null);
  assert.equal(findCycle({ a: ["x"] }), null);
});

test("v2.0 lifecycle states and phases", () => {
  for (const [a, b] of [["backlog", "triaged"], ["triaged", "planning"], ["running", "review"], ["review", "verifying"], ["review", "running"], ["verifying", "completed"], ["running", "blocked"], ["blocked", "running"], ["backlog", "deferred"], ["deferred", "backlog"]] as const) assert.ok(canTransition(a, b), `${a}>${b}`);
  assert.ok(!canTransition("backlog", "completed")); assert.ok(!canTransition("deferred", "running")); assert.ok(!canTransition("review", "completed"));
  for (const s of TASK_STATES) assert.ok(phaseOf(s), s);
  assert.equal(phaseOf("queued"), "READY"); assert.equal(phaseOf("running"), "IN_PROGRESS"); assert.equal(phaseOf("blocked"), "BLOCKED"); assert.equal(phaseOf("review"), "REVIEW");
  assert.equal(phaseOf("verifying"), "VERIFICATION"); assert.equal(phaseOf("completed"), "COMPLETED"); assert.equal(phaseOf("failed"), "FAILED"); assert.equal(phaseOf("awaiting_approval"), "AWAITING_APPROVAL");
});
