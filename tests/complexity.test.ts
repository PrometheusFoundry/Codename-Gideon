import { test } from "node:test";
import assert from "node:assert/strict";
import { complexity, escalation } from "../src/complexity.ts";

test("an empty or one-line brief is simple", () => {
  assert.equal(complexity("").score, 0);
  assert.equal(complexity(undefined).level, "simple");
  assert.equal(complexity("rename a button label in src/nav.ts").level, "simple");
});
test("more files and a long brief raise the score; the score stops at 10", () => {
  const few = complexity("edit src/a.ts and src/b.ts"), many = complexity("edit src/a.ts src/b.ts src/c.ts src/d.ts src/e.ts src/f.ts src/g.ts");
  assert.ok(many.score > few.score);
  assert.ok(complexity("migrate schema, rewrite auth, delete data, install deploy. " + "src/x.ts ".repeat(3) + "src/a.ts src/b.ts src/c.ts src/d.ts src/e.ts src/f.ts src/g.ts .github/workflows/ci.yml " + "x".repeat(5000)).score <= 10);
});
test("a sensitive path comes from the merge gate list and says why", () => {
  const c = complexity("change src-tauri/capabilities/default.json");
  assert.ok(c.reasons.some((r) => r.startsWith("sensitive path")), JSON.stringify(c));
});
test("risky wording and tests add to the score with reasons", () => {
  const c = complexity("refactor the auth flow and run the regression gate");
  assert.ok(c.reasons.includes("risky wording") && c.reasons.includes("tests or gate involved"));
});
test("escalation names a step up only", () => {
  assert.equal(escalation("haiku", "opus"), "haiku>opus");
  assert.equal(escalation("sonnet", "claude-opus-5-6"), "sonnet>opus");
  for (const [a, b] of [["sonnet", "sonnet"], ["opus", "haiku"], ["sonnet", "nv:qwen"], [undefined, "opus"], ["sonnet", undefined]] as const) assert.equal(escalation(a, b), undefined);
});
