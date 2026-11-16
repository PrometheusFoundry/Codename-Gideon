import { test } from "node:test";
import assert from "node:assert/strict";
import { fixGraph, depGate, nextRung, clipDiff } from "../src/taskstate.ts";

test("depGate: a failed dependency blocks even while another is unfinished", () => {
  assert.equal(depGate(["failed", "waiting"]), "blocked");
  assert.equal(depGate(["working", "discarded"]), "blocked");
  assert.equal(depGate(["verified", "working"]), "wait");
  assert.equal(depGate(["verified", "merged"]), "ready");
  assert.equal(depGate([]), "ready");
});
test("nextRung never downgrades", () => {
  const L = ["haiku", "sonnet", "opus"];
  assert.equal(nextRung(L, "haiku"), "sonnet");
  assert.equal(nextRung(L, "opus"), undefined);
  assert.equal(nextRung(L, "codex"), undefined);
});
test("fixGraph: duplicate ids get suffixes, deps stay consistent", () => {
  const ws = [{ id: "w1", depends_on: [] as string[] }, { id: "w1", depends_on: ["w1"] }, { id: "w2", depends_on: ["w1", "zz"] }];
  fixGraph(ws);
  assert.deepEqual(ws.map((w) => w.id), ["w1", "w1-2", "w2"]);
  assert.deepEqual(ws[1].depends_on, ["w1"]); // maps to the first holder of the id
  assert.deepEqual(ws[2].depends_on, ["w1"]);
});
test("fixGraph: cycles are broken and terminate", () => {
  const ws = [{ id: "a", depends_on: ["b"] }, { id: "b", depends_on: ["c"] }, { id: "c", depends_on: ["a"] }];
  const dropped = fixGraph(ws);
  assert.ok(dropped.length >= 1);
  assert.equal(depGate(["x"]), "wait");
  const deps = Object.fromEntries(ws.map((w) => [w.id, w.depends_on]));
  assert.ok(Object.values(deps).flat().length < 3);
});
test("clipDiff marks truncation", () => {
  assert.deepEqual(clipDiff("abc", 10), { text: "abc", truncated: false });
  const c = clipDiff("x".repeat(15), 10);
  assert.ok(c.truncated && c.text.endsWith("[diff truncated: 5 bytes omitted]"));
});
test("diffNeedsHuman only for a clipped diff with a text-only reviewer", async () => {
  const { diffNeedsHuman } = await import("../src/taskstate.ts");
  const loc = (m: string) => m.startsWith("nv:");
  assert.equal(diffNeedsHuman(true, ["opus", "nv:x"], loc), true);
  assert.equal(diffNeedsHuman(true, ["opus", "sonnet"], loc), false);
  assert.equal(diffNeedsHuman(false, ["nv:x"], loc), false);
});
