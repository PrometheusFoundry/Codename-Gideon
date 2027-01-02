#!/usr/bin/env node
// Weekly upkeep of the reference repositories (registry: docs/research/chiefgyk3d/registry.json).
//   node scripts/refwatch.mjs status [--json]          schedule, next run, last run, per-repository state
//   node scripts/refwatch.mjs run [--force] [--no-api] [--only owner/name]   check, update clones, write the weekly report
//   node scripts/refwatch.mjs prompt --json            the read-only analysis prompt and the model to use (Sonnet, Opus only on a concrete flag)
//   node scripts/refwatch.mjs annotate --stdin [--model sonnet]   insert the model's analysis into the report
//   node scripts/refwatch.mjs registry list|add <owner/name> [area]|remove <owner/name>
// Safety: clones live OUTSIDE the Gideon tree (GIDEON_REFERENCE_DIR, default ~/.paddock/reference/<owner>/<name>); updates are fast-forward only on a
// clean clone; a dirty or diverged clone is left alone and reported; push is disabled on every clone; one run at a time; nothing here calls a model.
// Exit: 0 ok, 1 some repository failed or was skipped, 2 usage or already running.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { scanLine } from "./secscan.mjs";
import { DEFAULT_SCHEDULE, acquireLock, addRepo, analysisPrompt, chooseModel, classifyFiles, criticalFlags, dirName, dueState, insertAnalysis, lockIsFresh, md, releaseLock, removeRepo, renderReport, slotKey, updateDecision, validateRegistry } from "./refwatchlib.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const home = process.env.GIDEON_REFWATCH_DIR || join(homedir(), ".paddock", "refwatch");
const refDir = process.env.GIDEON_REFERENCE_DIR || join(homedir(), ".paddock", "reference");
const regPath = process.env.GIDEON_REFWATCH_REGISTRY || join(root, "docs", "research", "chiefgyk3d", "registry.json");
const weeklyDir = process.env.GIDEON_REFWATCH_REPORTS || join(root, "docs", "research", "chiefgyk3d", "weekly");
const statePath = join(home, "state.json"), lockPath = join(home, "run.lock");
const remoteBase = process.env.GIDEON_REFWATCH_REMOTE_BASE || "https://github.com/"; // tests point this at local repositories
const MAX_RETRY_ATTEMPTS = 3, RETRY_AFTER_MS = 6 * 3600 * 1000;

const readJson = (p, d) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return d; } };
const writeJson = (p, o) => { mkdirSync(dirname(p), { recursive: true }); const t = p + ".tmp"; writeFileSync(t, JSON.stringify(o, null, 2)); renameSync(t, p); };
const git = (args, cwd, max = 1 << 26) => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: max, timeout: 180000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" }, stdio: ["ignore", "pipe", "pipe"] }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function retry(fn, tries = 3, base = 2000) { let last; for (let i = 0; i < tries; i++) { try { return fn(); } catch (e) { last = e; if (i < tries - 1) await sleep(base * 2 ** i); } } throw last; }
const loadState = () => readJson(statePath, { doneSlots: [], history: [], current: null });
const loadRegistry = () => readJson(regPath, { version: 1, repos: [] });

async function api(path) {
  const r = await fetch(`https://api.github.com/${path}`, { headers: { accept: "application/vnd.github+json", "user-agent": "gideon-refwatch" }, signal: AbortSignal.timeout(8000) });
  if (r.status === 404 || r.status === 403 || r.status === 451) return { status: r.status };
  if (!r.ok) throw new Error(`GitHub API ${r.status}`);
  return { status: 200, data: await r.json() };
}

function secretKindsInDiff(diff) {
  const kinds = []; let file = "";
  for (const l of diff.split("\n")) {
    if (l.startsWith("+++ b/")) file = l.slice(6);
    else if (l.startsWith("+") && !l.startsWith("+++")) for (const f of scanLine(`upstream/${file}`, l.slice(1))) if (f.kind.startsWith("secret:")) kinds.push(f.kind);
  }
  return kinds;
}

