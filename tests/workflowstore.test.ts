// Tests for src/workflowstore.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSpec, checkSkills, parseRunFile, makeStore, newRunId, runPath, type WorkflowIo } from "../src/workflowstore.ts";
import { startRun, begin } from "../src/workflow.ts";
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
  const id = newRunId("check", new Date("2026-12-25T10:00:00Z"));
  assert.equal(id, "check-20261225100000");
  await store.save("/r", { id, spec, run: begin(spec, startRun(spec), "a") });
  assert.ok(files.has(runPath("/r", id)));
  assert.equal((await store.load("/r", id)).file?.run.steps.a.state, "running");
  assert.deepEqual(await store.resumeAll("/r"), [id]);
  assert.equal((await store.load("/r", id)).file?.run.steps.a.state, "pending");
  assert.deepEqual(await store.resumeAll("/r"), [id]); // still running (pending step), resumed again without harm
});

test("a corrupt or mismatched run file is reported, not dropped or trusted", async () => {
  const { files, io } = fakeIo(), store = makeStore(io), spec = parseSpec(SPEC).spec!;
  await store.save("/r", { id: "ok1", spec, run: startRun(spec) });
  files.set("/r/.paddock/workflows/runs/bad.json", "{half");
  const tampered = JSON.parse(files.get(runPath("/r", "ok1"))!); tampered.run.steps.a.state = "done"; files.set("/r/.paddock/workflows/runs/t.json", JSON.stringify(tampered));
  const l = await store.list("/r");
  assert.equal(l.runs.length, 1);
  assert.deepEqual(l.bad.map((b) => b.file).sort(), ["bad.json", "t.json"]);
  assert.match(parseRunFile(JSON.stringify({ id: "x", spec, run: { name: "check", status: "running", steps: {} } })).error!, /do not match/);
});
