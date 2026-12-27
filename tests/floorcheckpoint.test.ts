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

// ---- floorRestore on a real throwaway git repository ----
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { floorRestore, restoreRunnerFor, type Invoke as Inv } from "../src/floorcheckpoint.ts";
import { list } from "../src/wscheckpoint.ts";
type RunRow = Parameters<Parameters<typeof floorCheckpoint>[1]>[1]; // the run-log row, without importing the Tauri module

function repoWithCheckpoint() {
  const repo = mkdtempSync(join(tmpdir(), "gideon-restore-"));
  const g = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: repo, encoding: "utf8" });
  g("init", "-q"); mkdirSync(join(repo, ".paddock")); writeFileSync(join(repo, ".paddock", ".gitignore"), "*\n"); // as in the app: the throwaway index must not be snapshotted
  writeFileSync(join(repo, "a.txt"), "one"); g("add", "a.txt"); g("commit", "-qm", "c1");
  const calls: string[] = [];
  const inv: Inv = async (cmd, a) => {
    calls.push(cmd);
    const args = a.args as string[], env = { ...process.env, ...(a.index ? { GIT_INDEX_FILE: String(a.index) } : {}) };
    try { return { code: 0, stdout: execFileSync("git", args, { cwd: String(a.cwd), env, encoding: "utf8" }), stderr: "" }; }
    catch (e) { const x = e as { status?: number; stderr?: string }; return { code: x.status ?? 1, stdout: "", stderr: String(x.stderr ?? e) }; }
  };
  const rows: RunRow[] = [];
  const append = async (_r: string, row: RunRow) => { rows.push(row); };
  return { repo, inv, rows, append, calls, done: () => rmSync(repo, { recursive: true, force: true }) };
}

test("restore puts the files back after a yes, saves the uncaptured work first, logs start and done, and sends the restore steps to git_restore", async () => {
  const t = repoWithCheckpoint();
  try {
    await floorCheckpoint(t.inv, t.append, t.repo, t.repo, "try1", "baseline");
    writeFileSync(join(t.repo, "a.txt"), "two"); writeFileSync(join(t.repo, "b.txt"), "new");
    let text = "";
    const r = await floorRestore(t.inv, t.append, { pick: async (c) => c[0], confirm: async (s) => { text = s; return true; } }, t.repo, t.repo, "try1");
    assert.equal(r.ok, true, r.message);
    assert.equal(readFileSync(join(t.repo, "a.txt"), "utf8"), "one");
    assert.equal(existsSync(join(t.repo, "b.txt")), false);
    assert.match(text, /2 file\(s\) change.*a\.txt.*b\.txt.*pre-restore/s);
    const kinds = (await list(restoreRunnerFor(t.inv, t.repo, indexFile(t.repo, "try1")), "try1")).map((c) => c.kind);
    assert.deepEqual(kinds, ["baseline", "pre-restore"]);
    assert.deepEqual(t.rows.filter((x) => x.task === "floor-try1").map((x) => `${x.kind}:${x.type}`), ["event:checkpoint.captured", "effect_start:checkpoint.restore", "event:checkpoint.restored", "effect_done:checkpoint.restore"]);
    assert.equal(t.rows.find((x) => x.kind === "effect_start")!.destructive, true);
    assert.ok(t.calls.includes("git_restore"));
  } finally { t.done(); }
});

test("a no changes nothing and writes no effect rows; no checkpoints and a cancelled pick are plain answers", async () => {
  const t = repoWithCheckpoint();
  try {
    const none = await floorRestore(t.inv, t.append, { pick: async (c) => c[0], confirm: async () => true }, t.repo, t.repo, "try1");
    assert.deepEqual([none.ok, none.message], [false, "This floor has no checkpoints yet."]);
    await floorCheckpoint(t.inv, t.append, t.repo, t.repo, "try1", "baseline");
    writeFileSync(join(t.repo, "a.txt"), "two");
    const before = t.rows.length;
    assert.equal((await floorRestore(t.inv, t.append, { pick: async (c) => c[0], confirm: async () => false }, t.repo, t.repo, "try1")).ok, false);
    assert.equal((await floorRestore(t.inv, t.append, { pick: async () => null, confirm: async () => true }, t.repo, t.repo, "try1")).ok, false);
    assert.equal(readFileSync(join(t.repo, "a.txt"), "utf8"), "two");
    assert.equal(t.rows.length, before);
  } finally { t.done(); }
});

test("a restore that fails is logged as failed (the effect is closed) and the floor is rolled back", async () => {
  const t = repoWithCheckpoint();
  try {
    await floorCheckpoint(t.inv, t.append, t.repo, t.repo, "try1", "baseline");
    writeFileSync(join(t.repo, "a.txt"), "two");
    const bad: Inv = async (cmd, a) => (cmd === "git_restore" && (a.args as string[])[0] === "clean") ? { code: 1, stdout: "", stderr: "clean blew up" } : t.inv(cmd, a);
    const r = await floorRestore(bad, t.append, { pick: async (c) => c[0], confirm: async () => true }, t.repo, t.repo, "try1");
    assert.equal(r.ok, false);
    assert.match(r.message, /clean blew up/);
    const done = t.rows.filter((x) => x.kind === "effect_done").pop()!;
    assert.match(String(done.payload?.result), /^failed:/);
    assert.equal(readFileSync(join(t.repo, "a.txt"), "utf8"), "two");
  } finally { t.done(); }
});
