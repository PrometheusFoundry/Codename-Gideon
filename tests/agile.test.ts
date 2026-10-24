// Tests for src/agile.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveBoard, metrics, parseOutcomes, fmtAge, type Input } from "../src/agile.ts";

const base = (o: Partial<Input> = {}): Input => ({ now: 10_000_000, backlog: [], nodes: [], pipelines: [], outcomes: [], ...o });
const col = (i: Input, id: string) => deriveBoard(i).find((c) => c.id === id)!.cards;
const node = (o: object) => ({ id: "n1", kind: "console", title: "T", project: "p", status: "working", agent: "claude", model: "", at: 1, ...o }) as Input["nodes"][number];

test("node statuses map to columns; idle consoles are not cards, exited are red in Done", () => {
  const i = base({ nodes: [node({ id: "a", status: "working" }), node({ id: "b", status: "needs" }), node({ id: "c", status: "idle" }), node({ id: "d", status: "exited" })] });
  assert.deepEqual(col(i, "progress").map((c) => c.nodeId), ["a"]);
  assert.deepEqual(col(i, "needs").map((c) => c.nodeId), ["b"]);
  const done = col(i, "done"); assert.equal(done.length, 1); assert.equal(done[0].fail, true);
});

test("worker state done/asked wins over status", () => {
  const i = base({ nodes: [node({ id: "w1", kind: "worker", status: "working", workerState: "done" }), node({ id: "w2", kind: "worker", status: "working", workerState: "asked" })] });
  assert.equal(col(i, "done")[0].nodeId, "w1"); assert.equal(col(i, "needs")[0].nodeId, "w2");
});

test("pipeline stages map to columns", () => {
  const st = ["spec", "building", "fixing", "reviewing", "approving", "human", "approved", "merged", "failed"];
  const i = base({ pipelines: st.map((stage) => ({ id: stage, title: stage, project: "p", stage, at: 1 })) });
  assert.equal(col(i, "progress").length, 3); assert.equal(col(i, "review").length, 2); assert.equal(col(i, "needs").length, 2);
  const done = col(i, "done"); assert.equal(done.length, 2); assert.equal(done.filter((c) => c.fail).length, 1);
});

test("sent backlog card: in progress, then done when its mission goes idle after sentAt; mission card hidden", () => {
  const b = { id: "k", title: "Do it", notes: "", project: "p", assignee: "auto", priority: "P1", status: "sent" as const, createdAt: 1, sentAt: 100, missionNode: "m" };
  const run = base({ backlog: [b], nodes: [node({ id: "m", kind: "mission", status: "working", at: 50 })] });
  assert.equal(col(run, "progress").length, 1); assert.equal(col(run, "progress")[0].source, "Backlog");
  const idleOld = base({ backlog: [b], nodes: [node({ id: "m", kind: "mission", status: "idle", at: 50 })] });
  assert.equal(col(idleOld, "progress").length, 1);
  const idleNew = base({ backlog: [b], nodes: [node({ id: "m", kind: "mission", status: "idle", at: 200 })] });
  assert.equal(col(idleNew, "done").length, 1); assert.equal(col(idleNew, "progress").length, 0);
});

test("backlog cards sort by priority and only backlog/done are draggable-less derived", () => {
  const mk = (id: string, priority: string) => ({ id, title: id, notes: "", project: "", assignee: "auto", priority, status: "backlog" as const, createdAt: 1 });
  const i = base({ backlog: [mk("c", "P3"), mk("a", "P1")], nodes: [node({ status: "working" })] });
  assert.deepEqual(col(i, "backlog").map((c) => c.title), ["a", "c"]);
  assert.equal(col(i, "progress")[0].draggable, false);
});

test("parseOutcomes tolerates bad, blank and non-object lines", () => {
  const t = ['{"ts":"2026-10-24T10:00:00Z","kind":"review","role":"tester","model":"haiku","verdict":"pass","tokens":120}', "", "not json", "[1]", '{"kind":"x"}', '{"ts":"2026-10-24T11:00:00Z","kind":"review","role":"r","model":"m","verdict":"changes","tokens":"x"}'].join("\n");
  const r = parseOutcomes(t, "p");
  assert.equal(r.length, 2); assert.equal(r[0].tokens, 120); assert.equal(r[1].tokens, undefined);
  assert.deepEqual(parseOutcomes(undefined as any, "p"), []);
});

test("metrics: pass rate, tokens, session count, unknowns", () => {
  const o = parseOutcomes(['{"ts":"2026-10-24T10:00:00Z","kind":"review","role":"a","model":"m","verdict":"pass","tokens":5}', '{"ts":"2026-10-24T10:05:00Z","kind":"review","role":"a","model":"m","verdict":"changes"}'].join("\n"), "p");
  const m = metrics(base({ outcomes: o, sessionStart: Date.parse("2026-10-24T09:00:00Z") }));
  assert.equal(m.reviewPass, "50% (2)"); assert.equal(m.tokens, 5); assert.equal(m.doneInSession, 1);
  const e = metrics(base());
  assert.equal(e.reviewPass, "No reviews yet"); assert.equal(e.tokens, null); assert.equal(e.doneInSession, null);
});

test("fmtAge is HH:MM", () => { assert.equal(fmtAge(0), "00:00"); assert.equal(fmtAge(125 * 60000), "02:05"); assert.equal(fmtAge(-1), "--:--"); });
