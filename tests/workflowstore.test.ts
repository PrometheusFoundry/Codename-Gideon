// Tests for src/workflowstore.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSpec, checkSkills, parseRunFile, makeStore, newRunId, runPath, type WorkflowIo } from "../src/workflowstore.ts";
import { startRun, begin, approve } from "../src/workflow.ts";
import { parseSkill, buildRegistry } from "../src/skillcontract.ts";

const fakeIo = () => { const files = new Map<string, string>(); const io: WorkflowIo = {
  read: async (p) => { if (!files.has(p)) throw new Error("os error 2"); return files.get(p)!; },
  write: async (p, t) => { files.set(p, t); },
  list: async (d) => [...files.keys()].filter((k) => k.startsWith(d + "/")).map((k) => k.slice(d.length + 1)) }; return { files, io }; };
const reg = () => buildRegistry([parseSkill({ name: "lint", description: "d", approval: "none", version: "1.0.0", status: "enabled" }, "lint"), parseSkill({ name: "wip", description: "d", approval: "none", version: "1.0.0" }, "wip")]);
const SPEC = JSON.stringify({ name: "check", steps: [{ id: "a", do: "lint" }, { id: "b", do: "lint", needs: ["a"], approve: true }] });

test("parseSpec: valid, bad JSON, bad name, invalid steps", () => {
  assert.equal(parseSpec(SPEC).spec?.name, "check");
  assert.deepEqual(parseSpec("{").errors, ["not valid JSON"]);
  assert.match(parseSpec('{"name":"Bad Name","steps":[]}').errors[0], /name must be/);
  assert.match(parseSpec('{"name":"x","steps":[]}').errors[0], /no steps/);
  assert.match(parseSpec("[]").errors[0], /object/);
});

test("checkSkills: each step needs an enabled skill in the registry", () => {
  const spec = parseSpec(SPEC).spec!;
  assert.deepEqual(checkSkills(spec, reg()), []);
  const bad = { ...spec, steps: [{ id: "a", do: "wip" }, { id: "b", do: "ghost" }, { id: "c", do: "constructor" }] };
  assert.deepEqual(checkSkills(bad, reg()).map((m) => m.replace(/^step "(\w)".*(not enabled|not a skill in the registry)$/, "$1 $2")), ["a not enabled", "b not a skill in the registry", "c not a skill in the registry"]);
});

test("run file: round trip, then resume of an interrupted run on restart", async () => {
  const { files, io } = fakeIo(), store = makeStore(io, () => new Date("2026-12-25T10:00:00Z")), spec = parseSpec(SPEC).spec!;
  const id = newRunId("check", new Date("2026-12-25T10:00:00Z"), "ab12");
  assert.equal(id, "check-20261225100000000-ab12");
  await store.save("/r", { id, spec, run: begin(spec, startRun(spec), "a") });
  assert.ok(files.has(runPath("/r", id)));
  assert.equal((await store.load("/r", id)).file?.run.steps.a.state, "running");
  assert.deepEqual(await store.resumeAll("/r"), { resumed: [id], failed: [] });
  assert.equal((await store.load("/r", id)).file?.run.steps.a.state, "pending");
  assert.deepEqual(await store.resumeAll("/r"), { resumed: [], failed: [] }); // nothing changed, nothing rewritten
});

test("a corrupt or mismatched run file is reported, not dropped or trusted", async () => {
  const { files, io } = fakeIo(), store = makeStore(io), spec = parseSpec(SPEC).spec!;
  await store.save("/r", { id: "ok1", spec, run: startRun(spec) });
  files.set("/r/.paddock/workflows/runs/bad.json", "{half");
  const tampered = JSON.parse(files.get(runPath("/r", "ok1"))!); tampered.run.steps.a.state = "done"; files.set("/r/.paddock/workflows/runs/t.json", JSON.stringify(tampered));
  const l = await store.list("/r");
  assert.equal(l.runs.length, 1);
  assert.deepEqual(l.bad.map((b) => b.file).sort(), ["bad.json", "t.json"]);
  assert.match(parseRunFile(JSON.stringify({ id: "x", saved: "t", spec, run: { name: "check", status: "running", steps: {} } })).error!, /do not match/);
});

