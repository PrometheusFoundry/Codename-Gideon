// Tests for scripts/impacted-tests.mjs. Run: node --test --experimental-strip-types tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const run = (...args: string[]) => { const r = spawnSync(process.execPath, ["scripts/impacted-tests.mjs", ...args], { encoding: "utf8" }); return { code: r.status, out: r.stdout.split("\n").filter(Boolean), err: r.stderr }; };

test("a source file maps to its test", () => { const r = run("src/outcomes.ts"); assert.equal(r.code, 0); assert.ok(r.out.includes("tests/outcomes.test.ts")); });
test("a source file also maps to tests of the modules that import it", () => { const r = run("src/cmdguard.ts"); assert.equal(r.code, 0); for (const t of ["tests/cmdguard.test.ts", "tests/mission-contract.test.ts"]) assert.ok(r.out.includes(t), t); });
test("imports are followed through other src modules", () => { const r = run("src/guard.ts"); assert.ok(r.out.includes("tests/guard.test.ts")); assert.ok(r.out.includes("tests/codesession.test.ts"), "codeparse imports guard; codesession imports codeparse"); });
test("a test maps to itself, output is sorted and unique", () => { const r = run("tests/outcomes.test.ts", "tests/budget.test.ts", "tests/outcomes.test.ts"); assert.deepEqual(r.out, ["tests/budget.test.ts", "tests/outcomes.test.ts"]); });
test("docs and images map to nothing", () => { for (const p of ["README.md", "docs/x/y.txt", "logo.png"]) { const r = run(p); assert.equal(r.code, 0); assert.deepEqual(r.out, []); } });
test("config and shared inputs mean ALL with exit 3", () => {
  for (const p of ["package.json", "tsconfig.json", "scripts/check.mjs", "tests/fixtures/a.json", "src-tauri/Cargo.toml", ".github/workflows/x.yml", "weird.xyz"]) {
    const r = run(p); assert.equal(r.code, 3, p); assert.deepEqual(r.out, ["ALL"]); assert.ok(r.err.length > 0);
  }
});
test("bad usage exits 2", () => { for (const a of [[], ["../x"], ["src/../x.ts"], ["-x"], ["--base"]]) assert.equal(run(...a).code, 2, a.join(" ")); });
