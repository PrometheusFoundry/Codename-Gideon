// What stays in src/memory.ts after memory moved to Rust (gideon-core): the event-chain hash that scripts/check.mjs is tested against,
// the note layout, and the text filters the UI uses. The memory gate itself is covered by the frozen parity fixtures in tests/fixtures/parity/memory.
import { test } from "node:test";
import assert from "node:assert/strict";
import { serialize, eventLine, hashOf, verifyChain, mdSafe, redactMore, type Memory } from "../src/memory.ts";

const NOW = "2026-11-22T10:00:00.000Z";
const LATER = "2026-11-23T10:00:00.000Z";

const full = (): Memory => ({
  id: "mem-20261122-abc123", type: "decision", scope: "project:Gideon", subject: "db.choice",
  claim: 'Use "SQLite": it is fine. --- # not a heading: ok ![[Private/x]] <img src=x>',
  status: "conflicted", confidence: "medium",
  sources: [{ kind: "user", ref: "chat: msg 4", agent: "forge", model: "sonnet", task: "t1", session: "s1", at: NOW }, { kind: "agent", ref: "", at: NOW }],
  created: NOW, updated: LATER, last_verified: NOW, supersedes: ["mem-a"], superseded_by: "mem-b", conflicts_with: ["mem-c", "mem-d"], approved_by: "user",
});

test("serialize writes the note layout, with hostile claim text shown as text", () => {
  const text = serialize(full());
  assert.match(text, /^---\nid: "mem-20261122-abc123"\n/);
  assert.match(text, /# db\.choice\n\n> \[!WARNING\] Conflict\n> .*\[\[mem-c\]\], \[\[mem-d\]\]/);
  assert.match(text, /- Supersedes: \[\[mem-a\]\]/);
  assert.match(text, /- Superseded by: \[\[mem-b\]\]/);
  assert.match(text, /- Conflicts with: \[\[mem-c\]\]/);
  assert.match(text, /- user: chat: msg 4 \(forge, sonnet, t1, 2026-11-22T10:00:00.000Z\)/);
  assert.ok(text.includes("\!\[\[Private/x\]\] \<img src=x\>"), "body shows links and HTML as text");
});

test("mdSafe and redactMore", () => {
  assert.equal(mdSafe("[[a]] <b> $x !y"), String.raw`\[\[a\]\] \<b\> \$x \!y`);
  assert.equal(mdSafe("`c`"), "\\`c\\`");
  assert.equal(redactMore("password: hunter2xyz ok"), "[redacted] ok");
  assert.equal(redactMore("plain text"), "plain text");
});

test("event chain verifies and detects tampering", () => {
  assert.equal(hashOf("a"), hashOf("a"));
  assert.notEqual(hashOf("a"), hashOf("b"));
  assert.match(hashOf("x"), /^[0-9a-f]{8}$/);
  const lines: string[] = [];
  let prev = "0";
  for (let i = 0; i < 4; i++) {
    const e = eventLine({ at: NOW, op: "create", id: `mem-${i}`, subject: "s.k", by: "forge", prev });
    lines.push(JSON.stringify(e));
    prev = e.hash;
  }
  assert.deepEqual(verifyChain(lines), { ok: true });
  assert.deepEqual(verifyChain([]), { ok: true });
  const t = [...lines]; t[2] = t[2].replace("forge", "user");
  assert.deepEqual(verifyChain(t), { ok: false, badAt: 2 });
  const dropped = [lines[0], lines[2], lines[3]];
  assert.deepEqual(verifyChain(dropped), { ok: false, badAt: 1 });
  assert.deepEqual(verifyChain([lines[0], "garbage"]), { ok: false, badAt: 1 });
});
