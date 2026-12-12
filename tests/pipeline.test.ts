import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeDecision, humanPathHits } from "../src/approval.ts";
import { blockedAt, blockedKey } from "../src/evidence.ts";
import { buildRow } from "../src/outcomes.ts";

const pass = { security: "pass", ux: "pass", ui: "pass", code: "pass" };

test("approve with all reviews passing merges", () => {
  assert.deepEqual(mergeDecision({ approver: { verdict: "approve", issues: [] }, reviews: pass }), { action: "merge", reasons: [] });
  assert.equal(mergeDecision({ approver: { verdict: "approve", confidence: "high" }, reviews: pass, gateExit: 0 }).action, "merge");
  assert.equal(mergeDecision({ approver: { verdict: "approve", confidence: 0.9 }, reviews: pass }).action, "merge");
});

test("any review asking for changes goes to a human", () => {
  const d = mergeDecision({ approver: { verdict: "approve" }, reviews: { ...pass, ux: "changes" } });
  assert.equal(d.action, "human"); assert.deepEqual(d.reasons, ["review ux requested changes"]);
});

test("human verdict goes to a human with its issues", () => {
  const d = mergeDecision({ approver: { verdict: "human", issues: ["touches auth"] }, reviews: pass });
  assert.equal(d.action, "human"); assert.deepEqual(d.reasons, ["approver unsure", "touches auth"]);
});

test("low confidence goes to a human", () => {
  for (const c of ["low", "LOW", 0.5, "0.3", "banana", true, {}, NaN, -1]) assert.equal(mergeDecision({ approver: { verdict: "approve", confidence: c }, reviews: pass }).action, "human", String(c));
  for (const c of ["medium", "high", "0.7", 1, "", undefined, null]) assert.equal(mergeDecision({ approver: { verdict: "approve", confidence: c }, reviews: pass }).action, "merge", String(c));
});

test("unparseable or odd approver output goes to a human", () => {
  for (const a of [null, undefined, "approve", [], {}, { verdict: 1 }]) assert.equal(mergeDecision({ approver: a, reviews: pass }).action, "human");
  assert.ok(mergeDecision({ approver: null, reviews: pass }).reasons.includes("approver output unparseable"));
  assert.equal(mergeDecision({ approver: { verdict: "Approve" }, reviews: pass }).action, "human");
});

test("no reviews or failed gate goes to a human", () => {
  assert.equal(mergeDecision({ approver: { verdict: "approve" }, reviews: {} }).action, "human");
  assert.equal(mergeDecision({ approver: { verdict: "approve" }, reviews: pass, gateExit: 1 }).action, "human");
  assert.equal(mergeDecision({ approver: { verdict: "approve" }, reviews: pass, gateExit: null }).action, "human");
});

test("approval outcome row is accepted and redacted", () => {
  const r = buildRow({ kind: "approval", mission: "abc", role: "approver", model: "opus", verdict: "human", who: "gideon", reasons: ["approver unsure", "leaked sk-ant-abcdefghijkl1234"] });
  assert.ok(r.ok);
  if (r.ok) {
    const row = JSON.parse(r.line);
    assert.equal(row.kind, "approval"); assert.equal(row.who, "gideon"); assert.equal(row.mission, "abc");
    assert.deepEqual(row.reasons, ["approver unsure", "leaked [redacted]"]);
  }
});

test("approval row rejects bad who and reasons", () => {
  const base = { kind: "approval", role: "approver", model: "opus", verdict: "merged" };
  assert.equal(buildRow({ ...base, who: "robot" }).ok, false);
  assert.equal(buildRow({ ...base, reasons: [1] }).ok, false);
  assert.equal(buildRow({ ...base, who: "user", reasons: ["merged by user"] }).ok, true);
});

test("approval verdict is a fixed set", () => {
  const base = { kind: "approval", role: "approver", model: "opus", who: "gideon" };
  for (const v of ["approve", "human", "merged", "discarded"]) assert.equal(buildRow({ ...base, verdict: v }).ok, true, v);
  for (const v of ["approved", "merge", "", undefined]) assert.equal(buildRow({ ...base, verdict: v }).ok, false, String(v));
  assert.equal(buildRow({ kind: "review", role: "x", model: "y", verdict: "pass" }).ok, true);
});

