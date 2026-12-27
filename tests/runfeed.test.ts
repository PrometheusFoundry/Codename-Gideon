import { test } from "node:test";
import assert from "node:assert/strict";
import { describeRow, readFeed, missionRow, type FeedRow, type Tail } from "../src/runfeed.ts";

const row = (o: Partial<FeedRow> = {}): FeedRow => ({ seq: 0, ts: "2026-12-27T00:00:01.000Z", kind: "event", task: "t", id: "", type: "floor.created", payload: { branch: "floor/x" }, destructive: false, ...o });
const tail = (rows: FeedRow[], o: Partial<Tail> = {}): Tail => ({ total: rows.length, chainOk: true, error: null, rows, ...o });

test("rows read as plain sentences; unknown types show their name", () => {
  assert.equal(describeRow(row()).text, "Floor created (floor/x)");
  assert.equal(describeRow(row({ kind: "effect_start", type: "floor.land" })).text, "Landing a floor (floor/x) started");
  assert.deepEqual(describeRow(row({ kind: "effect_done", type: "floor.land", payload: { branch: "floor/x", result: "reviewed-by-user" } })), { text: "Landing a floor (floor/x) finished: reviewed-by-user", tone: "warn" });
  assert.equal(describeRow(row({ type: "weird.thing", payload: null })).text, "weird.thing");
  assert.equal(describeRow(row({ type: "checkpoint.failed", payload: { error: "slow" } })).tone, "error");
});

test("mission events keep their own text and tone", () => {
  assert.deepEqual(describeRow(row({ type: "mission.error", payload: { text: "coder crashed" } })), { text: "coder crashed", tone: "error" });
  const r = missionRow("n1", "x".repeat(500), "info");
  assert.equal(r.type, "mission.note");
  assert.equal(r.task, "node-n1");
  assert.equal((r.payload!.text as string).length, 240);
});

test("two repos merge newest first, the same folder counts once, a damaged log is a problem and shows no rows", async () => {
  const calls: string[] = [];
  const logs: Record<string, Tail | Error> = {
    "C:/a": tail([row({ seq: 0, ts: "2026-12-27T00:00:01.000Z" }), row({ seq: 1, ts: "2026-12-27T00:00:05.000Z", type: "mission.note", payload: { text: "hi" } })]),
    "C:/b": tail([row({ ts: "2026-12-27T00:00:03.000Z" })]),
    "C:/bad": tail([], { total: 4, chainOk: false, error: "row 2: hash mismatch (row was edited)" }),
    "C:/gone": new Error("denied"),
  };
  const inv = async (_c: string, a: Record<string, unknown>) => { calls.push(a.repo as string); const v = logs[a.repo as string]; if (v instanceof Error) throw v; return v; };
  const f = await readFeed(inv, ["C:/a", "c:\\a\\", "C:/b", "C:/bad", "C:/gone", ""]);
  assert.deepEqual(calls, ["C:/a", "C:/b", "C:/bad", "C:/gone"]);
  assert.deepEqual(f.lines.map((l) => l.ts.slice(17, 19)), ["05", "03", "01"]);
  assert.equal(f.problems.length, 2);
  assert.match(f.problems[0].why, /hash mismatch/);
  assert.match(f.problems[1].why, /could not read it/);
  assert.equal(f.total, 7);
});
