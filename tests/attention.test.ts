import { test } from "node:test";
import assert from "node:assert/strict";
import { byAttention } from "../src/attention.ts";

test("needs you, then unread, then working, idle, stopped; newest first within a rank", () => {
  const list = [
    { id: "stopped", status: "stopped", unread: 0, changed: 9 },
    { id: "idleOld", status: "idle", unread: 0, changed: 1 },
    { id: "working", status: "working", unread: 0, changed: 5 },
    { id: "doneUnread", status: "idle", unread: 2, changed: 3 },
    { id: "idleNew", status: "idle", unread: 0, changed: 8 },
    { id: "needs", status: "needs", unread: 1, changed: 0 },
  ];
  assert.deepEqual([...list].sort(byAttention).map((x) => x.id), ["needs", "doneUnread", "working", "idleNew", "idleOld", "stopped"]);
});

test("crew groups: failure beats everything, questions are needs-you", async () => {
  const { crewGroup } = await import("../src/attention.ts");
  assert.equal(crewGroup("working", "failed"), "failed");
  assert.equal(crewGroup("exited", "working"), "failed");
  assert.equal(crewGroup("exited", "done"), "idle");
  assert.equal(crewGroup("idle", "asked"), "needs");
  assert.equal(crewGroup("needs", "working"), "needs");
  assert.equal(crewGroup("working", "working"), "working");
  assert.equal(crewGroup("stopped"), "idle");
});
