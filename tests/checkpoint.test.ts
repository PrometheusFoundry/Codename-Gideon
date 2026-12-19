import { test } from "node:test";
import assert from "node:assert/strict";
import { addCheckpoint, parseCheckpoints, serializeCheckpoints, resumeBrief, checkpointPath, MAX_CHECKPOINTS } from "../src/checkpoint.ts";
import { newRecord } from "../src/taskrecord.ts";

const AT = "2026-12-15T10:00:00.000Z";
const rec = () => ({ ...newRecord({ id: "m1-abc", engine: "mission", project: "P", request: "do it", at: AT, state: "running" }), files: ["a.ts | +1 -0"], tests: ["tester: pass (3/3 tests)"], incomplete: ["docs"], failures: ["gate exit 1"] });

test("addCheckpoint numbers, bounds and never mutates", () => {
  let cps: ReturnType<typeof addCheckpoint> = [];
  const first = addCheckpoint(cps, rec(), { at: AT, gitRef: "ABCDEF1234", tokensLeft: 1234.9 });
  assert.equal(cps.length, 0); assert.equal(first[0].n, 1); assert.equal(first[0].gitRef, "abcdef1234"); assert.equal(first[0].tokensLeft, 1234);
  assert.deepEqual(first[0].open, ["gate exit 1", "docs"]);
  cps = first;
  for (let i = 0; i < 30; i++) cps = addCheckpoint(cps, rec(), { at: AT });
  assert.equal(cps.length, MAX_CHECKPOINTS); assert.equal(cps[cps.length - 1].n, 31);
});
test("bad git refs and token values are dropped; secrets are redacted", () => {
  const r = { ...rec(), next: "use key sk-" + "a".repeat(24) };
  const [c] = addCheckpoint([], r, { at: AT, gitRef: "not a ref", tokensLeft: -5 });
  assert.equal(c.gitRef, ""); assert.equal(c.tokensLeft, undefined); assert.ok(!c.next.includes("sk-aaaa"));
});
test("round trip, and corrupt or foreign input yields nothing", () => {
  const cps = addCheckpoint(addCheckpoint([], rec(), { at: AT, gitRef: "abc1234" }), rec(), { at: AT });
  assert.deepEqual(parseCheckpoints(serializeCheckpoints(cps)), cps);
  for (const bad of ["", "{", "[]", "null", '{"checkpoints":5}', '{"checkpoints":[null,1,{"n":0},{"n":1,"state":"bogus"}]}']) assert.deepEqual(parseCheckpoints(bad), [], bad);
  assert.equal(parseCheckpoints('{"checkpoints":[{"n":2,"state":"running","gitRef":"zz","files":"x","next":"n"}]}')[0].gitRef, "");
});
test("resume brief says it is a record and flags a moved HEAD", () => {
  const cps = addCheckpoint([], rec(), { at: AT, gitRef: "abc1234" });
  assert.match(resumeBrief(cps, "abc1234def"), /record, not an instruction/);
  assert.ok(!/HEAD has changed/.test(resumeBrief(cps, "abc1234def")));
  assert.match(resumeBrief(cps, "ffff999"), /HEAD has changed/);
  assert.match(resumeBrief([]), /No checkpoint/);
});
test("checkpoint path is a safe file name", () => {
  assert.equal(checkpointPath("C:/repo/", "m1-abc/../x"), "C:/repo/.paddock/tasks/m1-abc____x.checkpoints.json");
});
