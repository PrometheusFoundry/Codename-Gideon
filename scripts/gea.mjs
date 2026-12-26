#!/usr/bin/env node
// GEA verification CLI: the one standard way to verify a change to Gideon. Agents call it; they do not write their own scripts.
//   node scripts/gea.mjs verify [--profile quick|standard|deep|release] [--task <id>] [--json]
//   node scripts/gea.mjs <typecheck|lint|test|build|security|runtime|regression|performance|audit|rust-test> [--task <id>] [--json]
//   node scripts/gea.mjs report [<id>|--last|--list|--verify]     show a record, list records, or re-check the whole chain
//   node scripts/gea.mjs anchor [--reset]                       show the chain anchor kept outside the repo (--reset needs a terminal)
//   node scripts/gea.mjs propose <ci-failure|pr-event|garden-due> [--ref r] [--check c] [--number n] [--action a] [--url u]   PROPOSE only: writes .gea/proposals/, runs nothing
//   node scripts/gea.mjs proposals [--json]                      list proposals; decide <id> approved|rejected --by <name> records a human decision (still runs nothing)
//   node scripts/gea.mjs checks                                  what each check does and whether it is implemented
// Exit: 0 VERIFIED, 1 FAILED, 2 usage, 3 INCOMPLETE (something did not run), 4 AWAITING_APPROVAL (release). Evidence: .gea/evidence/*.json.
// Skipped or unrunnable checks are NOT_RUN or BLOCKED, never PASS. GIDEON decides acceptance; this tool only reports what ran.
import { spawnSync, execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildProposal, validProposal, isDuplicate, decide as decideProposal, KINDS } from "./geahooks.mjs";
import {
  SCHEMA, CHECKS, PROFILES, resolveProfile, rollUp, EXIT, counts, seal, sha256, verifyChain, verifyRecord, tail, looksOffline,
  parseNodeTest, parseNodeTestFailures, parseFailedTests, parseTsc, parseCheckFindings, parseCargoTest, checkAnchor, nextAnchor,
} from "./gealib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const evDir = join(root, ".gea", "evidence");
const node = process.execPath;
const bin = (p) => join(root, "node_modules", ...p.split("/"));
const usage = (m) => { console.error(`gea: ${m}\nusage: gea.mjs verify [--profile ${Object.keys(PROFILES).join("|")}] [--task id] [--json] | <check> | report [id|--last|--list|--verify] | propose <ci-failure|pr-event|garden-due> [--ref|--number|--check|--action|--url v] | anchor [--reset] | proposals [--json] | decide <id> approved|rejected --by <name> | checks`); process.exit(2); };

