#!/usr/bin/env node
// gideon-verify: the agent-facing front door for verification. The engine is scripts/gea.mjs; this adds inspect, snapshot,
// the regression guard and the feature-map check. Exit codes follow gea: 0 ok, 1 failed, 2 usage, 3 incomplete (not run or blocked).
//   gideon-verify inspect [--json]                 what is running here and what can be checked
//   gideon-verify build|test|lint|regression [--task id] [--json]
//   gideon-verify native [--json]                  the real built app on Windows with a throwaway data folder; NOT RUN elsewhere
//   gideon-verify runtime [--baseline] [--json]    serve dist/, drive it over CDP, check errors, nav, DOM, load, heap against runtime-budget.json
//   gideon-verify arch [--json]                    architecture rules: no cycles, core stays free of DOM and Tauri, forbidden patterns
//   gideon-verify garden [--fail-on medium]        gardener report: dead exports, duplicate blocks, unused deps, stale doc refs, proposed rules (never edits)
//   gideon-verify handoff check <file>             validate an agent handoff against the standard format
//   gideon-verify dashboard [--out file]           one self-contained HTML page from the real .gea/ data
//   gideon-verify performance                      LLM latency regression (scripts/perf.mjs)
//   gideon-verify snapshot [--task id]             record the working tree (file hashes) as a baseline
//   gideon-verify report [id|--last|--list|--verify]
//   gideon-verify map check|update|list           feature map: validate, accept a review, list
import { spawnSync, execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseFeature, checkMap, lockDrift, sha } from "./lib/mapcheck.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const gea = join(root, "scripts", "gea.mjs");
const mapDir = join(here, "feature-map");
const lockFile = join(mapDir, "map.lock.json");
const unmappedFile = join(mapDir, "unmapped.json");
const node = process.execPath;
const usage = (m) => { console.error(`gideon-verify: ${m}\nusage: inspect | arch | garden | handoff | dashboard | build | test | lint | regression | runtime | native | performance | snapshot | report | map check|update|list`); process.exit(2); };
const [cmd, ...rest] = process.argv.slice(2);
if (!cmd) usage("no command");
const json = rest.includes("--json");
const arg = (f, d) => { const i = rest.indexOf(f); return i >= 0 && rest[i + 1] ? rest[i + 1] : d; };
const git = (...a) => { try { return execFileSync("git", a, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };
const callGea = (args) => spawnSync(node, [gea, ...args], { cwd: root, stdio: "inherit" }).status ?? 1;

// ---------- feature map ----------
function loadMap() {
  const dir = join(mapDir, "features");
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".md")).sort() : [];
  const features = [], errors = [];
  for (const f of files) {
    const r = parseFeature(readFileSync(join(dir, f), "utf8"), `feature-map/features/${f}`);
    errors.push(...r.errors); if (r.feature) features.push(r.feature);
  }
  return { features, errors };
}
function navIds() {
  const t = readFileSync(join(root, "src", "nav.ts"), "utf8");
  const m = /export type NavId = ([^;]+);/.exec(t);
  return m ? [...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1]) : [];
}
function mapFindings() {
  const { features, errors } = loadMap();
  const srcFiles = readdirSync(join(root, "src")).filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".d.ts")).map((f) => `src/${f}`);
  const unmapped = existsSync(unmappedFile) ? JSON.parse(readFileSync(unmappedFile, "utf8")) : {};
  const out = errors.map((message) => ({ level: "FAIL", message, path: "feature-map" }));
  out.push(...checkMap({ features, srcFiles, exists: (p) => existsSync(join(root, p)), navIds: navIds(), unmapped }));
  const lock = existsSync(lockFile) ? JSON.parse(readFileSync(lockFile, "utf8")) : null;
  const current = currentHashes(features);
  if (!lock) out.push({ level: "WARN", message: "no map.lock.json yet; run `map update` after reviewing the map", path: "feature-map" });
  else out.push(...lockDrift(lock, current));
  return { findings: out, features, current };
}
function currentHashes(features) {
  const h = {};
  for (const p of new Set(features.flatMap((f) => f.files))) if (existsSync(join(root, p))) h[p] = sha(readFileSync(join(root, p), "utf8").replace(/\r\n/g, "\n"));
  return h;
}

