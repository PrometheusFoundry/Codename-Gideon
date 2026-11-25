// Tests for the Phase 6 vault lint in scripts/check.mjs. Run: node --test --experimental-strip-types tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// @ts-ignore plain .mjs without types
import { checkVault, hashOf as jsHash, chainBreak } from "../scripts/check.mjs";
import { hashOf, eventLine, verifyChain, serialize } from "../src/memory.ts";
import type { Memory } from "../src/memory.ts";

type F = { level: string; area: string; message: string; path: string };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "checkvault-"));
const put = (root: string, rel: string, body: string) => {
  const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body);
};
const mem = (id: string, extra: Partial<Memory> = {}): Memory => ({
  id, type: "fact", scope: "global", subject: "s " + id, claim: "c", status: "verified", confidence: "high",
  sources: [{ kind: "user", ref: "x", at: "2026-11-25" }], created: "2026-11-25", updated: "2026-11-25", supersedes: [], conflicts_with: [], ...extra,
});
const putMem = (v: string, m: Memory) => put(v, `Gideon/Memory/Global/${m.id}.md`, serialize(m));
const ev = (prev: string, n: number) => eventLine({ at: "2026-11-25", op: "create", id: "mem-1", subject: "s", by: "t", prev, note: String(n) } as never);
const chain = (n: number) => { const rows: { hash: string }[] = []; let prev = ""; for (let i = 0; i < n; i++) { const e = ev(prev, i) as { hash: string }; rows.push(e); prev = e.hash; } return rows.map((r) => JSON.stringify(r)); };
const withLog = (v: string, lines: string[]) => put(v, "Gideon/.memory/events.jsonl", lines.join("\n") + "\n");
const msgs = (r: F[], level: string) => r.filter((x) => x.level === level && ["memory", "task"].includes(x.area));

test("JS hashOf and chainBreak agree with the TS implementation", () => {
  for (const s of ["", "a", "{\"x\":1}", "héllo wörld ✓"]) assert.equal(jsHash(s), hashOf(s));
  const lines = chain(4);
  assert.equal(verifyChain(lines).ok, true); assert.equal(chainBreak(lines), -1);
  const bad = [...lines]; bad[2] = bad[2].replace("\"2\"", "\"9\"");
  assert.equal(chainBreak(bad), verifyChain(bad).badAt);
});

test("intact chain passes; no log is silent", () => {
  const v = tmp(); put(v, "Gideon/Home.md", "x");
  assert.deepEqual(msgs(checkVault(v), "FAIL"), []);
  withLog(v, chain(3));
  assert.deepEqual(msgs(checkVault(v), "FAIL"), []);
});

test("tampered line fails and names the line", () => {
  const v = tmp(); const lines = chain(4);
  lines[2] = lines[2].replace("\"2\"", "\"9\"");
  withLog(v, lines);
  const r = msgs(checkVault(v), "FAIL");
  assert.equal(r.length, 1); assert.match(r[0].message, /line 3/); assert.match(r[0].path, /events\.jsonl:3$/);
});

test("dangling supersedes fails; a present target passes", () => {
  const v = tmp();
  putMem(v, mem("mem-20261125-aaaaaa", { supersedes: ["mem-20261125-gone00"] }));
  const r = msgs(checkVault(v), "FAIL");
  assert.equal(r.length, 1); assert.match(r[0].message, /mem-20261125-gone00/);
  putMem(v, mem("mem-20261125-gone00", { status: "superseded" }));
  assert.deepEqual(msgs(checkVault(v), "FAIL"), []);
});

test("orphaned conflict warns; a live pair does not", () => {
  const v = tmp();
  putMem(v, mem("mem-20261125-aaaaaa", { status: "conflicted", conflicts_with: ["mem-20261125-bbbbbb"] }));
  putMem(v, mem("mem-20261125-bbbbbb", { status: "retracted" }));
  assert.equal(msgs(checkVault(v), "WARN").filter((x) => /conflict/.test(x.message)).length, 1);
  putMem(v, mem("mem-20261125-bbbbbb", { status: "conflicted", conflicts_with: ["mem-20261125-aaaaaa"] }));
  assert.equal(msgs(checkVault(v), "WARN").filter((x) => /conflict/.test(x.message)).length, 0);
});

test("task commit that is not 7-40 hex warns", () => {
  const v = tmp();
  put(v, "Gideon/Projects/P/Tasks/t.md", "# T\n\n### Commits\n\n- abc1234 fix. VERIFIED\n- zzzzzzz nope. VERIFIED\n- abc12. VERIFIED\n\n### Next\n\n- nothere\n");
  put(v, "Gideon/Projects/P/Tasks/u.md", "# U\n\n### Commits\n\n- not committed. NOT RUN\n");
  const r = msgs(checkVault(v), "WARN").filter((x) => x.area === "task");
  assert.equal(r.length, 2); assert.ok(r.every((x) => x.path.endsWith("t.md")));
});

test("checkVault writes nothing", () => {
  const v = tmp(); withLog(v, chain(3));
  putMem(v, mem("mem-20261125-aaaaaa", { supersedes: ["mem-20261125-gone00"] }));
  put(v, "Gideon/Projects/P/Tasks/t.md", "### Commits\n- zz\n");
  const snap = () => { const o: string[] = []; const w = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); const s = fs.statSync(p); o.push(`${path.relative(v, p)}|${s.mtimeMs}|${s.size}`); if (e.isDirectory()) w(p); } }; w(v); return o.sort(); };
  const before = snap(); checkVault(v); assert.deepEqual(snap(), before);
});

test("links to existing non-note files (.base, .canvas, images) are not broken; missing ones still are; hidden folders are not walked", () => {
  const v = tmp();
  const w = (rel: string, body: string) => { fs.mkdirSync(path.dirname(path.join(v, rel)), { recursive: true }); fs.writeFileSync(path.join(v, rel), body); };
  w("Brain/TaskNotes/Tasks.base", "views: []");
  w("Brain/pic.png", "x");
  w("Brain/Home.md", "[[Tasks.base]] [[TaskNotes/Tasks.base]] [[pic.png]] [[Missing.base]]");
  w(".obsidian/plugins/p/README.md", "[[nowhere]]");
  const fails = checkVault(v).filter((x: any) => x.level === "FAIL").map((x: any) => x.message);
  assert.deepEqual(fails, ["broken wikilink [[Missing.base]]"]);
});
