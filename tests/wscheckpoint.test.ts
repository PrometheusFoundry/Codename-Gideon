import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { capture, list, diff, restore, type Git } from "../src/wscheckpoint.ts";

const run = promisify(execFile);
function repo() {
  const dir = mkdtempSync(join(tmpdir(), "gideon-cp-"));
  const idx = join(mkdtempSync(join(tmpdir(), "gideon-idx-")), "index");
  const git: Git = async (args, env) => (await run("git", args, { cwd: dir, env: { ...process.env, ...env }, maxBuffer: 1 << 26 })).stdout;
  return { dir, idx, git };
}
async function init(r: ReturnType<typeof repo>) {
  await r.git(["init", "-q", "-b", "main"]);
  await r.git(["config", "core.autocrlf", "false"]); await r.git(["config", "user.email", "t@t"]); await r.git(["config", "user.name", "t"]);
  writeFileSync(join(r.dir, "a.txt"), "one\n"); writeFileSync(join(r.dir, ".gitignore"), "ignored.txt\n");
  await r.git(["add", "."]); await r.git(["commit", "-q", "-m", "init"]);
}

test("capture, change, restore returns the same tree and leaves the branch alone", async () => {
  const r = repo(); await init(r);
  const head = (await r.git(["rev-parse", "HEAD"])).trim();
  const reflog = await r.git(["reflog"]);
  writeFileSync(join(r.dir, "new.txt"), "untracked\n");
  writeFileSync(join(r.dir, "ignored.txt"), "secret\n");
  mkdirSync(join(r.dir, ".gea")); writeFileSync(join(r.dir, ".gea", "e.json"), "{}");
  const { checkpoint, event } = await capture(r.git, { task: "t1", kind: "baseline", tmpIndex: r.idx });
  assert.equal(event.type, "checkpoint.captured");
  assert.equal(checkpoint.n, 1);
  assert.match(await r.git(["ls-tree", "-r", "--name-only", checkpoint.tree]), /new\.txt/);
  assert.doesNotMatch(await r.git(["ls-tree", "-r", "--name-only", checkpoint.tree]), /ignored|\.gea/);
  assert.equal((await r.git(["rev-parse", "HEAD"])).trim(), head);
  assert.equal(await r.git(["reflog"]), reflog);
  assert.equal((await r.git(["status", "--porcelain"])).includes("a.txt"), false);
  // change after capture, capture again so the change is saved, then restore the baseline
  writeFileSync(join(r.dir, "a.txt"), "two\n"); rmSync(join(r.dir, "new.txt")); writeFileSync(join(r.dir, "extra.txt"), "x");
  const exec = await capture(r.git, { task: "t1", kind: "execution", tmpIndex: r.idx });
  assert.equal(exec.checkpoint.n, 2);
  assert.deepEqual((await diff(r.git, checkpoint, r.idx)).sort(), ["a.txt", "extra.txt", "new.txt"]);
  const ev = await restore(r.git, r.dir, checkpoint, { tmpIndex: r.idx });
  assert.equal(ev.type, "checkpoint.restored");
  assert.equal(readFileSync(join(r.dir, "a.txt"), "utf8"), "one\n");
  assert.equal(readFileSync(join(r.dir, "new.txt"), "utf8"), "untracked\n");
  assert.equal(existsSync(join(r.dir, "extra.txt")), false);
  assert.equal(readFileSync(join(r.dir, "ignored.txt"), "utf8"), "secret\n");
  assert.equal(existsSync(join(r.dir, ".gea", "e.json")), true);
  assert.equal((await capture(r.git, { task: "other", kind: "baseline", tmpIndex: r.idx })).checkpoint.tree, checkpoint.tree);
  assert.equal((await r.git(["rev-parse", "HEAD"])).trim(), head);
  assert.deepEqual((await list(r.git, "t1")).map((c) => c.kind), ["baseline", "execution"]);
});

test("restore refuses changes no checkpoint holds unless approved", async () => {
  const r = repo(); await init(r);
  const { checkpoint } = await capture(r.git, { task: "t2", kind: "baseline", tmpIndex: r.idx });
  writeFileSync(join(r.dir, "a.txt"), "unsaved\n");
  await assert.rejects(restore(r.git, r.dir, checkpoint, { tmpIndex: r.idx }), /changed since the last checkpoint/);
  assert.equal(readFileSync(join(r.dir, "a.txt"), "utf8"), "unsaved\n");
  await restore(r.git, r.dir, checkpoint, { tmpIndex: r.idx, approvedDirty: true });
  assert.equal(readFileSync(join(r.dir, "a.txt"), "utf8"), "one\n");
});

test("two restores cannot run on one floor at once", async () => {
  const r = repo(); await init(r);
  const { checkpoint } = await capture(r.git, { task: "t3", kind: "baseline", tmpIndex: r.idx });
  const settled = await Promise.allSettled([restore(r.git, r.dir, checkpoint, { tmpIndex: r.idx }), restore(r.git, r.dir, checkpoint, { tmpIndex: r.idx + "2" })]);
  assert.equal(settled.filter((s) => s.status === "rejected" && /another restore/.test(String(s.reason))).length, 1);
});

test("size cap fails loudly and bad ids and kinds are refused", async () => {
  const r = repo(); await init(r);
  await assert.rejects(capture(r.git, { task: "t4", kind: "baseline", tmpIndex: r.idx, maxFiles: 1 }), /over the cap/);
  assert.deepEqual(await list(r.git, "t4"), []);
  await assert.rejects(capture(r.git, { task: "../x", kind: "baseline", tmpIndex: r.idx }), /unsafe task id/);
  await assert.rejects(capture(r.git, { task: "t4", kind: "bogus" as never, tmpIndex: r.idx }), /unknown kind/);
});
