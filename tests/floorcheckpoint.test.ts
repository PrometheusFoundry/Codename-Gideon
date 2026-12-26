import { test } from "node:test";
import assert from "node:assert/strict";
import { safeTask, indexFile, runnerFor } from "../src/floorcheckpoint.ts";

test("safeTask turns any floor name into a task id the checkpoint code accepts", () => {
  const SAFE = /^(?!.*\.\.)(?!.*\.$)(?!.*\.lock$)(?!(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$))[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/i;
  for (const n of ["experiment", "_try", ".hidden", "con", "NUL.txt", "a..b", "x.lock", "ends.", "-dash", "x".repeat(100), "sp ace", "", "---", "ünï"]) assert.match(safeTask(n), SAFE, n);
  assert.equal(safeTask("experiment"), "experiment");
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
