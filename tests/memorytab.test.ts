// Tests for src/memorytab.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { filterNotes, conflictGroups, actionsFor, projects, bestSource } from "../src/memorytab.ts";
import type { Memory } from "../src/memory.ts";

const mk = (o: Partial<Memory>): Memory => ({ id: "m1", type: "fact", scope: "global", subject: "s", claim: "c", status: "verified", confidence: "high", sources: [], created: "", updated: "", supersedes: [], conflicts_with: [], ...o });
const names = (a: { action: string }[]) => a.map((x) => x.action);

test("filterNotes by project, status and text", () => {
  const ns = [mk({ id: "a", scope: "project:x", claim: "Uses Vite" }), mk({ id: "b", status: "proposed", subject: "port" }), mk({ id: "c", scope: "project:x", status: "proposed" })];
  assert.deepEqual(filterNotes(ns, { project: "project:x", status: "all", q: "" }).map((n) => n.id), ["a", "c"]);
  assert.deepEqual(filterNotes(ns, { project: "all", status: "proposed", q: "" }).map((n) => n.id), ["b", "c"]);
  assert.deepEqual(filterNotes(ns, { project: "all", status: "all", q: " VITE " }).map((n) => n.id), ["a"]);
});
test("projects lists scopes, global first", () => {
  assert.deepEqual(projects([mk({ scope: "project:z" }), mk({ scope: "project:a" }), mk({ scope: "global" })]), ["global", "project:a", "project:z"]);
});
test("conflictGroups: each group once, either direction", () => {
  const ns = [mk({ id: "a", status: "conflicted", conflicts_with: ["b"] }), mk({ id: "b", status: "conflicted" }), mk({ id: "c", status: "conflicted", conflicts_with: ["d"] }), mk({ id: "d", status: "conflicted", conflicts_with: ["c"] }), mk({ id: "e", status: "conflicted" })];
  const g = conflictGroups(ns).map((x) => x.notes.map((n) => n.id).sort());
  assert.deepEqual(g, [["a", "b"], ["c", "d"]]);
});
test("actionsFor per status", () => {
  assert.deepEqual(names(actionsFor(mk({ status: "proposed" }))), ["approve", "retract"]);
  assert.deepEqual(names(actionsFor(mk({ status: "conflicted" }))), ["keep", "keep-both", "retract"]);
  assert.deepEqual(names(actionsFor(mk({ status: "inferred" }))), ["retract"]);
  assert.deepEqual(names(actionsFor(mk({ status: "superseded" }))), []);
  assert.deepEqual(names(actionsFor(mk({ status: "retracted" }))), []);
});
test("actionsFor offers undo only when the replaced notes point back", () => {
  const old = mk({ id: "o", status: "superseded", superseded_by: "n" });
  const n = mk({ id: "n", supersedes: ["o"] });
  assert.deepEqual(names(actionsFor(n, [old, n])), ["retract", "undo"]);
  assert.deepEqual(names(actionsFor(n, [mk({ id: "o", status: "verified", superseded_by: "zzz" }), n])), ["retract"]);
  assert.deepEqual(names(actionsFor(mk({ id: "p" }), [])), ["retract"]);
});
test("bestSource prefers user over agent", () => {
  const s = (kind: any) => ({ kind, ref: kind, at: "" });
  assert.equal(bestSource(mk({ sources: [s("agent"), s("user")] }))?.kind, "user");
  assert.equal(bestSource(mk({})), undefined);
});
