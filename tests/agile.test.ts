// Tests for src/agile.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWork, phaseFor, deriveBoard, metrics, moveCard, parseOutcomes, fmtAge, shortModel, toolSummary, pipeProgress, agentSummary, elapsed, WORK_DONE_TTL, type Input, type Move } from "../src/agile.ts";

const base = (o: Partial<Input> = {}): Input => ({ now: 10_000_000, backlog: [], nodes: [], pipelines: [], outcomes: [], ...o });
const col = (i: Input, id: string) => deriveBoard(i).find((c) => c.id === id)!.cards;
const node = (o: object) => ({ id: "n1", kind: "console", title: "T", project: "p", status: "working", agent: "claude", model: "", at: 1, ...o }) as Input["nodes"][number];

test("node statuses map to columns; idle consoles are not cards, exited are red in Done", () => {
  const i = base({ nodes: [node({ id: "a", status: "working" }), node({ id: "b", status: "needs" }), node({ id: "c", status: "idle" }), node({ id: "d", status: "exited" })] });
  assert.deepEqual(col(i, "progress").map((c) => c.nodeId), ["a"]);
  assert.deepEqual(col(i, "needs").map((c) => c.nodeId), ["b"]);
  const done = col(i, "done"); assert.equal(done.length, 1); assert.ok(!done[0].fail); assert.equal(done[0].exec!.state, "exited");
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
  assert.equal(col(i, "progress")[0].draggable, true);
});

test("a dragged card stays in its new column until its live state changes", () => {
  const now = 10_000_000, item = (status: string) => ({ id: "w", title: "Review", project: "p", status, agent: "Claude", model: "", at: 1 });
  const moved: Record<string, Move> = {};
  const i = base({ now, work: [item("review")], moved });
  moveCard(moved, col(i, "review")[0], "done", now);
  const d = col(i, "done")[0];
  assert.equal(d.id, "w:w"); assert.equal(d.moved, true); assert.equal(d.phase, "COMPLETED"); assert.equal(d.exec!.state, "completed"); assert.equal(col(i, "review").length, 0);

  moveCard(moved, d, "needs", now); // a second drag keeps the live column
  assert.equal(moved["w:w"].from, "review"); assert.equal(col(i, "needs")[0].id, "w:w");
  moveCard(moved, col(i, "needs")[0], "review", now); // back home clears it
  assert.deepEqual(moved, {});

  moveCard(moved, col(i, "review")[0], "done", now);
  assert.equal(col({ ...i, work: [item("working")] }, "progress")[0].moved, undefined); // live state changed: the move is gone for good
  assert.deepEqual(moved, {});

  moveCard(moved, col(i, "review")[0], "done", now); // a card moved to Done ages off the board like any finished row
  assert.equal(col({ ...i, now: now + WORK_DONE_TTL + 1 }, "done").length, 0);
});