test("human-required paths force a person", () => {
  const ap = { verdict: "approve", issues: [] };
  assert.equal(mergeDecision({ approver: ap, reviews: pass, changedFiles: ["src/foo.ts"] }).action, "merge");
  const d = mergeDecision({ approver: ap, reviews: pass, changedFiles: ["src/foo.ts", "src-tauri/src/main.rs"] });
  assert.equal(d.action, "human"); assert.deepEqual(d.reasons, ["touches human-required path src-tauri/src/main.rs"]);
  assert.equal(mergeDecision({ approver: ap, reviews: pass, changedFiles: ["src\\auth\\login.ts"] }).action, "human");
  const many = mergeDecision({ approver: ap, reviews: pass, changedFiles: Array.from({ length: 8 }, (_, i) => `.github/w${i}.yml`) });
  assert.equal(many.reasons.length, 6); assert.equal(many.reasons[5], "touches human-required path +3 more");
  assert.deepEqual(humanPathHits(["author.ts", "src/keyboard.ts", "package.json", ".env.local", "docs/CLAUDE.md"]), ["package.json", ".env.local", "docs/CLAUDE.md"]);
});

test("merge gate: failed or empty file listing goes to a person", () => {
  const ap = { verdict: "approve", issues: [] };
  const n = mergeDecision({ approver: ap, reviews: pass, changedFiles: null });
  assert.equal(n.action, "human"); assert.ok(n.reasons.includes("could not list changed files"));
  const e = mergeDecision({ approver: ap, reviews: pass, changedFiles: [] });
  assert.equal(e.action, "human"); assert.ok(e.reasons[0].startsWith("could not list changed files"));
  assert.equal(mergeDecision({ approver: ap, reviews: pass }).action, "merge");
});

test("humanPathHits: case, depth, lockfiles, camelCase words", () => {
  for (const f of ["claude.md", "sub/.github/x.yml", ".Github/w.yml", "yarn.lock", "Cargo.lock", "a/pnpm-lock.yaml", "src/authToken.ts", "privateKey.ts", "oauth.ts", "AuthService.ts", "x/.claude/y.json"]) assert.deepEqual(humanPathHits([f]), [f], f);
  for (const f of ["keyboard.ts", "monkey.ts", "hotkeys.ts", "tokenizer.ts", "author.ts", "src/foo.ts"]) assert.deepEqual(humanPathHits([f]), [], f);
});

test("blockedAt: a block before the echo and a contract echo are ignored", () => {
  assert.equal(blockedAt(["@@BLOCKED", "reason", "my task text"], "my task text", undefined), -1);
  assert.equal(blockedAt(["my task text", "@@BLOCKED", "reason"], "my task text", undefined), 1);
  assert.equal(blockedAt(["my task text", "@@BLOCKED, then the problem"], "my task text", undefined), -1);
  assert.equal(blockedAt(["x", "@@BLOCKED: no access"], "x", undefined), 1);
});

test("blockedAt: the previous task's block stays ignored when the echo is wrapped or missing", () => {
  const before = ["task one", "I tried the deploy", "@@BLOCKED", "no access"];
  const key = blockedKey(before); // taken when task two is sent
  const after = [...before, "task two with a lo", "ng first line", "thinking"];
  assert.equal(blockedAt(after, "task two with a long first line", key), -1);
  assert.equal(blockedAt(after.slice(1), "task two with a long first line", key), -1); // partly scrolled out
  assert.equal(blockedAt(after.slice(2), "task two with a long first line", key), -1); // nothing left above it
  assert.equal(blockedAt(["task one", "I tried the", "deploy", ...after.slice(2)], "absent", key), -1); // re-wrapped by a resize
  assert.equal(blockedAt([...after, "@@BLOCKED", "no access"], "absent", key), after.length); // task two's own block
});

test("blockedAt: the same reason again after the user answered is a new block", () => {
  const first = ["my task", "@@BLOCKED", "missing credential"];
  const key = blockedKey(first);
  const resumed = [...first, "try again", "Trying once more"];
  assert.equal(blockedAt(resumed, "my task", key), -1);
  const again = [...resumed, "@@BLOCKED", "missing credential"];
  assert.equal(blockedAt(again, "my task", key), 5);
  assert.equal(blockedAt(again.slice(3), "my task", key), 2); // the first one scrolled out
  assert.equal(blockedAt(again, "my task", blockedKey(again)), -1);
});

test("human paths cover auth, secret store and Cargo.toml names", () => {
  const f = ["src/authentication.ts", "src/authz.ts", "src/secretstore.ts", "src/permissions.ts", "src-core/Cargo.toml", "tools/scripts/install.ps1", "CODEOWNERS", "docs/invariants.md", "src/approval.ts", "src/pipeline.ts"];
  assert.deepEqual(humanPathHits(f), f);
  assert.deepEqual(humanPathHits(["src/author.ts"]), []);
});
