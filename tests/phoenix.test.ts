import { test } from "node:test";
import assert from "node:assert/strict";
import { phoenixScan, describe, closeRow, notice, type Open, type Scan } from "../src/phoenix.ts";

const open = (o: Partial<Open> = {}): Open => ({ task: "floor-x", id: "land-floor-x-1", type: "floor.land", destructive: true, action: "needs-review", ts: "2026-12-27T00:00:00.000Z", payload: { branch: "floor/x" }, ...o });
const scan = (s: Partial<Scan> = {}): Scan => ({ rows: 3, chainOk: true, error: null, interrupted: [open()], ...s });

test("the scan reports only repos with something to review, once each, and reports an unreadable one", async () => {
  const seen: string[] = [];
  const inv = async (cmd: string, a: Record<string, unknown>) => {
    assert.equal(cmd, "runlog_scan");
    seen.push(String(a.repo));
    if (a.repo === "bad") throw new Error("denied");
    return a.repo === "clean" ? scan({ interrupted: [] }) : scan();
  };
  const found = await phoenixScan(inv, ["A", "clean", "A", "bad", ""]);
  assert.deepEqual(seen, ["A", "clean", "bad"]);
  assert.deepEqual(found.map((f) => f.repo), ["A", "bad"], "an unreadable log is listed, not hidden");
});

test("a damaged chain is reported even with no open actions", async () => {
  const found = await phoenixScan(async () => scan({ chainOk: false, error: "row 2: hash mismatch (row was edited)", interrupted: [] }), ["R"]);
  assert.equal(found.length, 1);
  assert.match(notice(found)!, /cannot be trusted.*hash mismatch.*will not add rows/s);
});

test("describing an action says what it was and that a destructive one is never retried by the app", () => {
  assert.match(describe(open()), /Landing a floor.*floor\/x.*will not retry/);
  assert.match(describe(open({ type: "floor.discard" })), /Discarding a floor/);
  assert.match(describe(open({ type: "lint", destructive: false, payload: null, ts: "" })), /type lint.*unknown time.*does not change files/);
});

test("closing writes one effect_done with the same task, id and type, and nothing else", () => {
  assert.deepEqual(closeRow(open()), { kind: "effect_done", task: "floor-x", id: "land-floor-x-1", type: "floor.land", payload: { result: "reviewed-by-user" } });
});

test("no notice when clean; counts actions and names the next step otherwise", () => {
  assert.equal(notice([]), null);
  assert.match(notice([{ repo: "R", scan: scan({ interrupted: [open(), open({ id: "b" })] }) }])!, /^2 actions did not finish.*Review interrupted actions/s);
  assert.match(notice([{ repo: "R", scan: scan() }])!, /^1 action did not finish/);
});

test("an action that began after the app started is running now, not interrupted", async () => {
  const mixed = scan({ interrupted: [open({ id: "old", ts: "2026-12-27T00:00:00.000Z" }), open({ id: "live", ts: "2026-12-27T09:00:00.000Z" })] });
  const found = await phoenixScan(async () => mixed, ["R"], "2026-12-27T08:00:00.000Z");
  assert.deepEqual(found[0].scan.interrupted.map((o) => o.id), ["old"]);
  assert.deepEqual(await phoenixScan(async () => scan({ interrupted: [open({ ts: "2026-12-27T09:00:00.000Z" })] }), ["R"], "2026-12-27T08:00:00.000Z"), []);
});

test("an unreadable log is reported, not hidden, and the same folder written two ways is scanned once", async () => {
  const seen: string[] = [];
  const found = await phoenixScan(async (_c, a) => { seen.push(String(a.repo)); throw new Error("access denied"); }, ["C:\\Proj\\app", "c:/proj/app/", "D:/other"]);
  assert.deepEqual(seen, ["C:\\Proj\\app", "D:/other"]);
  assert.equal(found.length, 2);
  assert.match(notice(found)!, /cannot be trusted \(could not read it: Error: access denied\)/);
});
