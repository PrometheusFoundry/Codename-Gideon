import { test } from "node:test";
import assert from "node:assert/strict";
import { safeTask, indexFile, runnerFor, floorCheckpoint } from "../src/floorcheckpoint.ts";

test("safeTask turns any floor name into a task id the checkpoint code accepts", () => {
  const SAFE = /^(?!.*\.\.)(?!.*\.$)(?!.*\.lock$)(?!(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$))[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/i;
  for (const n of ["experiment", "_try", ".hidden", "con", "NUL.txt", "a..b", "x.lock", "ends.", "-dash", "x".repeat(100), "sp ace", "", "---", "ünï"]) assert.match(safeTask(n), SAFE, n);
  assert.equal(safeTask("experiment"), "experiment");
  const names = ["_try", "try", "a.", "a", "x".repeat(70) + "1", "x".repeat(70) + "2"];
  assert.equal(new Set(names.map(safeTask)).size, names.length, "names that clean up alike still get different ids");
  assert.equal(safeTask("_try"), safeTask("_try"));
});

test("the index file is passed to git only for calls that set GIT_INDEX_FILE, and a failing git is an error", async () => {
  const seen: unknown[] = [];
  const inv = async (_c: string, a: Record<string, unknown>) => { seen.push(a); return a.args && (a.args as string[])[0] === "boom" ? { code: 1, stdout: "", stderr: "bad" } : { code: 0, stdout: "ok", stderr: "" }; };
  const run = runnerFor(inv, "C:/r/.paddock/floors/x", indexFile("C:/r", "x"));
  assert.equal(await run(["write-tree"], { GIT_INDEX_FILE: "ignored" }), "ok");
  assert.equal(await run(["rev-parse", "-q", "--verify", "HEAD"]), "ok");
  assert.deepEqual(seen.map((s) => (s as { index: unknown }).index), ["C:/r/.paddock/gideon-index-x", null]);
  await assert.rejects(run(["boom"]), /git boom failed: bad/);
});

test("a failed capture is logged as checkpoint.failed and never throws", async () => {
  const rows: unknown[] = [];
  const inv = async () => ({ code: 1, stdout: "", stderr: "no git" });
  await floorCheckpoint(inv, async (_r, row) => { rows.push(row); }, "C:/r", "C:/r/.paddock/floors/x", "x", "baseline");
  assert.equal(rows.length, 1);
  assert.equal((rows[0] as { type: string }).type, "checkpoint.failed");
  assert.match(JSON.stringify(rows[0]), /no git/);
});
