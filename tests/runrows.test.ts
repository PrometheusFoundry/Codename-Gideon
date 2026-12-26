import { test } from "node:test";
import assert from "node:assert/strict";
import { runRow, runCost, ownVerdict } from "../src/runrows.ts";
import { buildRow } from "../src/outcomes.ts";

const card = (o = {}) => ({ type: "tester", model: "haiku", status: "done", result: "pass\n160 tests", startedAt: 1000, endedAt: 43000, tokens: 900, ...o });

test("own verdict: tester and reviewer words are read, anything else is done", () => {
  assert.equal(ownVerdict("tester", "pass"), "pass");
  assert.equal(ownVerdict("tester", "fail\nassertion failed in a.test.ts"), "fail");
  assert.equal(ownVerdict("reviewer", "SPEC: fail"), "fail");
  assert.equal(ownVerdict("coder", "changed src/a.ts"), "done");
  assert.equal(ownVerdict("tester", undefined), "done");
});
test("cost is an estimate from the agent's own tokens; an unpriced model leaves it out; nothing is guessed", () => {
  const known = runCost({ "claude-sonnet-5-5": { input: 1000, output: 500, cache_read: 0, cache_write: 0 } });
  assert.ok(known === undefined || known > 0);
  assert.equal(runCost({ "mystery-model": { input: 10, output: 10 } }), undefined);
  assert.equal(runCost({}), undefined);
  assert.equal(runCost(undefined), undefined);
});
test("a run row has the agent, seconds, tokens and passes the log's own row check", () => {
  const r = runRow(card(), "m-1");
  assert.deepEqual([r.kind, r.mission, r.task, r.role, r.persona, r.verdict, r.secs, r.tokens], ["run", "m-1", "m-1", "tester", "SENTINEL", "pass", 42, 900]);
  assert.equal(buildRow(r).ok, true);
  const open = runRow(card({ endedAt: undefined, tokens: undefined }), "m-2");
  assert.ok(!("secs" in open) && !("tokens" in open));
  assert.equal(buildRow(open).ok, true);
});
