// Tests for src/procs.ts: the rows of the Processes page. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildProcs, filterProcs, runningCount, type ProcLive } from "../src/procs.ts";

const NOW = 1_000_000, PERF = 5000;
const lv = (o: Record<string, { status: string; last?: number; running?: boolean; started?: number }>): ProcLive =>
  new Map(Object.entries(o).map(([k, v]) => [k, { last: 0, running: true, ...v }]));
const boards = [
  { cwd: "C:/a", nodes: [
    { id: "c1", kind: "console", title: "Claude", data: {} },
    { id: "c2", kind: "console", title: "Worker 1", data: { worker: { state: "starting" } } },
    { id: "m", kind: "mission", title: "Mission", data: { current: { status: "needs-you", task: "Ship it", model: "opus", masterId: "mc", startedAt: 900_000, sentAt: 950_000 } } },
    { id: "mc", kind: "console", title: "Mission console", data: {} },
    { id: "s1", kind: "subagent", title: "s", data: { description: "Find bug", model: "haiku", status: "running", startedAt: 990_000 } },
    { id: "s2", kind: "subagent", title: "s", data: { description: "Old", model: "sonnet", status: "done", startedAt: 100, endedAt: 200 } },
    { id: "n", kind: "console", title: "Never started" },
    { id: "note", kind: "note", title: "x" },
  ] },
  { cwd: "C:/b", nodes: [{ id: "c3", kind: "console", title: "Gone", data: {} }] },
];
const live = lv({ c1: { status: "working", last: 4000, started: 400_000 }, c2: { status: "idle", last: 1 }, mc: { status: "idle" }, c3: { status: "exited", running: false } });
const rows = buildProcs(boards, live, (c) => c.slice(-1), NOW, PERF);
const by = (id: string) => rows.find((r) => r.id === id)!;

test("procs: one row per process, across boards; notes, unstarted consoles and a mission's own console are left out", () => {
  assert.deepEqual(rows.map((r) => r.id).sort(), ["c1", "c2", "c3", "m", "s1", "s2"]);
  assert.equal(by("c3").project, "b");
});

test("procs: kinds, models, status, stop target", () => {
  assert.equal(by("c1").kind, "console"); assert.equal(by("c1").model, ""); assert.equal(by("c1").stop, "c1");
  assert.equal(by("c2").kind, "worker");
  assert.equal(by("m").kind, "GIDEON"); assert.equal(by("m").status, "needs"); assert.equal(by("m").stop, "mc"); assert.equal(by("m").model, "opus");
  assert.equal(by("s1").kind, "sub-agent"); assert.equal(by("s1").status, "working"); assert.equal(by("s1").stop, undefined);
  assert.equal(by("s2").status, "stopped");
  assert.equal(by("c3").status, "stopped"); assert.equal(by("c3").stop, undefined);
});

test("procs: times come from wall-clock stamps; unknown stays 0", () => {
  assert.equal(by("c1").last, NOW - (PERF - 4000));
  assert.equal(by("c1").started, 400_000);
  assert.equal(by("c2").started, 0);
  assert.equal(by("m").last, 950_000);
});

test("procs: needs you first, stopped last; Running hides stopped rows", () => {
  assert.equal(rows[0].id, "m");
  assert.equal(rows.at(-1)!.status, "stopped");
  assert.equal(filterProcs(rows, "all").length, 6);
  assert.deepEqual(filterProcs(rows, "running").map((r) => r.id).sort(), ["c1", "c2", "m", "s1"]);
  assert.equal(runningCount(rows), 4);
  assert.deepEqual(buildProcs([], new Map(), (c) => c, NOW, PERF), []);
});

test("procs: a sub-agent whose mission ended is stopped, and a finished mission has no Stop", () => {
  const b = [{ cwd: "C:/a", nodes: [
    { id: "m", kind: "mission", title: "Mission", data: { current: { status: "done", task: "x", masterId: "mc" } } },
    { id: "s", kind: "subagent", title: "s", data: { description: "orphan", status: "running" } },
  ] }];
  const r = buildProcs(b, lv({}), (c) => c, NOW, PERF);
  assert.equal(r.find((x) => x.id === "s")!.status, "stopped");
  assert.equal(r.find((x) => x.id === "m")!.stop, undefined);
  assert.equal(runningCount(r), 0);
});
