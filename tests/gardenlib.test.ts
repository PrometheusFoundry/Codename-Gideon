import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error plain ESM module without types
import { exportsOf, deadExports, duplicateBlocks, unusedDependencies, staleDocRefs, patternCounts, buildReport } from "../skills/engineering/verification/lib/gardenlib.mjs";

test("exportsOf finds declarations and export lists, not comments", () => {
  const t = `export function a(){}\nexport const b = 1;\nexport type C = 1;\nexport { d, e as f };\n// export const ghost = 1`;
  assert.deepEqual(exportsOf(t).sort(), ["C", "a", "b", "d", "f"]);
});
test("deadExports reports only names no other file mentions", () => {
  const files = { "src/a.ts": "export const used = 1; export const unused = 2;", "src/b.ts": 'import { used } from "./a"; used;' };
  assert.deepEqual(deadExports(files), [{ file: "src/a.ts", name: "unused" }]);
});
test("a test that imports an export keeps it alive", () => {
  assert.deepEqual(deadExports({ "src/a.ts": "export const x = 1;", "tests/a.test.ts": "import { x } from '../src/a'; x;" }), []);
});
test("duplicateBlocks finds the same lines in two files and ignores one file", () => {
  const block = Array.from({ length: 10 }, (_, i) => `const value${i} = compute(${i}) + offset;`).join("\n");
  assert.equal(duplicateBlocks({ "src/a.ts": block, "src/b.ts": block }).length, 1);
  assert.equal(duplicateBlocks({ "src/a.ts": block + "\n" + block }).length, 0);
});
test("unusedDependencies honours imports, scripts and binary tools", () => {
  const pkg = { scripts: { build: "tauri build" }, dependencies: { used: "1", gone: "1" }, devDependencies: { "@tauri-apps/cli": "2", "@types/node": "1" } };
  assert.deepEqual(unusedDependencies(pkg, { "src/a.ts": 'import x from "used";' }), ["gone"]);
});
test("staleDocRefs flags backticked paths that do not exist", () => {
  const r = staleDocRefs({ "d.md": "see `src/a.ts` and `src/gone.ts`, also `not/a/path.ts`" }, (p: string) => p === "src/a.ts");
  assert.deepEqual(r, [{ file: "d.md", ref: "src/gone.ts" }]);
});
test("patternCounts and buildReport propose a rule for a recurring pattern", () => {
  const files = { "src/a.ts": "x as any; y as any; z as any;" };
  assert.equal(patternCounts(files)["as any"][0][1], 3);
  const r = buildReport({ files, docs: {}, pkg: {}, exists: () => true });
  assert.ok(r.proposals.some((p: string) => p.startsWith("as any")));
});
