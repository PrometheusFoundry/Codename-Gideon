#!/usr/bin/env node
// Benchmark runner: node scripts/bench/run.mjs --label before [--tasks 1,2] [--model sonnet] [--hint file|text] [--layer] [--budget 0.5] [--run-cap 4] [--dry] [--selfcheck] [--keep]
// Runs each task in a fresh temp copy of fixture/ with `claude -p`, using the real ROSTER and contract from src/mission.ts.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { engineeringHint } from "../../src/capabilities/select.ts";
import { loadMission, parseClaudeJson, scoreReview, parseTap, sumRecords, UNKNOWN } from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const { values: o } = (await import("node:util")).parseArgs({ options: {
  label: { type: "string" }, tasks: { type: "string" }, model: { type: "string", default: "sonnet" }, hint: { type: "string" },
  budget: { type: "string" }, "run-cap": { type: "string", default: "4" }, mission: { type: "string", default: path.join(here, "../../src/mission.ts") },
  layer: { type: "boolean", default: false }, // add the engineering layer's own briefs for each task, as the app does
  dry: { type: "boolean", default: false }, selfcheck: { type: "boolean", default: false }, keep: { type: "boolean", default: false },
} });
if (!o.label || !/^[\w.-]+$/.test(o.label)) { console.error("--label <name> is required (letters, digits, . _ -)"); process.exit(2); }

const spec = JSON.parse(fs.readFileSync(path.join(here, "tasks.json"), "utf8"));
const want = o.tasks ? o.tasks.split(",").map(Number) : spec.tasks.map((t) => t.id);
const tasks = spec.tasks.filter((t) => want.includes(t.id));
if (!tasks.length) { console.error("no matching tasks"); process.exit(2); }
const runCap = Number(o["run-cap"]);
const hint = o.hint ? (fs.existsSync(o.hint) ? fs.readFileSync(o.hint, "utf8") : o.hint).trim() : "";

const git = (cwd, ...a) => spawnSync("git", ["-c", "user.name=bench", "-c", "user.email=bench@example.invalid", ...a], { cwd, encoding: "utf8" });

// The claude flags were checked against `claude --help` (v2.1.x): -p, --output-format stream-json, --max-budget-usd, --permission-mode,
// --agents <json-or-file>, --append-system-prompt-file, --allowedTools, --setting-sources, --strict-mcp-config, --no-session-persistence.
// acceptEdits allows edits in the working directory only; Bash is limited to the allowlist. Nothing bypasses permissions.
// This is not a sandbox: the agent can still run a test file it wrote with `node --test`, and that code runs with the child environment (secret-named variables are removed below).
const ALLOW = ["Bash(node --test:*)", "Bash(npm test:*)", "Bash(git status:*)", "Bash(git diff:*)", "Bash(git log:*)", "Bash(git show:*)", "Bash(git add:*)", "Bash(git commit:*)"];
export function claudeArgs({ model, budget, agentsFile, contractFile }) {
  return ["-p", "--output-format", "stream-json", "--verbose", "--model", model, "--max-budget-usd", String(budget), "--permission-mode", "acceptEdits",
    "--agents", agentsFile, "--append-system-prompt-file", contractFile, "--setting-sources", "project", "--strict-mcp-config", "--no-session-persistence",
    "--disallowedTools", "WebFetch", "WebSearch", "--allowedTools", ...ALLOW];
}

function runCheck(proj, check, resultText) {
  if (check.kind === "review") {
    const s = scoreReview(resultText, check);
    return { passed: s.found.length === s.score.total && s.falsePositives.length === 0, score: s.score, found: s.found, missed: s.missed, falsePositives: s.falsePositives };
  }
  const dir = path.join(proj, "__hidden__");
  fs.mkdirSync(dir, { recursive: true });
  for (const f of check.files) fs.copyFileSync(path.join(here, "hidden", f), path.join(dir, f));
  const r = spawnSync(process.execPath, ["--test", "--test-reporter=tap", ...check.files.map((f) => path.join("__hidden__", f))], { cwd: proj, encoding: "utf8", timeout: 120000 });
  fs.rmSync(dir, { recursive: true, force: true });
  const tap = parseTap(r.stdout ?? "");
  const missing = check.requireFile && !fs.existsSync(path.join(proj, check.requireFile));
  if (!tap) return { passed: UNKNOWN, score: UNKNOWN, note: "test output not parsable" };
  return { passed: tap.fail === 0 && tap.pass > 0 && !missing, score: { found: tap.pass, total: tap.total }, ...(missing ? { note: `${check.requireFile} missing` } : {}) };
}

function fresh(base, task) {
  const proj = path.join(base, `task-${task.id}`);
  fs.cpSync(path.join(here, "fixture"), proj, { recursive: true });
  for (const [dst, src] of Object.entries(task.files ?? {})) fs.copyFileSync(path.join(here, src), path.join(proj, dst));
  git(proj, "init", "-q"); git(proj, "add", "-A"); git(proj, "commit", "-q", "-m", "fixture");
  return proj;
}

if (o.selfcheck) { // hidden checks against the untouched fixture: test tasks should fail, review tasks score 0
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "gbench-self-"));
  for (const t of tasks) { const p = fresh(base, t); const c = t.phases.at(-1).check; console.log(`task ${t.id} ${t.name}:`, JSON.stringify(runCheck(p, c, ""))); }
  fs.rmSync(base, { recursive: true, force: true });
  process.exit(0);
}

