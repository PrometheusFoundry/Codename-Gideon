// Tests for src/workflow.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateSpec, startRun, ready, begin, finish, approve, resume, type Spec } from "../src/workflow.ts";

const spec = (steps: Spec["steps"]): Spec => ({ name: "w", steps });
const state = (r: ReturnType<typeof startRun>, id: string) => r.steps[id].state;

test("validateSpec: duplicates, unknown needs, when without needs, bad retry, cycles, empty", () => {
  assert.deepEqual(validateSpec(spec([])), ["workflow has no steps"]);
  const e = validateSpec(spec([{ id: "a", do: "x", needs: ["ghost"] }, { id: "a", do: "y", retry: 9 }, { id: "b", do: "z", when: { step: "a", result: "ok" } }]));
  assert.ok(e.some((m) => /duplicate/.test(m)) && e.some((m) => /unknown step "ghost"/.test(m)) && e.some((m) => /retry/.test(m)) && e.some((m) => /when must name/.test(m)));
  assert.ok(validateSpec(spec([{ id: "a", do: "x", needs: ["b"] }, { id: "b", do: "y", needs: ["a"] }])).some((m) => /cycle/.test(m)));
  assert.throws(() => startRun(spec([])), /no steps/);
});

test("steps run in dependency order and the run ends done", () => {
  const sp = spec([{ id: "a", do: "x" }, { id: "b", do: "y", needs: ["a"] }]);
  let r = startRun(sp);
  assert.deepEqual(ready(sp, r), ["a"]);
  r = finish(sp, begin(sp, r, "a"), "a", true);
  assert.deepEqual(ready(sp, r), ["b"]);
  r = finish(sp, begin(sp, r, "b"), "b", true, "ok");
  assert.equal(r.status, "done");
  assert.throws(() => begin(sp, r, "a"), /not ready/);
});

test("retry: a failed step runs again until retries are spent, then the run fails and later steps are skipped", () => {
  const sp = spec([{ id: "a", do: "x", retry: 1 }, { id: "b", do: "y", needs: ["a"] }]);
  let r = startRun(sp);
  r = finish(sp, begin(sp, r, "a"), "a", false, "boom");
  assert.equal(state(r, "a"), "pending"); assert.equal(r.status, "running");
  r = finish(sp, begin(sp, r, "a"), "a", false, "boom");
  assert.equal(state(r, "a"), "failed"); assert.equal(state(r, "b"), "skipped"); assert.equal(r.status, "failed");
  assert.deepEqual(ready(sp, r), []);
});

test("approval gate: the step waits, only the user can approve, then it runs", () => {
  const sp = spec([{ id: "a", do: "x", approve: true }, { id: "b", do: "y", needs: ["a"] }]);
  let r = startRun(sp);
  assert.equal(state(r, "a"), "waiting-approval"); assert.equal(r.status, "waiting"); assert.deepEqual(ready(sp, r), []);
  assert.throws(() => approve(sp, r, "a", "agent"), /only the user/);
  r = approve(sp, r, "a", "user");
  assert.deepEqual(ready(sp, r), ["a"]);
  r = finish(sp, begin(sp, r, "a"), "a", true);
  assert.equal(state(r, "a"), "ok"); assert.deepEqual(ready(sp, r), ["b"]);
});

test("when and onFail: a condition on failure runs a cleanup step; continue lets later steps run", () => {
  const sp = spec([{ id: "a", do: "x", onFail: "continue" }, { id: "fix", do: "y", needs: ["a"], when: { step: "a", result: "failed" } }, { id: "ship", do: "z", needs: ["a"], when: { step: "a", result: "ok" } }]);
  let r = finish(sp, begin(sp, startRun(sp), "a"), "a", false);
  assert.equal(state(r, "ship"), "skipped"); assert.deepEqual(ready(sp, r), ["fix"]);
  r = finish(sp, begin(sp, r, "fix"), "fix", true);
  assert.equal(r.status, "done");
});

test("resume: an interrupted step goes back to pending and its attempt still counts; state survives JSON", () => {
  const sp = spec([{ id: "a", do: "x", retry: 1 }]);
  let r = begin(sp, startRun(sp), "a");
  r = resume(sp, JSON.parse(JSON.stringify(r)));
  assert.equal(state(r, "a"), "pending"); assert.equal(r.steps.a.attempts, 1);
  r = finish(sp, begin(sp, r, "a"), "a", false);
  assert.equal(state(r, "a"), "failed");
});

test("a stopping failure halts independent branches too", () => {
  const sp = spec([{ id: "a", do: "x" }, { id: "b", do: "y" }]);
  const r = finish(sp, begin(sp, startRun(sp), "a"), "a", false);
  assert.deepEqual(ready(sp, r), []);
  assert.equal(r.status, "failed");
});

test("approval cannot be forged through result text; a retry asks again; resume keeps the approval", () => {
  const sp = spec([{ id: "x", do: "a", approve: true, retry: 1 }]);
  let r = approve(sp, startRun(sp), "x", "user");
  r = finish(sp, begin(sp, r, "x"), "x", false, "approved: boom");
  assert.equal(r.steps.x.state, "waiting-approval");
  r = approve(sp, r, "x", "user");
  r = resume(sp, begin(sp, r, "x"));
  assert.deepEqual(ready(sp, r), ["x"]);
  const unsettled = { name: "w", status: "running" as const, steps: { x: { state: "pending" as const, attempts: 0 } } };
  assert.deepEqual(ready(sp, unsettled), []);
});

test("a failed run is failed, not waiting, and cannot be approved", () => {
  const sp = spec([{ id: "a", do: "x" }, { id: "b", do: "y", approve: true }]);
  const r = finish(sp, begin(sp, startRun(sp), "a"), "a", false);
  assert.equal(r.status, "failed");
  assert.throws(() => approve(sp, r, "b", "user"), /failed/);
});

test("a failed-handler needs onFail: continue; when.result is checked; a skipped need still skips its dependants", () => {
  assert.ok(validateSpec(spec([{ id: "a", do: "x" }, { id: "h", do: "y", needs: ["a"], when: { step: "a", result: "failed" } }])).some((m) => /onFail: continue/.test(m)));
  assert.ok(validateSpec(spec([{ id: "a", do: "x" }, { id: "h", do: "y", needs: ["a"], when: { step: "a", result: "skipped" as "ok" } }])).some((m) => /when.result/.test(m)));
  const sp = spec([{ id: "a", do: "x" }, { id: "b", do: "y", needs: ["a"], when: { step: "a", result: "failed" } }, { id: "c", do: "z", needs: ["a", "b"], when: { step: "a", result: "ok" } }]);
  assert.ok(validateSpec(sp).length > 0);
  const ok = spec([{ id: "a", do: "x", onFail: "continue" }, { id: "b", do: "y", needs: ["a"], when: { step: "a", result: "failed" } }, { id: "c", do: "z", needs: ["a", "b"], when: { step: "a", result: "ok" } }]);
  const r = finish(ok, begin(ok, startRun(ok), "a"), "a", true);
  assert.equal(state(r, "b"), "skipped"); assert.equal(state(r, "c"), "skipped");
});

test("malformed specs are errors, not exceptions", () => {
  for (const bad of [{ name: "w", steps: "abc" }, { name: "w", steps: [{ id: 1, do: "x" }] }, { name: "w", steps: [null] }, { name: "w", steps: [{ id: "a", do: "x", needs: "b" }] }] as unknown as Spec[])
    assert.equal(validateSpec(bad).length > 0, true);
});
