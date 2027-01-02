import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-ignore plain .mjs library
import { DEFAULT_SCHEDULE, acquireLock, addRepo, chooseModel, classifyFiles, clean, criticalFlags, dueState, insertAnalysis, releaseLock, removeRepo, renderReport, slotKey, slots, updateDecision, validateRegistry } from "../scripts/refwatchlib.mjs";

const FAKE = "gh" + "p_" + "abcdefghijklmnopqrstuvwxyz1234567890"; // built at run time so no token-shaped literal sits in the repo
const SUN_0200 = new Date(2027, 0, 3, 2, 0, 0); // Sunday 3 Jan 2027, local time
test("registry: valid names only, no duplicates, add and remove without touching the scheduler", () => {
  assert.equal(validateRegistry({ repos: [{ name: "a/b" }, { name: "A/B" }] }).ok, false, "duplicate, case-insensitive");
  assert.equal(validateRegistry({ repos: [{ name: "not a repo" }] }).ok, false);
  assert.equal(validateRegistry({ repos: [{ name: "a/b" }, "c/d"] }).ok, true);
  let r = addRepo({ repos: [{ name: "a/b" }] }, "A/B"); assert.equal(r.repos.length, 1);
  r = addRepo(r, "c/d", "x"); assert.equal(r.repos.length, 2);
  assert.throws(() => addRepo(r, "../etc/passwd"));
  assert.equal(removeRepo(r, "C/D").repos.length, 1);
});
test("schedule: Sunday 02:00 local; the slot survives restarts by key", () => {
  const s = slots(new Date(2027, 0, 3, 9, 30));
  assert.equal(slotKey(s.latest), "2027-01-03"); assert.equal(slotKey(s.next), "2027-01-10");
  assert.equal(slotKey(slots(new Date(2027, 0, 2, 12)).latest), "2026-12-27", "Saturday belongs to the previous Sunday");
  assert.equal(slotKey(slots(new Date(2027, 0, 3, 1, 59)).latest), "2026-12-27", "before 02:00 the slot has not come yet");
});
test("dueState: due, missed, not-due, running; a slot runs once", () => {
  const key = "2027-01-03";
  assert.equal(dueState(new Date(2027, 0, 3, 2, 10), { doneSlots: [] }).state, "due");
  const m = dueState(new Date(2027, 0, 3, 9, 0), { doneSlots: [] }); assert.equal(m.state, "missed"); assert.ok(m.lateMinutes >= 420);
  assert.equal(dueState(new Date(2027, 0, 3, 9, 0), { doneSlots: [key] }).state, "not-due");
  assert.equal(dueState(new Date(2027, 0, 3, 2, 10), { doneSlots: [] }, DEFAULT_SCHEDULE, true).state, "running");
  assert.equal(dueState(new Date(2027, 0, 5, 9, 0), { doneSlots: [key] }).state, "not-due", "midweek after a finished run");
  assert.equal(dueState(new Date(2027, 0, 5, 9, 0), { doneSlots: [] }).state, "missed", "a week whose run never happened is caught up once");
});
test("updateDecision: never touches local changes, only fast-forwards", () => {
  assert.equal(updateDecision({ exists: false }).action, "clone");
  assert.equal(updateDecision({ exists: true, dirty: true }).action, "skip");
  assert.equal(updateDecision({ exists: true, detached: true }).action, "skip");
  assert.equal(updateDecision({ exists: true, branch: "x", defaultBranch: "main" }).action, "skip");
  assert.equal(updateDecision({ exists: true, branch: "main", defaultBranch: "main", ahead: 2, behind: 0 }).action, "skip");
  assert.equal(updateDecision({ exists: true, branch: "main", defaultBranch: "main", ahead: 0, behind: 0 }).action, "none");
  assert.equal(updateDecision({ exists: true, branch: "main", defaultBranch: "main", ahead: 0, behind: 3 }).action, "fast-forward");
});
test("model choice: Sonnet unless a concrete critical flag exists", () => {
  assert.equal(chooseModel([{ name: "a/b", critical: [] }]).model, "sonnet");
  const flags = criticalFlags({ rewritten: true, by: {}, commits: 1 });
  assert.equal(chooseModel([{ name: "a/b", critical: flags }]).model, "opus");
  assert.ok(criticalFlags({ by: { "hook-or-install": ["x.sh"], manifest: ["package.json"] } }).length === 1);
  assert.deepEqual(criticalFlags({ by: {}, commits: 5 }), []);
  assert.deepEqual(Object.keys(classifyFiles(["package.json", ".github/workflows/a.yml", "LICENSE", "roles/x.md", "src/a.py"])).sort(), ["agent-definition", "license", "manifest", "workflow"]);
});
test("upstream text is cleaned: no control or bidi characters, secrets masked, markup removed from the report", () => {
  assert.equal(clean("a\u202eb\u0007c"), "a b c");
  assert.ok(!clean("token " + FAKE).includes("gh" + "p_"));
  const run = { slot: "2027-01-03", scheduledFor: "x", startedAt: "y", repos: [{ name: "a/b", status: "ok", prev: "aaaa", cur: "bbbb", commits: 1, subjects: ["[click](http://evil) | <b>x</b> " + "sk" + "-ant-" + "abcdefghijklmnop"], by: {}, critical: [], dependency: [] }], model: { model: "sonnet", reason: "routine update" } };
  const md = renderReport(run);
  assert.ok(!md.includes("http://evil") && !md.includes("<b>") && !md.includes("sk" + "-ant-"));
  for (let i = 1; i <= 12; i++) assert.match(md, new RegExp(`## ${i}\\. `), `section ${i}`);
  assert.match(md, /## Executive summary/);
  assert.match(insertAnalysis(md, "Looks fine.\u202e", "sonnet"), /Looks fine\./);
});
test("lock: a second run is refused, a stale lock is replaced", () => {
  const d = mkdtempSync(join(tmpdir(), "rw-")), p = join(d, "run.lock");
  assert.equal(acquireLock(p), true); assert.equal(acquireLock(p), false); releaseLock(p);
  writeFileSync(p, JSON.stringify({ pid: 1, at: Date.now() - 7 * 3600 * 1000 })); assert.equal(acquireLock(p), true, "stale after 6 hours");
  releaseLock(p); writeFileSync(p, "garbage"); assert.equal(acquireLock(p), true, "unreadable lock is replaced");
});

// End to end with local repositories standing in for GitHub: clone, update, dirty clone left alone, failure isolation, no duplicate run.
const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } }).trim();
test("refwatch end to end on local repositories", () => {
  const d = mkdtempSync(join(tmpdir(), "rw-e2e-")), base = join(d, "remote") + "/";
  const mk = (name: string) => { const w = join(d, "work-" + name.replace("/", "-")); mkdirSync(w, { recursive: true }); git(w, "init", "-q", "-b", "main"); writeFileSync(join(w, "README.md"), "one"); git(w, "add", "."); git(w, "commit", "-qm", "first"); const bare = join(base, name + ".git"); mkdirSync(join(base, name.split("/")[0]), { recursive: true }); git(d, "clone", "-q", "--bare", w, bare); return w; };
  const wa = mk("own/alpha"); mk("own/beta");
  const reg = join(d, "registry.json"); writeFileSync(reg, JSON.stringify({ version: 1, repos: [{ name: "own/alpha" }, { name: "own/beta" }, { name: "own/missing" }] }));
  const env = { ...process.env, GIDEON_REFWATCH_DIR: join(d, "state"), GIDEON_REFERENCE_DIR: join(d, "ref"), GIDEON_REFWATCH_REGISTRY: reg, GIDEON_REFWATCH_REPORTS: join(d, "weekly"), GIDEON_REFWATCH_REMOTE_BASE: "file://" + base, GIT_TERMINAL_PROMPT: "0" };
  const cli = (...a: string[]) => spawnSync(process.execPath, ["scripts/refwatch.mjs", ...a], { env, encoding: "utf8" });
  let r = cli("run", "--force", "--no-api");
  assert.equal(r.status, 1, r.stdout + r.stderr); // one repository is missing: the run finishes, reports it, and exits 1
  assert.match(r.stdout, /own\/alpha: ok/); assert.match(r.stdout, /own\/missing: failed/);
  const st = JSON.parse(cli("status", "--json").stdout);
  assert.equal(st.current.repos.find((x: any) => x.name === "own/missing").status, "failed");
  assert.equal(st.lastSuccessAt, null, "a run with a failure is never marked a success");
  assert.ok(existsSync(join(d, "ref", "own", "alpha", ".git")));
  assert.match(git(join(d, "ref", "own", "alpha"), "config", "remote.origin.pushurl"), /DISABLED/);
  // upstream moves: a new commit with a manifest change
  writeFileSync(join(wa, "package.json"), "{}"); writeFileSync(join(wa, "a.txt"), "+ token " + FAKE + "\n"); git(wa, "add", "."); git(wa, "commit", "-qm", "add manifest"); git(wa, "push", "-q", join(base, "own/alpha.git"), "main");
  r = cli("run", "--force", "--no-api");
  assert.match(r.stdout, /own\/alpha: ok \(1 commits\)/, r.stdout + r.stderr);
  const rep = readFileSync(join(d, "weekly", readdirOne(join(d, "weekly"))), "utf8");
  assert.match(rep, /own\/alpha: 1 commit/); assert.match(rep, /secret-shaped text in added lines/); assert.ok(!rep.includes("gh" + "p_"));
  assert.match(rep, /package\.json: \+1 -0 lines/);
  const p = JSON.parse(cli("prompt", "--json").stdout); assert.equal(p.pending, true); assert.equal(p.model, "opus", "a secret-shaped string in upstream changes is a concrete reason for the stronger model"); assert.match(p.reason, /secret-shaped/);
  const an = spawnSync(process.execPath, ["scripts/refwatch.mjs", "annotate", "--stdin", "--model", "sonnet"], { env, encoding: "utf8", input: "Alpha added a manifest.\u202e" });
  assert.equal(an.status, 0, an.stderr); assert.match(readFileSync(join(d, "weekly", readdirOne(join(d, "weekly"))), "utf8"), /Alpha added a manifest\./);
  assert.equal(JSON.parse(cli("prompt", "--json").stdout).pending, false);
  // a dirty clone is never overwritten
  writeFileSync(join(d, "ref", "own", "alpha", "README.md"), "local edit");
  writeFileSync(join(wa, "b.txt"), "x"); git(wa, "add", "."); git(wa, "commit", "-qm", "second"); git(wa, "push", "-q", join(base, "own/alpha.git"), "main");
  r = cli("run", "--force", "--no-api");
  assert.match(r.stdout, /own\/alpha: skipped/, r.stdout);
  assert.equal(readFileSync(join(d, "ref", "own", "alpha", "README.md"), "utf8"), "local edit");
});
function readdirOne(dir: string): string { return readdirSync(dir).find((f: string) => f.endsWith("weekly-maintenance.md"))!; }
