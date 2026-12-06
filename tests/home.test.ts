import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCards, budgetStrip } from "../src/home.ts";

const P = (name: string, statuses: string[], notes: { title: string; body: string; at: number }[] = [], changed = 0) =>
  ({ cwd: "C:/" + name, name, consoles: statuses.map((status) => ({ status })), notes, mission: null, changed });

test("cards sort needs-you, failed, working, quiet; newest first within a rank", () => {
  const cards = buildCards([P("quietOld", ["idle"], [], 1), P("working", ["working"], [], 5), P("failed", ["exited"], [], 2),
    P("needs", ["needs", "working"], [], 0), P("quietNew", ["idle"], [], 9)]);
  assert.deepEqual(cards.map((c) => c.name), ["needs", "failed", "working", "quietNew", "quietOld"]);
});

test("counts per group and the three newest notes as lines", () => {
  const [c] = buildCards([P("a", ["needs", "working", "working", "idle"], [
    { title: "t1", body: "b1", at: 1 }, { title: "t4", body: "", at: 4 }, { title: "t2", body: "b2", at: 2 }, { title: "t3", body: "b3", at: 3 }])]);
  assert.equal(c.needs, 1); assert.equal(c.working, 2); assert.equal(c.idle, 1); assert.equal(c.failed, 0);
  assert.deepEqual(c.last, ["t4", "t3: b3", "t2: b2"]);
  assert.equal(c.changed, 4);
});

test("budget strip: percent, level, and no-limit wording", () => {
  assert.deepEqual(budgetStrip(850, 1000), { text: "850 of 1,000 tokens today", level: "warn", pct: 85 });
  assert.equal(budgetStrip(5000, 1000).pct, 100);
  assert.deepEqual(budgetStrip(12, 0), { text: "12 tokens today, no limit", level: "off", pct: 0 });
});
