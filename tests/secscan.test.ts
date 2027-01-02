import { test } from "node:test";
import assert from "node:assert/strict";
import { scanLine, addedLines } from "../scripts/secscan.mjs";

const kinds = (file: string, line: string) => scanLine(file, line).map((f: { kind: string }) => f.kind);

test("flags a key-shaped value by kind, never echoing it", () => {
  const fake = "ghp_" + "a".repeat(36);
  const r = scanLine("src/x.ts", `const t = "${fake}";`);
  assert.deepEqual(r.map((f: { kind: string }) => f.kind), ["secret:github-token"]);
  assert.ok(!JSON.stringify(r).includes(fake));
});
test("flags a url with a password", () => {
  assert.ok(kinds("a.ts", "http://bob:" + "hunter22" + "@host/x").includes("secret:url-with-password"));
});
test("flags a real-looking Windows user path, allows generic ones", () => {
  assert.ok(kinds("a.md", "see C:\\Users\\" + "jsmi" + "th\\proj").includes("personal:windows-user-path"));
  assert.deepEqual(kinds("a.md", "see C:\\Users\\user\\proj and C:/Users/<name>/x"), []);
});
test("flags personal email, allows noreply", () => {
  assert.ok(kinds("a.md", "mail jane.doe@" + "gmail.com").includes("personal:email"));
  assert.deepEqual(kinds("a.md", "1+x@users.noreply.github.com and noreply@anthropic.com"), []);
});
test("flags session links and trailers outside allowed files", () => {
  assert.ok(kinds("docs/a.md", "https://claude.ai/code/session_abc").includes("policy:session-reference"));
  assert.ok(kinds("<commit message>", "Claude-Session: x").includes("policy:session-reference"));
  assert.deepEqual(kinds("tests/claudeapp.test.ts", "https://claude.ai/code/session_a"), []);
});
test("secscan:allow marks one visible line", () => {
  assert.deepEqual(kinds("a.ts", "http://bob:" + "hunter22" + "@host/x // secscan:allow"), []);
});
test("addedLines parses a -U0 diff", () => {
  const d = "diff --git a/f b/f\n--- a/f\n+++ b/f\n@@ -1,0 +5,2 @@\n+one\n+two\n";
  assert.deepEqual(addedLines(d), [{ file: "f", line: 5, text: "one" }, { file: "f", line: 6, text: "two" }]);
});
