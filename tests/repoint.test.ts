// Tests for src/repoint.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { repointProject } from "../src/repoint.ts";

test("every path-keyed piece of a project moves to the new folder; other projects stay", () => {
  const s: any = {
    version: 1, active: "b1",
    boards: [{ id: "b1", cwd: "C:\\old", nodes: [{ cwd: "c:/OLD" }, { cwd: "C:\\wt" }, {}] }, { id: "b2", cwd: "C:\\other", nodes: [] }],
    projectNames: { "C:\\old": "Waypoint", "C:\\other": "X" }, archived: ["C:\\old"], automations: [{ cwd: "C:\\old" }],
    ui: { chats: { "C:\\old": [1], "": [2] }, code: { "C:\\old": { model: "opus" } } },
  };
  repointProject(s, "C:\\old", "D:\\new");
  assert.deepEqual(s.boards[0].cwd, "D:\\new");
  assert.deepEqual(s.boards[0].nodes.map((n: any) => n.cwd), ["D:\\new", "C:\\wt", undefined]);
  assert.equal(s.boards[1].cwd, "C:\\other");
  assert.deepEqual(s.projectNames, { "C:\\other": "X", "D:\\new": "Waypoint" });
  assert.deepEqual(s.archived, ["D:\\new"]);
  assert.equal(s.automations[0].cwd, "D:\\new");
  assert.deepEqual(s.ui.chats, { "": [2], "D:\\new": [1] });
  assert.deepEqual(s.ui.code, { "D:\\new": { model: "opus" } });
});
