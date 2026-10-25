import { test } from "node:test";
import assert from "node:assert/strict";
import { TASK_STATES, TERMINAL, TRANSITIONS, canTransition, fromWState, fromMissionStatus, fromPipelineStage, findCycle, WSTATES, MISSION_STATUSES, PIPELINE_STAGES } from "../src/taskstate.ts";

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