test("names and ids are path-safe", async () => {
  assert.throws(() => runPath("/r", "../../evil"), /unsafe/);
  assert.throws(() => newRunId("A/b", new Date()), /unsafe/);
  const { io } = fakeIo(), spec = parseSpec(SPEC).spec!, store = makeStore(io);
  await assert.rejects(store.save("/r", { id: "../x", spec, run: startRun(spec) }), /unsafe/);
  const f = { id: "../../x", saved: "t", spec, run: startRun(spec) };
  assert.match(parseRunFile(JSON.stringify(f)).error!, /unsafe/);
  assert.match(parseRunFile(JSON.stringify({ ...f, id: "ok", run: { ...f.run, name: "other" } })).error!, /does not match/);
});

test("hand-edited run files cannot skip approval or run ahead", () => {
  const spec = parseSpec(SPEC).spec!, base = { id: "ok", saved: "t", spec, run: startRun(spec) };
  const edit = (fn: (r: typeof base.run) => void) => { const r = JSON.parse(JSON.stringify(base.run)); fn(r); return parseRunFile(JSON.stringify({ ...base, run: r })).error; };
  assert.equal(edit(() => {}), undefined);
  assert.match(edit((r) => { r.steps.a.approved = true; })!, /needs no approval/);
  assert.match(edit((r) => { r.steps.b.state = "ok"; })!, /ahead of its needs|ran without approval/);
  assert.match(edit((r) => { r.status = "done"; })!, /not consistent/);
  const waiting = approve(spec, { ...base.run, steps: { a: { state: "ok", attempts: 1 }, b: { state: "waiting-approval", attempts: 0 } }, status: "waiting" }, "b", "user");
  assert.equal(parseRunFile(JSON.stringify({ ...base, run: waiting })).error, undefined);
  assert.match(parseRunFile(JSON.stringify({ ...base, saved: undefined })).error!, /saved/);
});

test("list: two runs sort, a run file under the wrong name is reported, a failed write does not stop resumeAll", async () => {
  const { files, io } = fakeIo(), spec = parseSpec(SPEC).spec!;
  let n = 0; const store = makeStore(io, () => new Date(Date.UTC(2026, 11, 25, 10, 0, n++)));
  await store.save("/r", { id: "r1", spec, run: begin(spec, startRun(spec), "a") });
  await store.save("/r", { id: "r2", spec, run: begin(spec, startRun(spec), "a") });
  assert.deepEqual((await store.list("/r")).runs.map((x) => x.id), ["r2", "r1"]);
  files.set("/r/.paddock/workflows/runs/other.json", files.get("/r/.paddock/workflows/runs/r1.json")!);
  assert.deepEqual((await store.list("/r")).bad.map((b) => b.file), ["other.json"]);
  files.delete("/r/.paddock/workflows/runs/other.json");
  let calls = 0; const flaky = makeStore({ ...io, write: async (p, t) => { if (calls++ === 0) throw new Error("disk"); await io.write(p, t); } });
  const out = await flaky.resumeAll("/r");
  assert.equal(out.failed.length + out.resumed.length, 2); assert.equal(out.failed.length, 1);
});

test("describeRun counts finished steps", async () => {
  const { describeRun } = await import("../src/workflowstore.ts");
  const spec = parseSpec(SPEC).spec!, run = begin(spec, startRun(spec), "a");
  const v = describeRun({ id: "x", spec, run, saved: "t" });
  assert.deepEqual([v.name, v.status, v.done, v.steps.map((s) => s.state)], ["check", "running", 0, ["running", "pending"]]);
});