async function processRepo(repo, opts) {
  const dir = join(refDir, repo.name.split("/")[0], dirName(repo.name)), res = { name: repo.name, area: repo.area, status: "ok", prev: null, cur: null, commits: 0, subjects: [], by: {}, critical: [], dependency: [], releases: [], advisories: 0, notes: [], secretKinds: [] };
  try {
    if (!existsSync(join(dir, ".git"))) {
      mkdirSync(dirname(dir), { recursive: true });
      await retry(() => git(["clone", "--quiet", `${remoteBase}${repo.name}.git`, dir], dirname(dir)));
      git(["config", "remote.origin.pushurl", "DISABLED-reference-clone-never-pushes"], dir);
      res.cur = git(["rev-parse", "HEAD"], dir); res.notes.push("first clone"); res.status = "ok";
      res.commits = 0; // nothing to compare yet
    } else {
      git(["config", "remote.origin.pushurl", "DISABLED-reference-clone-never-pushes"], dir);
      const prev = git(["rev-parse", "HEAD"], dir); res.prev = prev;
      const tagsBefore = new Set(git(["tag"], dir).split("\n").filter(Boolean));
      await retry(() => git(["fetch", "--quiet", "--tags", "origin"], dir));
      let def = ""; try { def = git(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], dir).replace(/^origin\//, ""); } catch { def = git(["rev-parse", "--abbrev-ref", "HEAD"], dir); }
      let branch = ""; try { branch = git(["symbolic-ref", "--short", "-q", "HEAD"], dir); } catch { /* detached */ }
      const dirty = git(["status", "--porcelain"], dir) !== "";
      const [ahead, behind] = git(["rev-list", "--left-right", "--count", `HEAD...origin/${def}`], dir).split(/\s+/).map(Number);
      const isAncestor = (() => { try { git(["merge-base", "--is-ancestor", prev, `origin/${def}`], dir); return true; } catch { return false; } })();
      const d = updateDecision({ exists: true, dirty, detached: !branch, branch, defaultBranch: def, ahead, behind });
      if (!isAncestor && behind > 0) { res.rewritten = true; res.notes.push("upstream history no longer contains the previous commit (rewritten); clone left untouched"); res.status = "skipped"; }
      else if (d.action === "skip") { res.status = "skipped"; res.notes.push(d.reason); }
      else if (d.action === "fast-forward") git(["merge", "--ff-only", "--quiet", `origin/${def}`], dir);
      res.cur = git(["rev-parse", "HEAD"], dir);
      if (res.status === "ok" && res.prev === res.cur) res.status = "unchanged";
      if (res.prev !== res.cur && res.status === "ok") {
        const range = `${res.prev}..${res.cur}`;
        res.commits = +git(["rev-list", "--count", range], dir);
        res.subjects = git(["log", "--format=%s", "-n", "30", range], dir).split("\n").filter(Boolean);
        const files = git(["diff", "--name-only", res.prev, res.cur], dir, 1 << 24).split("\n").filter(Boolean);
        res.by = classifyFiles(files); res.files = files.length;
        if (res.by.manifest?.length) res.dependency = git(["diff", "--numstat", res.prev, res.cur, "--", ...res.by.manifest.slice(0, 40)], dir).split("\n").filter(Boolean).map((l) => { const [a, r, f] = l.split("\t"); return `${f}: +${a} -${r} lines`; });
        res.secretKinds = secretKindsInDiff(git(["diff", "-U0", "--no-color", res.prev, res.cur], dir, 1 << 27));
      }
      res.newTags = git(["tag"], dir).split("\n").filter((t) => t && !tagsBefore.has(t)).slice(0, 10);
      if (res.newTags.length) res.notes.push(`new tags: ${res.newTags.join(", ")}`);
    }
    if (!opts.noApi && remoteBase.startsWith("https://github.com/")) {
      try {
        const meta = await api(`repos/${repo.name}`);
        if (meta.status !== 200) { res.notes.push(`GitHub metadata unavailable (${meta.status})`); if (meta.status === 404) { res.status = "failed"; res.error = "repository not found upstream (removed, renamed or private)"; } }
        else {
          if (meta.data.archived) res.notes.push("archived upstream (no more updates expected)");
          if (meta.data.pushed_at && Date.now() - Date.parse(meta.data.pushed_at) > 365 * 864e5) res.notes.push("no upstream push in over a year (possibly abandoned)");
          const rel = await api(`repos/${repo.name}/releases?per_page=3`); if (rel.status === 200) res.releases = rel.data.map((x) => md(x.tag_name, 40));
          const adv = await api(`repos/${repo.name}/security-advisories?per_page=5`); if (adv.status === 200 && Array.isArray(adv.data)) res.advisories = adv.data.length;
        }
      } catch (e) { res.notes.push(`GitHub API not reached: ${md(e.message, 80)}`); }
    }
  } catch (e) {
    res.status = "failed"; res.error = md(String(e.stderr || e.message || e).split("\n")[0], 160);
  }
  res.critical = criticalFlags({ rewritten: res.rewritten, secretKinds: res.secretKinds, by: res.by, advisories: res.advisories, commits: res.commits });
  return res;
}

async function cmdRun(argv) {
  const opts = { force: argv.includes("--force"), noApi: argv.includes("--no-api"), only: argv.includes("--only") ? argv[argv.indexOf("--only") + 1] : "" };
  const reg = validateRegistry(loadRegistry());
  if (!reg.ok) { console.error("registry problems: " + reg.problems.join("; ")); return 2; }
  mkdirSync(home, { recursive: true });
  if (!acquireLock(lockPath)) { console.error("refwatch: another maintenance run is in progress"); return 2; }
  try {
    const state = loadState(), now = new Date(), due = dueState(now, state, DEFAULT_SCHEDULE, false);
    const resuming = state.current && state.current.slot === due.slot && !state.current.finishedAt;
    const retrying = state.current?.finishedAt && state.current.slot === due.slot && state.current.repos.some((r) => r.status === "failed") && (state.current.attempts ?? 1) < MAX_RETRY_ATTEMPTS && now - Date.parse(state.current.finishedAt) >= RETRY_AFTER_MS;
    if (!opts.force && !resuming && !retrying && due.state === "not-due") { console.log(`refwatch: slot ${due.slot} already done; next ${due.next}`); return 0; }
    let run = resuming || retrying ? state.current : { slot: due.slot, scheduledFor: due.scheduledFor, startedAt: now.toISOString(), missed: due.state === "missed", attempts: 0, repos: [] };
    if (retrying) { run.finishedAt = undefined; }
    run.attempts = (run.attempts ?? 0) + 1; run.lastAttemptAt = now.toISOString();
    const list = reg.repos.filter((r) => !opts.only || r.name.toLowerCase() === opts.only.toLowerCase());
    for (const repo of list) {
      const done = run.repos.find((x) => x.name === repo.name);
      if (done && (done.status === "ok" || done.status === "unchanged" || done.status === "skipped") && !opts.force) continue; // resume: keep finished repositories
      const r = await processRepo(repo, opts);
      run.repos = [...run.repos.filter((x) => x.name !== repo.name), r];
      state.current = run; writeJson(statePath, state); // progress survives a stop at any repository
      console.log(`${repo.name}: ${r.status}${r.commits ? ` (${r.commits} commits)` : ""}${r.error ? ` - ${r.error}` : ""}`);
    }
    run.repos = reg.repos.map((g) => run.repos.find((x) => x.name === g.name)).filter(Boolean);
    run.model = chooseModel(run.repos);
    run.finishedAt = new Date().toISOString();
    run.outstanding = run.repos.filter((r) => r.status === "failed").map((r) => `${r.name} did not update; it will be retried (attempt ${run.attempts} of ${MAX_RETRY_ATTEMPTS})`);
    run.approvals = run.repos.flatMap((r) => r.critical.map((c) => `${r.name}: ${c}; review before adopting anything from this repository`));
    const reportPath = join(weeklyDir, `${slotKey(new Date(run.startedAt))}-weekly-maintenance.md`);
    mkdirSync(weeklyDir, { recursive: true });
    writeFileSync(reportPath, renderReport(run));
    run.reportPath = reportPath;
    const failed = run.repos.filter((r) => r.status === "failed").length, skipped = run.repos.filter((r) => r.status === "skipped").length;
    if (!state.doneSlots.includes(run.slot)) state.doneSlots = [...state.doneSlots, run.slot].slice(-60);
    state.current = run;
    state.analysisPending = run.repos.some((r) => r.status === "ok" && r.commits > 0) ? { slot: run.slot, attempts: 0 } : null;
    if (!failed) state.lastSuccessAt = run.finishedAt;
    state.history = [{ slot: run.slot, startedAt: run.startedAt, finishedAt: run.finishedAt, missed: run.missed, repos: run.repos.length, failed, skipped, commits: run.repos.reduce((a, r) => a + (r.commits || 0), 0), critical: run.repos.reduce((a, r) => a + r.critical.length, 0), report: reportPath.replace(root, "").replace(/\\/g, "/").replace(/^\//, "") }, ...state.history.filter((h) => h.slot !== run.slot)].slice(0, 52);
    writeJson(statePath, state);
    console.log(`refwatch: report written to ${state.history[0].report}`);
    return failed || skipped ? 1 : 0;
  } finally { releaseLock(lockPath); }
}

function cmdStatus(argv) {
  const reg = validateRegistry(loadRegistry()), state = loadState(), now = new Date();
  let lockText = ""; try { lockText = readFileSync(lockPath, "utf8"); } catch { /* none */ }
  const due = dueState(now, state, DEFAULT_SCHEDULE, lockIsFresh(lockText));
  const cur = state.current, retryable = !!(cur?.finishedAt && cur.slot === due.slot && cur.repos.some((r) => r.status === "failed") && (cur.attempts ?? 1) < MAX_RETRY_ATTEMPTS && now - Date.parse(cur.finishedAt) >= RETRY_AFTER_MS);
  const out = { schedule: { ...DEFAULT_SCHEDULE }, referenceDir: refDir, reports: weeklyDir, registryOk: reg.ok, registryProblems: reg.problems, repoCount: reg.repos.length,
    state: retryable && due.state === "not-due" ? "retry" : due.state, slot: due.slot, scheduledFor: due.scheduledFor, next: due.next, lastSuccessAt: state.lastSuccessAt ?? null,
    current: cur ? { slot: cur.slot, finishedAt: cur.finishedAt ?? null, missed: !!cur.missed, repos: cur.repos.map((r) => ({ name: r.name, status: r.status, commits: r.commits, critical: r.critical.length, prev: r.prev?.slice(0, 10) ?? null, cur: r.cur?.slice(0, 10) ?? null, error: r.error ?? null })) } : null,
    analysisPending: state.analysisPending ?? null, history: state.history.slice(0, 12) };
  if (argv.includes("--json")) console.log(JSON.stringify(out)); else {
    console.log(`state: ${out.state} (slot ${out.slot}); next ${out.next}; last success ${out.lastSuccessAt ?? "never"}`);
    for (const r of out.current?.repos ?? []) console.log(`  ${r.name}: ${r.status}${r.commits ? `, ${r.commits} commits` : ""}${r.error ? `, ${r.error}` : ""}`);
  }
  return 0;
}

function cmdPrompt() {
  const state = loadState(), run = state.current;
  if (!run || !state.analysisPending) { console.log(JSON.stringify({ pending: false })); return 0; }
  const m = chooseModel(run.repos);
  console.log(JSON.stringify({ pending: true, slot: run.slot, model: m.model, reason: m.reason, refDir, reportPath: run.reportPath, attempts: state.analysisPending.attempts, prompt: analysisPrompt(run, refDir) }));
  return 0;
}

async function cmdAnnotate(argv) {
  const state = loadState(), run = state.current;
  if (!run?.reportPath || !existsSync(run.reportPath)) { console.error("no report to annotate"); return 2; }
  const text = argv.includes("--fail") ? null : readFileSync(0, "utf8");
  if (text === null || !text.trim()) {
    state.analysisPending = state.analysisPending ? { ...state.analysisPending, attempts: (state.analysisPending.attempts ?? 0) + 1 } : null;
    if ((state.analysisPending?.attempts ?? 0) >= MAX_RETRY_ATTEMPTS) { state.analysisPending = null; run.outstanding = [...(run.outstanding ?? []), "the model analysis could not be produced after 3 attempts"]; }
    writeJson(statePath, state); console.error("analysis not stored"); return 1;
  }
  const model = argv.includes("--model") ? argv[argv.indexOf("--model") + 1] : "sonnet";
  writeFileSync(run.reportPath, insertAnalysis(readFileSync(run.reportPath, "utf8"), text, model));
  state.analysisPending = null; writeJson(statePath, state);
  console.log("analysis stored"); return 0;
}

function cmdRegistry(argv) {
  const [sub, name, area] = argv, reg = loadRegistry();
  if (sub === "list" || !sub) { for (const r of reg.repos) console.log(`${r.name}${r.area ? `  (${r.area})` : ""}`); return 0; }
  if (sub === "add" && name) { writeJson(regPath, addRepo(reg, name, area ?? "")); console.log("ok"); return 0; }
  if (sub === "remove" && name) { writeJson(regPath, removeRepo(reg, name)); console.log("ok"); return 0; }
  console.error("usage: registry list|add <owner/name> [area]|remove <owner/name>"); return 2;
}

const [cmd, ...rest] = process.argv.slice(2);
const run = { status: cmdStatus, run: cmdRun, prompt: cmdPrompt, annotate: cmdAnnotate, registry: cmdRegistry }[cmd];
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!run) { console.error("usage: refwatch.mjs status|run|prompt|annotate|registry"); process.exit(2); }
  Promise.resolve(run(rest)).then((c) => process.exit(c ?? 0), (e) => { console.error("refwatch: " + md(e?.message ?? e, 200)); process.exit(1); });
}