test("a dragged agent card keeps its real state; outcome logs cannot be dragged", () => {
  const moved: Record<string, Move> = { "n:n1": { col: "done", from: "progress", at: 5 } };
  const c = col(base({ nodes: [node({ status: "working" })], moved }), "done")[0];
  assert.equal(c.exec!.state, "running"); assert.equal(c.phase, "COMPLETED"); assert.equal(c.moved, true);
  const log = col(base({ outcomes: [{ at: 1, kind: "review", role: "x", model: "", verdict: "pass", project: "" }] }), "done")[0];
  assert.equal(log.draggable, false);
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

const allCards = (i: Input) => deriveBoard(i).flatMap((c) => c.cards);
const sub = (o: object) => ({ type: "coder", model: "sonnet", description: "Edit files", status: "running", startedAt: 1000, tools: { Bash: 5, Edit: 4, Read: 3 }, ...o }) as any;

test("execution state mapping for nodes", () => {
  const i = base({ nodes: [node({ id: "a", kind: "mission", status: "working", queued: true }), node({ id: "b", kind: "mission", status: "needs" }), node({ id: "c", kind: "mission", status: "exited" }), node({ id: "d", status: "exited" }), node({ id: "e", kind: "worker", status: "working" })] });
  const st = Object.fromEntries(allCards(i).map((c) => [c.nodeId, c.exec!.state]));
  assert.deepEqual(st, { a: "queued", b: "waiting", c: "cancelled", d: "exited", e: "running" });
});

test("pipeline stage to state, progress only for known stages", () => {
  const st = (stage: string) => allCards(base({ pipelines: [{ id: "p", title: "t", project: "p", stage, at: 5 }] }))[0].exec!;
  assert.equal(st("building").state, "running"); assert.equal(st("human").state, "waiting"); assert.equal(st("approved").state, "waiting");
  assert.equal(st("merged").state, "completed"); assert.equal(st("failed").state, "failed"); assert.equal(st("stopped").state, "cancelled");
  assert.equal(st("reviewing").progress!.pct, 40); assert.equal(st("failed").progress, undefined); assert.equal(pipeProgress("merged")!.pct, 100);
});

test("activity text comes only from real data", () => {
  const m = (o: object) => allCards(base({ nodes: [node({ kind: "mission", ...o })] }))[0].exec!.activity;
  assert.equal(m({ status: "needs" }), "Permission prompt waiting");
  assert.equal(m({ status: "working", subs: [sub({})] }), "Edit files");
  assert.equal(m({ status: "working", subs: [] }), "Orchestrating");
  const w = allCards(base({ nodes: [node({ kind: "worker", status: "working", tools: { Bash: 5, Edit: 4 } })] }))[0].exec!;
  assert.equal(w.activity, "9 tool calls · Bash 5, Edit 4"); assert.equal(toolSummary({}), "No tool calls yet");
  const p = allCards(base({ pipelines: [{ id: "p", title: "t", project: "p", stage: "building", at: 1, log: [{ at: 1, text: "x".repeat(200) }] }] }))[0].exec!;
  assert.ok(p.activity.length <= 80 && p.activity.endsWith("…"));
});

test("multi-agent summary, models and elapsed", () => {
  const i = base({ now: 10_000, nodes: [node({ kind: "mission", status: "working", model: "claude-opus-5-5", startedAt: 1000, subs: [sub({ type: "Explore", model: "haiku" }), sub({ type: "coder", status: "done" }), sub({ type: "coder" })] })] });
  const e = allCards(i)[0].exec!;
  assert.deepEqual(e.agents, ["Explore", "coder"]); assert.equal(e.running, 2); assert.equal(e.done, 1); assert.equal(e.models.length, 3);
  assert.equal(elapsed({ ...e, startedAt: 1 }, 125 * 60000 + 1), "02:05"); assert.equal(elapsed({ ...e, startedAt: undefined }, 1), "--:--");
  assert.equal(agentSummary(allCards(i)), "Agents: 1 running · 0 waiting · 0 failed");
});

test("backlog card has owner You and no exec; sent card is queued without a mission", () => {
  const b = (status: "backlog" | "sent") => ({ id: "k", title: "T", notes: "", project: "", assignee: "auto", priority: "P2", status, createdAt: 1, sentAt: 5 });
  const c0 = allCards(base({ backlog: [b("backlog")] }))[0]; assert.equal(c0.owner, "You"); assert.equal(c0.exec, undefined);
  assert.equal(allCards(base({ backlog: [b("sent")] }))[0].exec!.state, "queued");
});

test("shortModel strips vendor, claude- and MoE size", () => {
  assert.equal(shortModel("nv:nvidia/nemotron-3.5-super-vl-120b-a12b"), "nemotron-3.5-super-vl"); assert.equal(shortModel("claude-opus-5-5"), "opus-5-5"); assert.equal(shortModel("openai/gpt-oss-20b"), "gpt-oss-20b");
});

test("work ledger: statuses map to columns, junk rows are skipped, old done rows hide, quiet rows go stale", async () => {
  const { parseWork } = await import("../src/agile.ts");
  const now = Date.parse("2026-10-25T14:00:00Z"), iso = (h: number) => new Date(now - h * 3600000).toISOString();
  const txt = JSON.stringify({ items: [
    { id: "a", title: "Voice brain dump", project: "Gideon", status: "working", updatedAt: iso(1), url: "https://claude.ai/x", model: "opus" },
    { id: "b", title: "Rack plan", project: "Cablepatch AV", status: "needs-you", updatedAt: iso(1) },
    { id: "c", title: "Audit", project: "Gideon", status: "review", updatedAt: iso(1) },
    { id: "d", title: "Old", project: "Gideon", status: "done", updatedAt: iso(100) },
    { id: "e", title: "Quiet", project: "Crossload Manager", status: "working", updatedAt: iso(8) },
    { id: "f", title: "Bad status", status: "whatever", updatedAt: iso(1) }, { title: "no id", status: "working", updatedAt: iso(1) }, null, 5,
    { id: "g", title: "Evil link", status: "working", updatedAt: iso(1), url: "javascript:alert(1)" },
  ] });
  const work = parseWork(txt);
  assert.deepEqual(work.map((w) => w.id), ["a", "b", "c", "d", "e", "g"]);
  assert.equal(work.find((w) => w.id === "g")!.url, undefined);
  const i = base({ now, work });
  assert.deepEqual(col(i, "progress").map((c) => c.id).sort(), ["w:a", "w:e", "w:g"]);
  assert.equal(col(i, "needs")[0].id, "w:b"); assert.equal(col(i, "review")[0].id, "w:c");
  assert.equal(col(i, "done").length, 0);
  const a = col(i, "progress").find((c) => c.id === "w:a")!; assert.equal(a.source, "Claude"); assert.equal(a.exec!.state, "running"); assert.equal(a.url, "https://claude.ai/x"); assert.equal(a.agent, "Claude");
  const e = col(i, "progress").find((c) => c.id === "w:e")!; assert.equal(e.detail, "Stale"); assert.match(e.exec!.activity, /No update/); assert.equal(e.exec!.state, "exited");
  assert.equal(metrics(i).wip, 4); assert.equal(metrics(i).needs, 1);
  assert.deepEqual(parseWork("not json"), []); assert.deepEqual(parseWork(""), []);
});

test("phaseFor separates the v2.0 dashboard statuses", () => {
  assert.equal(phaseFor("backlog", {}), "READY"); assert.equal(phaseFor("backlog", { backlogOwner: true }), "BACKLOG"); assert.equal(phaseFor("backlog", { hint: "deferred" }), "DEFERRED");
  assert.equal(phaseFor("progress", {}), "IN_PROGRESS");
  assert.equal(phaseFor("needs", { hint: "blocked" }), "BLOCKED"); assert.equal(phaseFor("needs", { hint: "needs-you" }), "AWAITING_APPROVAL");
  assert.equal(phaseFor("review", { hint: "review" }), "REVIEW"); assert.equal(phaseFor("review", { hint: "verifying" }), "VERIFICATION"); assert.equal(phaseFor("review", { hint: "reviewing" }), "VERIFICATION");
  assert.equal(phaseFor("done", {}), "COMPLETED"); assert.equal(phaseFor("done", { fail: true }), "FAILED"); assert.equal(phaseFor("done", { cancelled: true }), "CANCELLED");
});
test("deriveBoard sets the phase on every card, including pipeline cards", () => {
  const cols = deriveBoard(base({ nodes: [node({})], pipelines: [{ id: "p", title: "P", project: "p", stage: "reviewing", at: 1 } as Input["pipelines"][number], { id: "q", title: "Q", project: "p", stage: "failed", at: 1 } as Input["pipelines"][number]] }));
  const all = cols.flatMap((c) => c.cards);
  assert.ok(all.length >= 3); for (const c of all) assert.ok(c.phase, c.id);
  assert.equal(all.find((c) => c.id === "n:n1")!.phase, "IN_PROGRESS"); assert.equal(all.find((c) => c.id === "p:p")!.phase, "VERIFICATION"); assert.equal(all.find((c) => c.id === "p:q")!.phase, "FAILED");
});

test("work ledger: a live row with no update for 2 days leaves the board; one 1 day old stays as stale", () => {
  const now = 10 * 86400000;
  const w = (id: string, at: number) => ({ id, title: id, project: "P", status: "working", agent: "Claude", model: "", at });
  const cards = deriveBoard(base({ now, work: [w("old", now - 2 * 86400000 - 1), w("recent", now - 86400000)] })).flatMap((c: any) => c.cards ?? []);
  assert.deepEqual(cards.map((c: any) => c.title), ["recent"]);
});

test("prototype-key statuses and stages are unknown, not columns", () => {
  assert.deepEqual(parseWork(JSON.stringify({ items: [{ id: "1", title: "t", status: "constructor", updatedAt: 1 }, { id: "2", title: "t", status: "toString", updatedAt: 1 }] })), []);
  const i = base({ pipelines: [{ id: "p", title: "x", project: "p", stage: "constructor", at: 1 } as any] });
  assert.equal(deriveBoard(i).flatMap((c) => c.cards).length, 0);
});