const { roster, contract } = await loadMission(fs.readFileSync(o.mission, "utf8"));
const base = fs.mkdtempSync(path.join(os.tmpdir(), `gbench-${o.label}-`));
const agentsFile = path.join(base, "agents.json"), contractFile = path.join(base, "contract.md");
fs.writeFileSync(agentsFile, JSON.stringify(roster)); fs.writeFileSync(contractFile, contract);
console.log(`label=${o.label} model=${o.model} tasks=${tasks.map((t) => t.id)} runCap=$${runCap} roster=${Object.keys(roster).length} agents, contract ${contract.length} chars${hint ? ", hint on" : ""}${o.layer ? ", engineering layer on" : ""}${o.dry ? " (DRY)" : ""}`);

const outFile = path.join(here, "results", `${o.label}.json`);
const rec = { label: o.label, model: o.model, startedAt: new Date().toISOString(), hint: o.layer ? "layer" : hint ? "yes" : "no", runCapUsd: runCap, tasks: {} };
let spent = 0;
// claude login keeps its own credential file, so secret-named variables are not needed by the child.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL/i.test(k) && k !== "CLAUDECODE" && k !== "CLAUDE_CODE_ENTRYPOINT"));

for (const t of tasks) {
  const cap = Number(o.budget ?? t.maxBudgetUsd ?? spec.defaultBudgetUsd);
  if (o.dry) { console.log(`task ${t.id} ${t.name}: ${t.phases.length} phase(s), cap $${cap}\n  claude ${claudeArgs({ model: o.model, budget: cap, agentsFile: "<agents.json>", contractFile: "<contract.md>" }).join(" ")}`); continue; }
  if (spent >= runCap) { rec.tasks[t.id] = { name: t.name, status: "skipped: run cap reached" }; console.log(`task ${t.id}: skipped, run cap reached`); continue; }
  const proj = fresh(base, t), phases = [];
  let left = cap, lastText = "", noJson = false;
  for (const [i, ph] of t.phases.entries()) {
    const t0 = Date.now();
    const r = spawnSync("claude", claudeArgs({ model: o.model, budget: Math.max(0.01, left).toFixed(3), agentsFile, contractFile }), { cwd: proj, input: ph.prompt + (hint ? `\n\nHint: ${hint}` : "") + (o.layer ? engineeringHint(ph.prompt) : ""), encoding: "utf8", env, timeout: 900000, maxBuffer: 64 << 20 });
    const mode = /"permissionMode":"(\w+)"/.exec(r.stdout ?? "")?.[1];
    if (mode && mode !== "acceptEdits") { console.error(`Stopped: Claude Code started in "${mode}" mode, not acceptEdits, so it cannot edit the test project. Run this from a normal terminal, not from inside a Claude session.`); process.exit(3); }
    let p;
    try { p = parseClaudeJson(r.stdout); if (p.infraFailure) { noJson = true; p.stderr = p.text.slice(0, 300); } } catch { p = null; noJson = true; }
    const rr = p ?? { isError: true, subtype: "no json", text: "", durationMs: Date.now() - t0, turns: UNKNOWN, costUsd: UNKNOWN, tokens: { in: UNKNOWN, out: UNKNOWN, cacheCreate: UNKNOWN, cacheRead: UNKNOWN }, models: UNKNOWN, subAgents: UNKNOWN };
    if (!p) rr.stderr = (r.stderr ?? "").slice(0, 300) || String(r.error ?? "");
    if (p) rr.durationMs = Date.now() - t0; // wall clock: the reported time is the last turn only
    lastText = rr.text; if (noJson && !rr.stderr) rr.stderr = String(r.error ?? "");
    const chk = noJson ? { passed: UNKNOWN, score: UNKNOWN } : runCheck(proj, ph.check, rr.text);
    phases.push({ phase: i + 1, ...rr, text: undefined, check: chk });
    // Unknown cost: count the whole task cap against the run cap, so the cap still holds.
    const c = typeof rr.costUsd === "number" ? rr.costUsd : left;
    spent += c; left -= c;
    console.log(`task ${t.id} phase ${i + 1}: ${rr.subtype} ${Math.round((typeof rr.durationMs === "number" ? rr.durationMs : 0) / 1000)}s $${rr.costUsd} check=${JSON.stringify(chk.score)}`);
    if (noJson || left <= 0.01) break;
  }
  const last = phases.at(-1), sum = sumRecords(phases);
  const firstCheck = phases[0].check;
  rec.tasks[t.id] = {
    name: t.name, category: t.category, status: noJson ? "error" : phases.every((x) => !x.isError) ? "ok" : phases.map((x) => x.subtype).join("/"),
    ...sum, models: [...new Set(phases.flatMap((x) => (Array.isArray(x.models) ? x.models : [])))].join(",") || UNKNOWN, subAgents: UNKNOWN,
    passed: last.check.passed, score: last.check.score,
    ...(last.check.found ? { defectsFound: last.check.found, defectsMissed: last.check.missed, falsePositives: last.check.falsePositives } : {}),
    ...(t.handoff ? { handoffSuccess: noJson ? UNKNOWN : phases.length === t.phases.length && firstCheck.passed === true && last.check.passed === true } : {}),
    phases,
  };
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify({ ...rec, totalCostUsd: spent }, null, 2));
}
if (!o.dry) { rec.totalCostUsd = spent; fs.writeFileSync(outFile, JSON.stringify(rec, null, 2)); console.log(`wrote ${outFile}; total $${spent.toFixed(3)}`); }
if (!o.keep) fs.rmSync(base, { recursive: true, force: true }); else console.log("kept", base);
