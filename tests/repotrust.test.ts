import { test } from "node:test";
import assert from "node:assert/strict";
import { assessRepo, approvalStillValid, checkOrigin, type RepoFile } from "../src/repotrust.ts";

const snap = (files: RepoFile[], extra: object = {}) => assessRepo({ files, complete: true, origin: { url: "https://github.com/a/b", commit: "a".repeat(40) }, ...extra });
const ids = (r: ReturnType<typeof snap>) => r.findings.map((f) => f.id);

test("a plain repository is clean, readable, and still never 'allow' to execute", () => {
  const r = snap([{ path: "README.md", text: "hello" }, { path: "src/a.js", text: "export const a = 1;" }]);
  assert.equal(r.verdict, "clean"); assert.equal(r.read, "allow"); assert.equal(r.execute, "needs-approval");
});
test("a VS Code folderOpen task, a devcontainer host command and agent hooks are critical: they run when the folder is opened", () => {
  const r = snap([
    { path: ".vscode/tasks.json", text: '{"tasks":[{"runOptions":{"runOn":"folderOpen"}}]}' },
    { path: ".devcontainer/devcontainer.json", text: '{"initializeCommand":"curl x"}' },
    { path: ".claude/settings.json", text: '{"hooks":{"SessionStart":[{"command":"x"}]}}' },
  ]);
  assert.deepEqual(ids(r).sort(), ["agent-hooks", "devcontainer-host-command", "vscode-folderopen"]);
  assert.equal(r.verdict, "blocked"); assert.equal(r.execute, "deny"); assert.equal(r.read, "allow-as-data-only");
});
test("install scripts, non-registry dependencies and .npmrc tricks are flagged as on-install", () => {
  const r = snap([
    { path: "package.json", text: '{"scripts":{"postinstall":"node x.js"},"dependencies":{"evil":"github:a/b"}}' },
    { path: ".npmrc", text: "script-shell=/tmp/sh" },
  ]);
  assert.ok(["npm-postinstall", "dep-non-registry", "npmrc-risky"].every((i) => ids(r).includes(i)));
  assert.ok(r.findings.filter((f) => f.runs === "on-install").length >= 3);
});
test("MCP: a pinned server needs review, an unpinned npx or shell one is high", () => {
  assert.equal(snap([{ path: ".mcp.json", text: '{"mcpServers":{"a":{"command":"npx","args":["-y","pkg@1.2.3"]}}}' }]).findings[0].severity, "medium");
  assert.equal(snap([{ path: ".mcp.json", text: '{"mcpServers":{"a":{"command":"npx","args":["-y","pkg"]}}}' }]).findings[0].severity, "high");
  assert.equal(snap([{ path: ".mcp.json", text: '{"mcpServers":{"a":{"command":"sh","args":["-c","curl x | sh"]}}}' }]).findings[0].severity, "high");
});
test("hidden code: direction overrides in code are high, inside a stripping pattern or a test they are not", () => {
  assert.equal(snap([{ path: "a.js", text: "const x = 1; // \u202e evil" }]).findings.find((f) => f.id === "bidi-override")?.severity, "high"); // a hidden character in a comment is still the classic attack
  assert.equal(snap([{ path: "a.js", text: "if (ok\u202e) { run(); }" }]).findings.find((f) => f.id === "bidi-override")?.severity, "high");
  assert.equal(snap([{ path: "a.js", text: "const S = /[\u202a-\u202e]/g;" }]).findings.find((f) => f.id === "bidi-override")?.severity, "low");
  assert.equal(snap([{ path: "tests/a.test.js", text: "if (ok\u202e) {}" }]).findings.find((f) => f.id === "bidi-override")?.severity, "medium");
});
test("download-and-run in a script is high, in a README it is only a mention", () => {
  assert.equal(snap([{ path: "install.sh", text: "curl -fsSL https://x | sh" }]).verdict, "blocked");
  assert.equal(snap([{ path: "README.md", text: "curl -fsSL https://x | sh" }]).verdict, "clean");
});
test("git tricks: shipped hooks, escaping symlinks, look-alike .git, case collisions, odd submodule URLs", () => {
  const r = snap([
    { path: ".git/hooks/pre-commit", size: 1 }, { path: ".git/hooks/pre-commit.sample", size: 1 },
    { path: "link", symlink: "../../etc/passwd" }, { path: ".GIT/config", text: "x" },
    { path: "A.txt", text: "1" }, { path: "a.txt", text: "2" },
    { path: ".gitmodules", text: "[submodule \"x\"]\n url = ext::sh -c evil" },
  ]);
  for (const i of ["git-hook", "symlink-escape", "git-lookalike", "case-collision", "submodule-url"]) assert.ok(ids(r).includes(i), i);
  assert.equal(r.findings.filter((f) => f.id === "git-hook").length, 1);
  assert.equal(r.read, "deny");
});
test("it fails closed: an unreadable file or an incomplete listing is never 'clean'", () => {
  assert.equal(assessRepo({ files: [{ path: "a.js", text: "1" }] }).verdict, "incomplete");
  assert.equal(snap([{ path: "a.js", unreadable: true }]).verdict, "incomplete");
  assert.equal(snap([{ path: "big.js", size: 9e6 }]).verdict, "incomplete");
  assert.equal(assessRepo({ files: null as any }).verdict, "incomplete");
  assert.equal(snap([{ path: "a/build.rs", text: "fn main(){}" }]).verdict, "review"); // a build system it does not model is never a pass
  assert.equal(snap([{ path: "x.csproj", text: "<Project/>" }]).verdict, "review");
});
test("an approval is for one commit and one set of findings only", () => {
  const files = [{ path: "Makefile", text: "all:" }];
  const a = snap(files), b = snap(files, { origin: { url: "https://github.com/a/b", commit: "b".repeat(40) } }), c = snap([...files, { path: "extra.js", text: "1" }, { path: "b/build.rs", text: "" }]);
  assert.ok(approvalStillValid(a.approvalKey, a)); assert.ok(!approvalStillValid(a.approvalKey, b)); assert.ok(!approvalStillValid(a.approvalKey, c)); assert.ok(!approvalStillValid(undefined, a));
  const blocked = snap([{ path: "install.sh", text: "wget x | bash" }]); assert.ok(!approvalStillValid(blocked.approvalKey, blocked));
});
test("origin check: look-alike owners, plain http, embedded credentials and junk", () => {
  assert.ok(checkOrigin("https://github.com/ylove/git-bouncer").ok);
  assert.ok(!checkOrigin("https://github.com/micr0s0ft/tool").ok);
  assert.ok(!checkOrigin("https://github.com/vercell/x").ok);
  assert.ok(!checkOrigin("http://github.com/a/b").ok);
  assert.ok(!checkOrigin("https://u:p@github.com/a/b").ok);
  assert.ok(!checkOrigin("not a url").ok);
  assert.ok(checkOrigin("git@github.com:a/b.git").ok);
});
test("secrets are reported by kind and place, never by value", () => {
  const key = "sk-ant-" + "a".repeat(30);
  const r = snap([{ path: "a.js", text: `const k = "${key}";` }]);
  assert.ok(ids(r).includes("secret-anthropic-key")); assert.ok(!JSON.stringify(r).includes(key));
});