if (cmd === "map") {
  const sub = rest[0];
  if (sub === "list") { const { features } = loadMap(); for (const f of features) console.log(`${f.id.padEnd(18)} ${f.files.length} files, ${f.tests.length} tests  ${f.name}`); }
  else if (sub === "check") {
    const { findings } = mapFindings();
    const fails = findings.filter((f) => f.level === "FAIL");
    if (json) console.log(JSON.stringify({ status: fails.length ? "FAIL" : "PASS", findings }, null, 2));
    else { for (const f of findings) console.log(`${f.level} ${f.message} (${f.path})`); console.log(`map: ${fails.length} fail, ${findings.length - fails.length} warn`); }
    process.exit(fails.length ? 1 : 0);
  } else if (sub === "update") {
    const { findings, current } = mapFindings();
    const fails = findings.filter((f) => f.level === "FAIL");
    if (fails.length) { for (const f of fails) console.error(`FAIL ${f.message} (${f.path})`); console.error("map update refused: fix the failures first. The lock records that a person or agent read the map against the source."); process.exit(1); }
    mkdirSync(mapDir, { recursive: true });
    writeFileSync(lockFile, JSON.stringify(Object.fromEntries(Object.entries(current).sort()), null, 2) + "\n");
    console.log(`map: lock written for ${Object.keys(current).length} files`);
  } else usage("map needs check, update or list");
} else if (cmd === "inspect") {
  const tl = spawnSync("tasklist", ["/FO", "CSV", "/NH"], { encoding: "utf8" });
  const procs = (tl.stdout ?? "").split(/\r?\n/).map((l) => l.split('","')[0]?.replace(/^"/, "")).filter(Boolean);
  const running = procs.filter((p) => /^(gideon|paddock)\.exe$/i.test(p)).length;
  const tool = (c, a) => { const r = spawnSync(c, a, { encoding: "utf8" }); return r.error ? null : `${r.stdout}${r.stderr}`.trim().split("\n")[0]; };
  const { findings } = mapFindings();
  const info = {
    app: { installedAppRunning: running > 0, processCount: running, note: "never driven or written to by gideon-verify; attach needs an explicit --cdp-port" },
    tools: { node: process.version, cargo: tool("cargo", ["--version"]), chrome: ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].filter(existsSync) },
    git: { branch: git("branch", "--show-current"), head: git("rev-parse", "--short", "HEAD"), dirty: git("status", "--porcelain").length > 0 },
    deps: { nodeModules: existsSync(join(root, "node_modules")) },
    map: { fail: findings.filter((f) => f.level === "FAIL").length, warn: findings.filter((f) => f.level === "WARN").length },
    lastEvidence: (() => { try { const d = join(root, ".gea", "evidence"); const f = readdirSync(d).filter((x) => x.endsWith(".json")).sort().at(-1); if (!f) return null; const r = JSON.parse(readFileSync(join(d, f), "utf8")); return { id: r.id, verdict: r.verdict }; } catch { return null; } })(),
  };
  if (json) console.log(JSON.stringify(info, null, 2));
  else { console.log(`installed app running: ${info.app.installedAppRunning ? `yes (${running} process)` : "no"}  (not touched)`); console.log(`node ${info.tools.node}, cargo ${info.tools.cargo ?? "NOT FOUND"}, chrome ${info.tools.chrome.length ? "found" : "NOT FOUND"}`); console.log(`git ${info.git.branch}@${info.git.head}${info.git.dirty ? " (dirty)" : ""}; node_modules ${info.deps.nodeModules ? "present" : "MISSING (npm ci)"}`); console.log(`feature map: ${info.map.fail} fail, ${info.map.warn} warn`); console.log(`last evidence: ${info.lastEvidence ? `${info.lastEvidence.id} ${info.lastEvidence.verdict}` : "none"}`); }
} else if (["build", "test", "lint"].includes(cmd)) {
  process.exit(callGea([cmd, ...(arg("--task") ? ["--task", arg("--task")] : []), ...(json ? ["--json"] : [])]));
} else if (cmd === "regression") {
  // The full suite, plus a guard: the number of tests must not drop against the last record. A deleted test is not a fix.
  const prev = (() => { try { const d = join(root, ".gea", "evidence"); const fs2 = readdirSync(d).filter((x) => x.endsWith(".json")).sort().reverse(); for (const f of fs2) { const r = JSON.parse(readFileSync(join(d, f), "utf8")); const c = r.checks?.find((x) => x.id === "regression" && x.status === "PASS"); if (c?.counts?.tests) return c.counts.tests; } } catch {} return null; })();
  const code = callGea(["regression", ...(arg("--task") ? ["--task", arg("--task")] : []), ...(json ? ["--json"] : [])]);
  const now = (() => { try { const d = join(root, ".gea", "evidence"); const f = readdirSync(d).filter((x) => x.endsWith(".json")).sort().at(-1); return JSON.parse(readFileSync(join(d, f), "utf8")).checks[0]?.counts?.tests ?? null; } catch { return null; } })();
  if (code === 0 && prev && now && now < prev) { console.error(`REGRESSION GUARD: test count fell from ${prev} to ${now}. Removed or skipped tests need a stated reason from GIDEON.`); process.exit(1); }
  process.exit(code);
} else if (cmd === "arch") {
  const { checkArchitecture } = await import("./lib/archcheck.mjs");
  const { importsOf } = await import("./lib/archcheck.mjs");
  const files = {};
  for (const f of readdirSync(join(root, "src"))) if (/\.ts$/.test(f) && !f.endsWith(".d.ts")) files[f] = readFileSync(join(root, "src", f), "utf8");
  const tested = new Set();
  for (const t of readdirSync(join(root, "tests")).filter((x) => x.endsWith(".ts"))) for (const i of importsOf(readFileSync(join(root, "tests", t), "utf8"))) { const m = /^\.\.\/src\/([\w-]+)/.exec(i); if (m) tested.add(`${m[1]}.ts`); }
  const rules = JSON.parse(readFileSync(join(here, "architecture-rules.json"), "utf8"));
  const r = checkArchitecture({ files, tested: [...tested], rules });
  if (json) console.log(JSON.stringify(r, null, 2));
  else { for (const f of r.findings) console.log(`${f.level} ${f.rule}: ${f.message} (${f.path})`); console.log(`arch: ${r.status}, ${r.summary.modules} modules, ${r.summary.core} core, ${r.summary.ui} ui, ${r.summary.exceptions} exceptions`); }
  process.exit(r.status === "PASS" ? 0 : 1);
} else if (cmd === "garden") {
  // Report only. Never edits. `--fail-on medium` makes it a gate for a cleanup branch.
  const { buildReport } = await import("./lib/gardenlib.mjs");
  const files = {};
  const addDir = (d, ext) => { const full = join(root, d); if (!existsSync(full)) return; for (const f of readdirSync(full)) if (ext.test(f) && !f.endsWith(".d.ts")) files[`${d}/${f}`] = readFileSync(join(full, f), "utf8"); };
  addDir("src", /\.ts$/); addDir("tests", /\.ts$/); addDir("scripts", /\.mjs$/);
  if (existsSync(join(root, "vite.config.ts"))) files["vite.config.ts"] = readFileSync(join(root, "vite.config.ts"), "utf8");
  const docs = {};
  const addDocs = (d) => { const full = join(root, d); if (!existsSync(full)) return; for (const f of readdirSync(full)) if (f.endsWith(".md")) docs[`${d}/${f}`] = readFileSync(join(full, f), "utf8"); };
  addDocs("docs"); addDocs("docs/gea");
  for (const f of ["README.md", "AGENTS.md", "CLAUDE.md", "TESTING.md", "SECURITY.md", "REVIEW.md"]) if (existsSync(join(root, f))) docs[f] = readFileSync(join(root, f), "utf8");
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  pkg.__configText = ["tsconfig.json", "src-tauri/tauri.conf.json"].map((f) => existsSync(join(root, f)) ? readFileSync(join(root, f), "utf8") : "").join(" ");
  const rep = buildReport({ files, docs, pkg, exists: (p) => existsSync(join(root, p)) });
  const out = join(root, ".gea", "garden"); mkdirSync(out, { recursive: true });
  const stamped = { schema: "gideon-verify.garden/1", at: new Date().toISOString(), head: git("rev-parse", "--short", "HEAD"), ...rep };
  writeFileSync(join(out, "report.json"), JSON.stringify(stamped, null, 2) + "\n");
  if (json) console.log(JSON.stringify(stamped, null, 2));
  else {
    const c = rep.counts;
    console.log(`garden: ${c.stale} stale doc refs, ${c.unusedDeps} unused deps, ${c.duplicates} duplicate blocks, ${c.deadExports} dead exports, ${c.largeModules} large modules`);
    console.log(`patterns: ${Object.entries(rep.patterns).map(([k, v]) => `${k} ${v}`).join(", ")}`);
    for (const i of rep.items.filter((x) => x.severity !== "low").slice(0, 25)) console.log(`  ${i.severity.toUpperCase()} ${i.kind}: ${i.where} ${i.detail}`);
    for (const pr of rep.proposals) console.log(`  PROPOSE ${pr}`);
    console.log(`report: .gea/garden/report.json (low-severity items only there)`);
  }
  const gate = arg("--fail-on", null);
  if (gate && !["low", "medium"].includes(gate)) usage(`--fail-on must be low or medium, not ${gate}`);
  const rank = { low: 1, medium: 2 };
  process.exit(gate && rep.items.some((i) => rank[i.severity] >= (rank[gate] ?? 99)) ? 1 : 0);
} else if (cmd === "handoff") {
  if (rest[0] !== "check" || !rest[1]) usage("handoff check <file>");
  const { checkHandoff } = await import("./lib/handofflib.mjs");
  const r = checkHandoff(readFileSync(rest[1], "utf8"));
  if (json) console.log(JSON.stringify(r, null, 2)); else { for (const e of r.errors) console.log(`FAIL ${e}`); console.log(r.ok ? "handoff: ok" : `handoff: ${r.errors.length} problem(s)`); }
  process.exit(r.ok ? 0 : 1);
} else if (cmd === "dashboard") {
  const { renderDashboard } = await import("./lib/dashboardlib.mjs");
  const { verifyChain } = await import("../../../scripts/gealib.mjs");
  const read = (...p) => { try { return JSON.parse(readFileSync(join(root, ...p), "utf8")); } catch { return null; } };
  const evDir = join(root, ".gea", "evidence");
  const evFiles = existsSync(evDir) ? readdirSync(evDir).filter((f) => f.endsWith(".json")).sort() : [];
  const parsed = evFiles.map((f) => [f, read(".gea", "evidence", f)]);
  const records = parsed.map(([, r]) => r).filter(Boolean);
  const unreadable = parsed.filter(([, r]) => !r).map(([f]) => `${f}: not valid JSON (corrupt, truncated or edited)`);
  const { findings } = mapFindings();
  const arch = spawnSync(node, [join(here, "gideon-verify.mjs"), "arch", "--json"], { encoding: "utf8" });
  let archJ = null; try { archJ = JSON.parse(arch.stdout); } catch {}
  const html = renderDashboard({
    generatedAt: new Date().toISOString().slice(0, 16).replace("T", " "), head: git("rev-parse", "--short", "HEAD"), branch: git("branch", "--show-current"),
    records, chainErrors: [...unreadable, ...verifyChain(records)], runtime: read(".gea", "runtime", "last.json"), garden: read(".gea", "garden", "report.json"),
    map: { fail: findings.filter((f) => f.level === "FAIL").length, warn: findings.filter((f) => f.level === "WARN").length }, arch: archJ,
  });
  const out = arg("--out", join(root, ".gea", "dashboard.html")); mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, html);
  console.log(`dashboard: ${records.length} record(s) -> ${out.replace(root, ".")}`);
} else if (cmd === "native") {
  // The real built app (Windows only), started with a throwaway data folder. NOT RUN anywhere else.
  const { runNative } = await import("./lib/native.mjs");
  const budgetFile = join(here, "runtime-budget.json");
  const r = await runNative({ root, navIds: navIds(), outDir: join(root, ".gea", "runtime"), budget: existsSync(budgetFile) ? JSON.parse(readFileSync(budgetFile, "utf8")) : {} });
  if (r.metrics) { mkdirSync(join(root, ".gea", "runtime"), { recursive: true }); writeFileSync(join(root, ".gea", "runtime", "native-last.json"), JSON.stringify({ at: new Date().toISOString(), status: r.status, metrics: r.metrics }, null, 2) + "\n"); }
  if (json) console.log(JSON.stringify(r, null, 2));
  else {
    console.log(`${r.status} native${r.reason ? `: ${r.reason}` : ""}`);
    for (const p of r.metrics?.probes ?? []) console.log(`  probe ${p.name}: ${p.ok ? "ok" : "FAILED"} ${p.detail ?? ""}`);
    for (const f of r.findings ?? []) console.log(`  ${f.level} ${f.message.split("\n")[0]}`);
  }
  process.exit(r.status === "PASS" ? 0 : r.status === "FAIL" ? 1 : 3);
} else if (cmd === "performance") {
  process.exit(callGea(["performance", ...(arg("--task") ? ["--task", arg("--task")] : []), ...(json ? ["--json"] : [])]));
} else if (cmd === "runtime") {
  // Serves dist/, opens it in a throwaway headless browser over CDP with a stubbed Tauri layer, walks every nav item, checks the budget.
  const { runRuntime } = await import("./lib/runtime.mjs");
  const budgetFile = join(here, "runtime-budget.json");
  const baseFile = join(root, ".gea", "runtime", "baseline.json");
  const r = await runRuntime({
    root, navIds: navIds(), outDir: join(root, ".gea", "runtime"),
    budget: existsSync(budgetFile) ? JSON.parse(readFileSync(budgetFile, "utf8")) : {},
    baseline: existsSync(baseFile) ? JSON.parse(readFileSync(baseFile, "utf8")) : null,
  });
  if (r.metrics && rest.includes("--baseline") && r.status === "PASS") { mkdirSync(dirname(baseFile), { recursive: true }); const { domNodes, loadMs, heapMB, longTasks } = r.metrics; writeFileSync(baseFile, JSON.stringify({ domNodes, loadMs, heapMB, longTasks }, null, 2) + "\n"); console.error(`runtime: baseline saved to ${baseFile.replace(root, ".")}`); }
  if (r.metrics) { mkdirSync(dirname(baseFile), { recursive: true }); writeFileSync(join(dirname(baseFile), "last.json"), JSON.stringify({ at: new Date().toISOString(), status: r.status, metrics: r.metrics }, null, 2) + "\n"); }
  if (json) console.log(JSON.stringify(r, null, 2));
  else {
    console.log(`${r.status} runtime${r.reason ? `: ${r.reason}` : ""}`);
    if (r.metrics) console.log(`  nav ${r.metrics.navFound.length}/${r.metrics.navFound.length + r.metrics.navMissing.length}, DOM ${r.metrics.domNodes}, load ${r.metrics.loadMs} ms, heap ${r.metrics.heapMB} MB, long tasks ${r.metrics.longTasks}, page errors ${r.metrics.pageErrors.length}`);
    for (const f of r.findings ?? []) console.log(`  ${f.level} ${f.message.split("\n")[0]}`);
    for (const f of r.shots ?? []) console.log(`  screenshot ${f.replace(root, ".")}`);
    console.log("  scope: web UI with a stubbed native layer. Native commands and the Tauri window are NOT covered.");
  }
  process.exit(r.status === "PASS" ? 0 : r.status === "FAIL" ? 1 : 3);
} else if (cmd === "snapshot") {
  const files = git("ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0").filter(Boolean).filter((f) => !f.startsWith(".gea/") && !f.startsWith(".worktrees/"));
  const hashes = {};
  for (const f of files) { try { hashes[f] = sha(readFileSync(join(root, f))); } catch {} }
  const rec = { schema: "gideon-verify.snapshot/1", task: arg("--task", "adhoc"), at: new Date().toISOString(), head: git("rev-parse", "HEAD"), branch: git("branch", "--show-current"), fileCount: Object.keys(hashes).length, treeHash: sha(JSON.stringify(Object.entries(hashes).sort())), files: hashes };
  const d = join(root, ".gea", "snapshots"); mkdirSync(d, { recursive: true });
  const p = join(d, `snap-${rec.at.replace(/[-:.]/g, "").slice(0, 15)}-${rec.task}.json`);
  writeFileSync(p, JSON.stringify(rec, null, 2) + "\n");
  console.log(`snapshot: ${rec.fileCount} files, tree ${rec.treeHash}, ${p.replace(root, ".")}`);
} else if (cmd === "report") {
  process.exit(callGea(["report", ...rest]));
} else usage(`unknown command ${cmd}`);
