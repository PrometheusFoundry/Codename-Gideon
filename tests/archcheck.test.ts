import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error plain ESM module without types
import { checkArchitecture, findCycles, importsOf } from "../skills/engineering/verification/lib/archcheck.mjs";

const run = (files: Record<string, string>, tested: string[], rules: any = {}) => checkArchitecture({ files, tested, rules });

test("importsOf reads static, side-effect and dynamic imports and ignores comments", () => {
  const t = `import a from "./a";\nimport "./b";\nexport * from "./c";\nconst d = await import("./d");\n// import x from "./nope"\n/* import y from "./nope2" */`;
  assert.deepEqual(importsOf(t).sort(), ["./a", "./b", "./c", "./d"]);
});
test("a clean core passes", () => {
  const r = run({ "a.ts": 'import { b } from "./b";', "b.ts": "export const b = 1;" }, ["a.ts", "b.ts"]);
  assert.equal(r.status, "PASS");
});
test("an import cycle fails", () => {
  const r = run({ "a.ts": 'import "./b";', "b.ts": 'import "./a";' }, []);
  assert.equal(r.status, "FAIL"); assert.equal(r.findings[0].rule, "no-cycles");
  assert.equal(findCycles({ a: ["b"], b: ["a"] }).length, 1);
});
test("a known cycle is allowed", () => {
  assert.equal(run({ "a.ts": 'import "./b";', "b.ts": 'import "./a";' }, [], { knownCycles: ["a.ts>b.ts>a.ts"] }).status, "PASS");
});
test("a tested module may not touch the DOM or import Tauri", () => {
  const r = run({ "a.ts": 'import { invoke } from "@tauri-apps/api/core"; export const x = document.title;' }, ["a.ts"]);
  assert.deepEqual(r.findings.map((f: any) => f.rule).sort(), ["core-no-dom", "core-no-tauri"]);
});
test("a tested module may not import a UI module", () => {
  const r = run({ "core.ts": 'import "./view";', "view.ts": "export const t = document.title;" }, ["core.ts"]);
  assert.equal(r.findings[0].rule, "core-no-ui-import");
});
test("an untested module may use the DOM", () => assert.equal(run({ "view.ts": "document.title" }, []).status, "PASS"));
test("an exception skips the layer rules and a stale one warns", () => {
  const r = run({ "a.ts": "document.title" }, ["a.ts"], { exceptions: { "a.ts": "why", "gone.ts": "why" } });
  assert.equal(r.status, "PASS"); assert.equal(r.findings[0].rule, "stale-exception");
});
test("forbidden patterns fail with a line number, comments do not count", () => {
  const r = run({ "a.ts": "// @ts-ignore\nconst x = 1;\n// @ts-ignore" , "b.ts": "const a = 1;\n// @ts-ignore\nfoo(); // @ts-ignore" }, [], { forbidden: [{ id: "no-ts-ignore", pattern: "@ts-ignore", message: "m" }] });
  assert.equal(r.status, "PASS");
  const r2 = run({ "a.ts": "const x = eval('1');" }, [], { forbidden: [{ id: "no-eval", pattern: "(^|[^\\w.])eval\\s*\\(", message: "m" }] });
  assert.equal(r2.status, "FAIL"); assert.match(r2.findings[0].path, /a\.ts:1/);
});

test("a @ts-ignore comment is caught when the rule scans comments, with the right line after a block comment", () => {
  const rules = { forbidden: [{ id: "no-ts-ignore", pattern: "@ts-(ignore|nocheck)", scanComments: true, message: "m" }] };
  const r = run({ "a.ts": "/*\n * doc\n * more\n */\nconst x = 1;\n// @ts-ignore\nfoo();" }, [], rules);
  assert.equal(r.status, "FAIL"); assert.match(r.findings[0].path, /a\.ts:6$/);
});
test("line numbers stay right after a block comment for code-only rules", () => {
  const r = run({ "a.ts": "/*\n1\n2\n3\n*/\nconst x = eval('1');" }, [], { forbidden: [{ id: "no-eval", pattern: "(^|[^\\w.])eval\\s*\\(", message: "m" }] });
  assert.match(r.findings[0].path, /a\.ts:6$/);
});
test("type-only imports do not make a cycle", () => {
  assert.equal(run({ "a.ts": 'import type { B } from "./b";', "b.ts": 'import type { A } from "./a";' }, []).status, "PASS");
  assert.equal(run({ "a.ts": 'import { B } from "./b";', "b.ts": 'import { A } from "./a";' }, []).status, "FAIL");
});