function run(cmd, argv, timeoutMs = 15 * 60_000) {
  const t = Date.now();
  const r = spawnSync(cmd, argv, { cwd: root, encoding: "utf8", maxBuffer: 256 << 20, timeout: timeoutMs, windowsHide: true });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  return { out, exit: r.error ? (r.error.code ?? "ERROR") : r.status, missing: r.error?.code === "ENOENT", timedOut: r.error?.code === "ETIMEDOUT", secs: Math.round((Date.now() - t) / 1000), cmd: [cmd === node ? "node" : cmd, ...argv.map((a) => a.replace(root, "."))].join(" ") };
}
const git = (...a) => { try { return execFileSync("git", a, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };

function changedFiles() {
  const s = new Set();
  for (const l of git("status", "--porcelain=v1", "-uall").split("\n")) if (l.trim()) s.add(l.slice(3).replace(/^"|"$/g, "").replace(/.* -> /, ""));
  const base = git("merge-base", "HEAD", "origin/main") || git("merge-base", "HEAD", "main");
  if (base) for (const f of git("diff", "--name-only", `${base}..HEAD`).split("\n")) if (f) s.add(f);
  return [...s].filter((f) => !f.startsWith(".gea/")).sort();
}

// ---------- checks: each returns { status, ...detail } ----------
const base = (r) => ({ cmd: r.cmd, exit: r.exit, secs: r.secs, outputTail: tail(r.out) });
const toolMissing = (r, what) => ({ status: "NOT_RUN", reason: `${what} not found`, ...base(r) });

const RUN = {
  typecheck() {
    if (!existsSync(bin("typescript/bin/tsc"))) return { status: "NOT_RUN", reason: "node_modules missing; run npm ci" };
    const r = run(node, [bin("typescript/bin/tsc"), "--noEmit"]);
    const errors = parseTsc(r.out);
    return { status: r.exit === 0 ? "PASS" : "FAIL", errors: errors.slice(0, 50), errorCount: errors.length, ...base(r) };
  },
  test(ctx) { return runTests(ctx, ctx.profile?.name === "quick"); },
  regression(ctx) { return runTests(ctx, false); },
  build() {
    if (!existsSync(bin("vite/bin/vite.js"))) return { status: "NOT_RUN", reason: "node_modules missing; run npm ci" };
    const r = run(node, [bin("vite/bin/vite.js"), "build"]);
    return { status: r.exit === 0 ? "PASS" : "FAIL", ...base(r) };
  },
  "rust-test"() {
    const r = run("cargo", ["test", "--manifest-path", join("src-tauri", "Cargo.toml"), "-p", "gideon-core"]);
    if (r.missing) return toolMissing(r, "cargo");
    const c = parseCargoTest(r.out);
    return { status: r.exit === 0 && c && c.failed === 0 ? "PASS" : r.exit === 0 ? "NOT_RUN" : "FAIL", ...(r.exit === 0 && !c ? { reason: "cargo printed no test summary" } : {}), counts: c, ...base(r) };
  },
  security() {
    const r = run(node, [join(here, "check.mjs"), "repo", "--root", root]);
    const findings = parseCheckFindings(r.out);
    return { status: r.exit === 0 ? "PASS" : "FAIL", findings: findings.slice(0, 50), ...base(r) };
  },
  performance() {
    const usage = join(process.env.APPDATA ?? "", "com.paddock.app", "llm-usage.jsonl");
    if (!process.env.APPDATA || !existsSync(usage)) return { status: "NOT_RUN", reason: "llm-usage.jsonl not readable here (inside the Claude Desktop package %APPDATA% is redirected)" };
    const r = run(node, [join(here, "perf.mjs"), usage, "--check"]);
    return { status: r.exit === 0 ? "PASS" : "FAIL", ...base(r) };
  },
  audit() {
    // On Windows npm is npm.cmd, which spawn cannot start without a shell; run npm-cli.js through node instead.
    const cli = join(dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");
    const args = ["audit", "--omit=dev", "--audit-level=high"];
    const r = existsSync(cli) ? run(node, [cli, ...args]) : run("npm", args);
    if (r.missing) return toolMissing(r, "npm");
    if (r.exit !== 0 && looksOffline(r.out)) return { status: "BLOCKED", reason: "npm audit could not reach the registry", ...base(r) };
    return { status: r.exit === 0 ? "PASS" : "FAIL", ...base(r) };
  },
  arch() {
    const cli = join(root, "skills", "engineering", "verification", "gideon-verify.mjs");
    if (!existsSync(cli)) return { status: "NOT_RUN", reason: "skills/engineering/verification is missing" };
    const r = run(node, [cli, "arch"]);
    const findings = [...r.out.matchAll(/^(FAIL|WARN) (\S+): (.*) \((.*)\)$/gm)].map((m) => ({ level: m[1], area: m[2], message: m[3], path: m[4] }));
    return { status: r.exit === 0 ? "PASS" : "FAIL", findings: findings.slice(0, 50), ...base(r) };
  },
  "feature-map"() {
    const cli = join(root, "skills", "engineering", "verification", "gideon-verify.mjs");
    if (!existsSync(cli)) return { status: "NOT_RUN", reason: "skills/engineering/verification is missing" };
    const r = run(node, [cli, "map", "check"]);
    const findings = [...r.out.matchAll(/^(FAIL|WARN) (.*) \((.*)\)$/gm)].map((m) => ({ level: m[1], area: "map", message: m[2], path: m[3] }));
    return { status: r.exit === 0 ? "PASS" : "FAIL", findings: findings.slice(0, 50), ...base(r) };
  },
  lint() {
    if (!existsSync(bin("oxlint/bin/oxlint"))) return { status: "NOT_RUN", reason: "oxlint not installed; run npm ci" };
    const r = run(node, [bin("oxlint/bin/oxlint"), "src", "scripts", "tests"]);
    const m = /Found (\d+) warnings? and (\d+) errors?/.exec(r.out);
    return { status: r.exit === 0 ? "PASS" : "FAIL", counts: m ? { warnings: +m[1], errors: +m[2] } : null, ...base(r) };
  },
  runtime() {
    const cli = join(root, "skills", "engineering", "verification", "gideon-verify.mjs");
    if (!existsSync(cli)) return { status: "NOT_RUN", reason: "skills/engineering/verification is missing" };
    const r = run(node, [cli, "runtime", "--json"], 5 * 60_000);
    let j = null; try { j = JSON.parse(r.out.slice(r.out.indexOf("{"), r.out.lastIndexOf("}") + 1)); } catch {}
    if (!j) return { status: "NOT_RUN", reason: "runtime harness printed no result", ...base(r) };
    return { status: j.status, ...(j.reason ? { reason: j.reason } : {}), findings: (j.findings ?? []).filter((f) => f.level !== "INFO").slice(0, 50), limitations: "web UI with stubbed native layer; Tauri window not covered", ...base(r) };
  },
  native() {
    const cli = join(root, "skills", "engineering", "verification", "gideon-verify.mjs");
    if (!existsSync(cli)) return { status: "NOT_RUN", reason: "skills/engineering/verification is missing" };
    const r = run(node, [cli, "native", "--json"], 3 * 60_000);
    let j = null; try { j = JSON.parse(r.out.slice(r.out.indexOf("{"), r.out.lastIndexOf("}") + 1)); } catch {}
    if (!j) return { status: "NOT_RUN", reason: "native harness printed no result", ...base(r) };
    return { status: j.status, ...(j.reason ? { reason: j.reason } : {}), findings: (j.findings ?? []).filter((f) => f.level !== "INFO").slice(0, 50), limitations: "starts the built app with a throwaway data folder; Windows only", ...base(r) };
  },
};

function runTests(ctx, impactedOnly) {
  let files = null, note;
  if (impactedOnly) {
    const paths = ctx.changed.filter((f) => !f.startsWith(".gea/"));
    const r = run(node, [join(here, "impacted-tests.mjs"), ...paths]);
    if (r.exit === 3) note = "change can affect every test; ran all";
    else if (r.exit === 0) {
      files = r.out.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith("tests/"));
      if (!files.length) return { status: "NOT_APPLICABLE", reason: "no test is impacted by the changed files (docs or assets only)", changedCount: paths.length };
    } else return { status: "NOT_RUN", reason: "impacted-tests failed", ...base(r) };
  }
  const r = run(node, ["--test", "--experimental-strip-types", ...(files ?? ["tests/*.test.ts"])]);
  const c = parseNodeTest(r.out);
  const failures = parseNodeTestFailures(r.out);
  // A zero exit with no summary, or with zero tests, is not a pass.
  const ok = r.exit === 0 && c && c.tests > 0 && c.fail === 0;
  return { status: ok ? "PASS" : r.exit === 0 ? "NOT_RUN" : "FAIL", ...(r.exit === 0 && !ok ? { reason: "no test summary or zero tests" } : {}), ...(note ? { note } : {}), scope: files ? "impacted" : "all", files: files ?? undefined, counts: c, failedFiles: failures, failedTests: parseFailedTests(r.out).slice(0, 50), ...base(r) };
}

// ---------- evidence ----------
function listRecords() {
  if (!existsSync(evDir)) return [];
  return readdirSync(evDir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(join(evDir, f), "utf8")));
}
const toolHash = () => sha256(["gea.mjs", "gealib.mjs", "check.mjs", "impacted-tests.mjs", "gate.mjs"].map((f) => existsSync(join(here, f)) ? readFileSync(join(here, f), "utf8") : "").join("\u0000"));

/** Where the chain anchor lives: outside the repository, per checkout. GEA_ANCHOR_DIR overrides it (tests, or a folder on another drive). */
const anchorPath = () => join(process.env.GEA_ANCHOR_DIR || join(homedir(), ".gideon", "gea-anchors"), `${sha256(root).slice(0, 16)}.json`);
const readAnchor = () => { try { return JSON.parse(readFileSync(anchorPath(), "utf8")); } catch { return null; } };
function writeAnchor(recs) {
  const next = nextAnchor(recs, readAnchor());
  if (!next) { console.error("gea: the evidence folder has fewer records than the saved anchor; anchor NOT lowered (run `report --verify`)"); return; }
  try { mkdirSync(dirname(anchorPath()), { recursive: true }); const tmp = `${anchorPath()}.tmp`; writeFileSync(tmp, JSON.stringify(next, null, 2) + "\n"); renameSync(tmp, anchorPath()); }
  catch (e) { console.error(`gea: could not save the chain anchor (${e.code ?? e.message}); the chain is still checked, but deletions cannot be detected`); }
}
/** Fingerprint of the working tree: HEAD plus every uncommitted change and untracked file. Same tree, same fingerprint. */
function treeFingerprint() {
  const diff = git("diff", "HEAD", "--binary");
  const untracked = git("ls-files", "-o", "--exclude-standard").split("\n").filter((f) => f && !f.startsWith(".gea/")).sort().map((f) => `${f}:${git("hash-object", "--", f)}`);
  return sha256([git("rev-parse", "HEAD"), diff, ...untracked].join("\u0000"));
}

function verifyRun(profileName, checkIds, opts) {
  const profile = profileName === "single" ? { name: "single", required: checkIds, optional: [], needsApproval: false } : resolveProfile(profileName);
  const ids = profileName === "single" ? checkIds : [...profile.required, ...profile.optional];
  const ctx = { profile, changed: changedFiles() };
  const startedAt = new Date().toISOString();
  const checks = ids.map((id) => {
    if (!CHECKS[id]) usage(`unknown check ${id}`);
    const res = RUN[id](ctx);
    if (!opts.json) console.error(`gea: ${id.padEnd(11)} ${res.status}${res.reason ? ` (${res.reason})` : ""}${res.secs !== undefined ? ` ${res.secs}s` : ""}`);
    return { id, required: profile.required.includes(id), ...res };
  });
  const { verdict, reasons } = rollUp(profile, checks);
  const prev = listRecords().at(-1)?.hash;
  const stamp = startedAt.replace(/[-:]/g, "").replace(/\.(\d+)Z$/, "$1");
  const rec = seal({
    schema: SCHEMA,
    id: `gea-${stamp}-${profileName === "single" ? checkIds[0] : profileName}`,
    task: opts.task,
    profile: profileName,
    profileDef: { required: profile.required, optional: profile.optional, needsApproval: !!profile.needsApproval },
    startedAt, finishedAt: new Date().toISOString(),
    git: { head: git("rev-parse", "HEAD"), branch: git("branch", "--show-current"), dirty: git("status", "--porcelain").length > 0, tree: treeFingerprint(), changedFiles: ctx.changed },
    env: { node: process.version, platform: process.platform },
    toolHash: toolHash(),
    checks, counts: counts(checks), verdict, reasons,
    limitations: [
      "Runs on this machine only; GitHub Actions is off.",
      "Evidence is tamper-evident (hash chain), not tamper-proof: GIDEON must keep the chain head it last saw.",
      ...checks.filter((c) => c.status === "NOT_RUN" || c.status === "BLOCKED").map((c) => `${c.id}: ${c.status} (${c.reason ?? "no reason recorded"})`),
    ],
  }, prev);
  mkdirSync(evDir, { recursive: true });
  writeFileSync(join(evDir, `${rec.id}.json`), JSON.stringify(rec, null, 2) + "\n");
  writeAnchor(listRecords());
  return rec;
}

function print(rec, json) {
  if (json) { console.log(JSON.stringify(rec, null, 2)); return; }
  console.log(`\n== gea ${rec.id}  task=${rec.task}  profile=${rec.profile}`);
  console.log(`   ${rec.git.branch}@${rec.git.head.slice(0, 8)}${rec.git.dirty ? " (dirty)" : ""}, ${rec.git.changedFiles.length} changed file(s)`);
  for (const c of rec.checks) {
    const x = c.counts?.tests !== undefined ? ` ${c.counts.pass}/${c.counts.tests} tests` : c.counts?.passed !== undefined ? ` ${c.counts.passed} passed` : "";
    console.log(`${c.status.padEnd(15)} ${c.id}${c.required ? "" : " (optional)"}${x}${c.reason ? ` - ${c.reason}` : ""}`);
    for (const e of (c.errors ?? []).slice(0, 5)) console.log(`                  ${e.file}:${e.line} ${e.code} ${e.message}`);
    for (const f of (c.failedFiles ?? []).slice(0, 5)) console.log(`                  failing file: ${f}`);
    for (const f of (c.failedTests ?? []).slice(0, 8)) console.log(`                  failing test: ${f}`);
    for (const f of (c.findings ?? []).filter((x) => x.level === "FAIL").slice(0, 5)) console.log(`                  ${f.area}: ${f.message} (${f.path})`);
  }
  console.log(`verdict: ${rec.verdict}${rec.reasons.length ? ` - ${rec.reasons.join("; ")}` : ""}\nevidence: .gea/evidence/${rec.id}.json  hash ${rec.hash.slice(0, 12)}`);
}

// ---------- main ----------
const [cmd, ...rest] = process.argv.slice(2);
const flag = (f) => rest.includes(f);
const opt = (f, d) => { const i = rest.indexOf(f); if (i < 0) return d; if (!rest[i + 1] || rest[i + 1].startsWith("--")) usage(`${f} needs a value`); return rest[i + 1]; };
if (!cmd) usage("no command");
const json = flag("--json");

if (cmd === "checks") {
  for (const [id, c] of Object.entries(CHECKS)) console.log(`${id.padEnd(12)} ${c.impl ? "implemented " : "NOT IMPLEMENTED"}  ${c.desc}`);
  for (const [n, p] of Object.entries(PROFILES)) console.log(`profile ${n.padEnd(9)} required: ${p.required.join(", ")}${p.optional?.length ? `; optional: ${p.optional.join(", ")}` : ""}${p.needsApproval ? "; needs approval" : ""}`);
} else if (cmd === "report") {
  const recs = listRecords();
  if (flag("--list")) for (const r of recs) console.log(`${r.id}  ${r.verdict.padEnd(18)} ${r.task}`);
  else if (flag("--verify")) {
    const saved = readAnchor();
    const errs = [...verifyChain(recs), ...checkAnchor(recs, saved).map((e) => `anchor: ${e}`)];
    for (const e of errs) console.error(`TAMPERED ${e}`);
    const note = saved ? `anchor ok (${saved.count})` : "NOT CHECKED against an outside anchor (none saved yet; the next verify run saves one)";
    console.log(errs.length ? `chain: ${errs.length} problem(s) in ${recs.length} record(s)` : `chain: ${recs.length} record(s) verified; ${note}`);
    process.exit(errs.length ? 1 : 0);
  } else {
    const id = rest.find((a) => !a.startsWith("--"));
    const rec = id ? recs.find((r) => r.id === id) : recs.at(-1);
    if (!rec) usage(id ? `no record ${id}` : "no evidence yet; run verify first");
    const errs = verifyRecord(rec);
    print(rec, json);
    if (errs.length) { for (const e of errs) console.error(`TAMPERED ${e}`); process.exit(1); }
  }
} else if (cmd === "anchor") {
  // `anchor` shows the saved anchor. `anchor --reset` forgets it (after a deliberate cleanup of old evidence); a person does that, so it needs a terminal.
  if (flag("--reset")) {
    if (!process.stdin.isTTY && process.env.GEA_ALLOW_NONINTERACTIVE_DECIDE !== "1") usage("anchor --reset needs an interactive terminal: a person decides, an agent does not");
    try { rmSync(anchorPath()); console.log("anchor removed; the next verify run saves a new one"); } catch { console.log("no anchor saved"); }
  } else { const a = readAnchor(); console.log(json ? JSON.stringify(a) : a ? `anchor: ${a.count} record(s), head ${String(a.head).slice(0, 12)} (${a.headId}), saved ${a.savedAt}\n  file: ${anchorPath()}` : "no anchor saved yet"); }
} else if (cmd === "propose" || cmd === "proposals" || cmd === "decide") {
  // Propose-only hooks: these write and read .gea/proposals/*.json and run nothing else.
  const prDir = join(root, ".gea", "proposals");
  const load = () => (existsSync(prDir) ? readdirSync(prDir).filter((f) => f.endsWith(".json")).sort().flatMap((f) => { try { const p = JSON.parse(readFileSync(join(prDir, f), "utf8")); if (validProposal(p)) return [p]; } catch { /* fall through */ } console.error(`gea: skipped invalid proposal file ${f}`); return []; }) : []);
  const save = (p, overwrite) => { mkdirSync(prDir, { recursive: true }); const dest = join(prDir, `${p.id}.json`); if (!overwrite && existsSync(dest)) throw new Error(`${p.id} already exists`); const tmp = `${dest}.tmp`; writeFileSync(tmp, JSON.stringify(p, null, 2) + "\n"); renameSync(tmp, dest); };
  if (cmd === "propose") {
    const kind = rest[0];
    if (!kind || !KINDS.includes(kind)) usage(`propose needs one of: ${KINDS.join(", ")}`);
    let p;
    try { p = buildProposal(kind, { ref: opt("--ref", ""), check: opt("--check", ""), number: opt("--number", ""), action: opt("--action", ""), url: opt("--url", "") }); } catch (e) { usage(String(e.message ?? e)); }
    if (isDuplicate(load(), p)) { console.log(json ? JSON.stringify({ duplicate: true, dedupeKey: p.dedupeKey }) : "DUPLICATE: a proposal is already open for this event; nothing written"); process.exit(0); }
    try { save(p, false); } catch (e) { usage(String(e.message ?? e)); }
    console.log(json ? JSON.stringify(p, null, 2) : `PROPOSED ${p.id}\n  ${p.title}\n  would run (only after approval): ${p.command}\n  nothing was run`);
  } else if (cmd === "proposals") {
    const all = load();
    if (json) console.log(JSON.stringify(all, null, 2)); else for (const p of all) console.log(`${p.status.padEnd(9)} ${p.id}  ${p.title}`);
  } else {
    // A decision is a human act: refuse when no terminal is attached, which is how an agent or script runs. This is a guard, not authentication (anything that can write .gea/ can edit the file).
    if (!process.stdin.isTTY && process.env.GEA_ALLOW_NONINTERACTIVE_DECIDE !== "1") usage("decide needs an interactive terminal: a person decides, an agent does not");
    const [id, decision] = rest;
    const p = load().find((x) => x.id === id);
    if (!p) usage(`no proposal ${id ?? ""}`);
    try { const d = decideProposal(p, decision, opt("--by", "")); save(d, true); console.log(`${d.status.toUpperCase()} ${d.id} by ${d.decidedBy}; nothing was run`); } catch (e) { usage(String(e.message ?? e)); }
  }
} else if (cmd === "verify") {
  const rec = verifyRun(opt("--profile", "quick"), [], { task: opt("--task", "adhoc"), json });
  print(rec, json);
  process.exit(EXIT[rec.verdict]);
} else if (CHECKS[cmd]) {
  const rec = verifyRun("single", [cmd], { task: opt("--task", "adhoc"), json });
  print(rec, json);
  const v = rec.checks[0].status;
  process.exit(v === "PASS" || v === "NOT_APPLICABLE" ? 0 : v === "FAIL" ? 1 : 3);
} else usage(`unknown command ${cmd}`);
