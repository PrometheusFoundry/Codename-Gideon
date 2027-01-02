// Tests for GIDEON's orb states (src/sprites.ts gideonOrb). Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { gideonOrb, orbState } from "../src/sprites.ts";

const c = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { state: v }]));

test("orb: hive states keep their old meaning", () => {
  assert.equal(gideonOrb({}), "idle");
  assert.equal(gideonOrb(c({ gideon: "queued" })), "thinking");
  assert.equal(gideonOrb(c({ gideon: "running" })), "working");
  assert.equal(gideonOrb(c({ gideon: "waiting" })), "needs");
  assert.equal(gideonOrb(c({ gideon: "failed" })), "error");
  assert.equal(gideonOrb(c({ gideon: "done" })), "done");
  assert.equal(orbState("running"), "working");
});
test("orb: delegating only when a specialist really runs", () => {
  assert.equal(gideonOrb(c({ gideon: "running", forge: "running" })), "delegating");
  assert.equal(gideonOrb(c({ gideon: "running", forge: "done", scribe: "running", dispatch: "queued" })), "working"); // scribe is a step, not a delegate
  assert.equal(gideonOrb(c({ gideon: "running", standby: "running" })), "working");
});
test("orb: verifying when a verifier runs or is queued", () => {
  assert.equal(gideonOrb(c({ gideon: "running", sentinel: "running" })), "verifying");
  assert.equal(gideonOrb(c({ gideon: "running", forge: "running", critic: "queued" })), "verifying");
  assert.equal(gideonOrb(c({ gideon: "running", aegis: "done" })), "working");
});
test("orb: needs you and errors beat everything, voice beats work", () => {
  assert.equal(gideonOrb(c({ gideon: "waiting", sentinel: "running" }), "listening"), "needs");
  assert.equal(gideonOrb(c({ gideon: "failed" }), "speaking"), "error");
  assert.equal(gideonOrb(c({ gideon: "running", forge: "running" }), "listening"), "listening");
  assert.equal(gideonOrb(c({ gideon: "running" }), "speaking"), "speaking");
  assert.equal(gideonOrb({}, "listening"), "listening");
});
test("orb: voice thinking only shows when nothing else is happening; voice off or idle changes nothing", () => {
  assert.equal(gideonOrb({}, "transcribing"), "thinking");
  assert.equal(gideonOrb({}, "thinking"), "thinking");
  assert.equal(gideonOrb(c({ gideon: "running" }), "thinking"), "working");
  assert.equal(gideonOrb(c({ gideon: "done" }), "off"), "done");
  assert.equal(gideonOrb({}, "idle"), "idle");
  assert.equal(gideonOrb({}, "error"), "idle"); // a mic failure is not a mission error
});
