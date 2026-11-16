import { test } from "node:test";
import assert from "node:assert/strict";
import { pendingSaver } from "../src/pendingsave.ts";

test("fail then succeed: kept, retried, cleared", async () => {
  const disk: Record<string, string> = {}; let fail = true;
  const s = pendingSaver(async (p, t) => { if (fail) throw new Error("locked"); disk[p] = t; });
  s.set("a.md", "one");
  assert.match(await s.flush(), /locked/);
  assert.equal(s.size(), 1);
  fail = false;
  assert.equal(await s.flush(), "");
  assert.deepEqual(disk, { "a.md": "one" });
  assert.equal(s.size(), 0);
});
test("fail, switch note, edit: both saved to their own paths", async () => {
  const disk: Record<string, string> = {}; let fail = true;
  const s = pendingSaver(async (p, t) => { if (fail) throw new Error("x"); disk[p] = t; });
  s.set("a.md", "A1"); await s.flush();
  s.set("b.md", "B1"); await s.flush();
  fail = false;
  assert.equal(await s.flush(), "");
  assert.deepEqual(disk, { "a.md": "A1", "b.md": "B1" });
});
test("an edit during a write is not cleared by the older write", async () => {
  const s = pendingSaver(async () => { s.set("a.md", "new"); });
  s.set("a.md", "old"); await s.flush();
  assert.equal(s.size(), 1);
});
