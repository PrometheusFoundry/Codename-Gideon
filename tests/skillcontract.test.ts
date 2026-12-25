// Tests for src/skillcontract.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSkill, buildRegistry, runOrder, checkInputs, badges } from "../src/skillcontract.ts";

const P = (name: string, meta: Record<string, string> = {}) => parseSkill({ name, description: "does a thing", ...meta }, name);
const errs = (r: ReturnType<typeof buildRegistry>) => r.problems.filter((p) => p.level === "error").map((p) => p.msg);

test("legacy skill (no contract fields) is valid, enabled and only warned about", () => {
  const { skill, problems } = P("old-skill");
  assert.equal(skill.legacy, true); assert.equal(skill.status, "enabled");
  assert.deepEqual(problems.map((p) => p.level), ["warn"]);
});

test("contract skill starts as draft and parses inputs, outputs, permissions", () => {
  const { skill, problems } = P("fmt", { version: "1.2.0", inputs: "file:path, strict:boolean", outputs: "report:json", permissions: "read, write" });
  assert.equal(skill.status, "draft"); assert.equal(skill.legacy, false);
  assert.deepEqual(skill.inputs, [{ name: "file", type: "path" }, { name: "strict", type: "boolean" }]);
  assert.deepEqual(problems, []);
});

test("bad name, version, type, permission and status are errors", () => {
  const { problems } = P("Bad_Name", { version: "1.2", inputs: "x:blob", permissions: "root", status: "live" });
  assert.equal(problems.filter((p) => p.level === "error").length, 5);
});

test("a sensitive permission needs approval: required", () => {
  assert.ok(P("a", { approval: "none", version: "1.0.0", permissions: "shell" }).problems.some((p) => /approval/.test(p.msg)));
  assert.deepEqual(P("a", { approval: "none", version: "1.0.0", permissions: "shell", approval: "required" }).problems, []);
  assert.deepEqual(P("a", { approval: "none", version: "1.0.0", permissions: "read, write" }).problems, []);
});

test("registry reports duplicates, unknown deps, a draft dependency of an enabled skill, and cycles", () => {
  const r = buildRegistry([P("a", { approval: "none", version: "1.0.0", status: "enabled", depends: "b, ghost" }), P("b", { approval: "none", version: "1.0.0" }), P("b", { approval: "none", version: "1.0.0" })]);
  const e = errs(r);
  assert.ok(e.some((m) => /duplicate/.test(m)));
  assert.ok(e.some((m) => /"ghost"/.test(m)));
  assert.ok(e.some((m) => /which is draft/.test(m)));
  const c = buildRegistry([P("x", { approval: "none", version: "1.0.0", depends: "y" }), P("y", { approval: "none", version: "1.0.0", depends: "x" })]);
  assert.ok(errs(c).some((m) => /cycle: x -> y -> x|cycle: y -> x -> y/.test(m)));
});

test("runOrder puts dependencies first and refuses a draft or unknown skill", () => {
  const en = { approval: "none", version: "1.0.0", status: "enabled" };
  const r = buildRegistry([P("top", { ...en, depends: "mid" }), P("mid", { ...en, depends: "base" }), P("base", en), P("wip", { approval: "none", version: "1.0.0" })]);
  assert.deepEqual(runOrder(r, "top").map((s) => s.name), ["base", "mid", "top"]);
  assert.throws(() => runOrder(r, "wip"), /draft/);
  assert.throws(() => runOrder(r, "nope"), /unknown/);
});

test("checkInputs: missing, wrong type and extra arguments", () => {
  const s = P("fmt", { approval: "none", version: "1.0.0", inputs: "file:path, n:number" }).skill;
  assert.deepEqual(checkInputs(s, { file: "a.ts", n: 3 }), []);
  assert.deepEqual(checkInputs(s, { file: "a.ts", n: "3", extra: 1 }), ['input "n" must be number', 'unexpected input "extra"']);
  assert.deepEqual(checkInputs(s, { n: 1 }), ['missing input "file"']);
});

test("runOrder refuses a cycle and a skill with a contract error", () => {
  const en = { approval: "none", version: "1.0.0", status: "enabled" };
  const c = buildRegistry([P("u", { ...en, depends: "v" }), P("v", { ...en, depends: "u" })]);
  assert.throws(() => runOrder(c, "u"), /cycle/);
  const r = buildRegistry([P("s", { ...en, permissions: "shell" })]);
  assert.throws(() => runOrder(r, "s"), /contract error/);
});

test("a skill with only version and status stays legacy; inherited keys do not satisfy inputs", () => {
  const { skill } = P("old", { version: "1.0.0", status: "enabled" });
  assert.equal(skill.legacy, true);
  assert.equal(P("v", { version: "1.0" }).skill.status, "enabled");
  const s = P("k", { inputs: "constructor:json" }).skill;
  assert.deepEqual(checkInputs(s, {}), ['missing input "constructor"']);
  assert.ok(P("d", { inputs: "a:string, a:path" }).problems.some((p) => /duplicate/.test(p.msg)));
});

const E = (name: string, scope: string, meta: Record<string, string> = {}) => ({ ...P(name, meta), scope });

test("badges: legacy stays plain; contract skills show draft and their own errors", () => {
  const b = badges([E("old", "user", { status: "weird" }), E("new", "user", { approval: "none", version: "1.0.0" }), E("sh", "user", { approval: "none", permissions: "shell" })]);
  assert.deepEqual(b[0], { status: "enabled", errors: [] });
  assert.deepEqual(b[1], { status: "draft", errors: [] });
  assert.equal(b[2].errors.length, 1);
});

test("badges: depends resolves across scopes; shadowing is fine; a same-scope duplicate errors on the second only", () => {
  const c = { approval: "none", version: "1.0.0" };
  const b = badges([E("p", "project", { ...c, depends: "u" }), E("u", "user", c), E("p", "user", c), E("u", "user", c)]);
  assert.deepEqual(b[0].errors, []);
  assert.deepEqual(b[1].errors, []);
  assert.deepEqual(b[2].errors, []);
  assert.equal(b[3].errors.length, 1);
  assert.match(b[3].errors[0], /duplicate/);
  assert.equal(badges([E("x", "project", { ...c, depends: "ghost" })])[0].errors.length, 1);
  assert.ok(badges([E("a", "project", { ...c, depends: "b" }), E("b", "project", { ...c, depends: "a" })])[0].errors.some((m) => /cycle/.test(m)));
});
