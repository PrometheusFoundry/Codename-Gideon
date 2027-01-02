#!/usr/bin/env node
// Local CI gate. GitHub Actions is off for this repo (no paid minutes, the maintainer 2026-12-11), so this is the check
// that must pass before a branch ships. Same steps as .github/workflows/rust.yml, run on this machine.
//   npm run gate            type-check, lint (oxlint, errors fail; warnings are a backlog), architecture rules (GEA), tests, vite build, Rust tests (gideon-core)
//   npm run gate -- --fast  type-check and tests only
// Exit 0 only when every step passed. A step whose tool is missing (cargo) is reported NOT RUN and fails the gate.
// No shell: every command is an argument list.
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const unknown = args.filter((a) => a !== "--fast");
if (unknown.length) { console.error(`gate: unknown option ${unknown[0]}\nusage: gate.mjs [--fast]`); process.exit(2); }
const fast = args.includes("--fast");
const node = process.execPath;
const bin = (p) => join(root, "node_modules", ...p.split("/"));

const steps = [
  ["type-check", node, [bin("typescript/bin/tsc"), "--noEmit"]],
  ["lint (oxlint)", node, [bin("oxlint/bin/oxlint"), "src", "scripts", "tests"]],
  ["architecture rules", node, [join("skills", "engineering", "verification", "gideon-verify.mjs"), "arch"]],
  ["secscan (secrets, personal info)", node, [join("scripts", "secscan.mjs")]],
  ["tests", node, ["--test", "--experimental-strip-types", "tests/*.test.ts"]],
  ...(fast ? [] : [
    ["vite build", node, [bin("vite/bin/vite.js"), "build"]],
    ["rust tests", "cargo", ["test", "--manifest-path", join("src-tauri", "Cargo.toml"), "-p", "gideon-core", "-p", "gideon-agentd"]],
  ]),
];

const results = [];
for (const [name, cmd, argv] of steps) {
  const t = Date.now();
  console.log(`\n== gate: ${name}`);
  const r = spawnSync(cmd, argv, { cwd: root, stdio: "inherit" });
  const status = r.error ? (r.error.code === "ENOENT" ? "NOT RUN" : "FAILED") : r.status === 0 ? "PASS" : "FAILED";
  results.push({ name, status, exit: r.error ? r.error.code : r.status, secs: Math.round((Date.now() - t) / 1000) });
}
console.log("\n== gate summary");
for (const r of results) console.log(`${r.status.padEnd(8)} ${r.name} (exit ${r.exit}, ${r.secs}s)`);
const ok = results.every((r) => r.status === "PASS");
console.log(ok ? "gate: PASS" : "gate: FAIL");
if (!ok) proposeFailure(results.find((r) => r.status !== "PASS").name);
process.exit(ok ? 0 : 1);

// The one wired GEA hook: a failed gate leaves a PROPOSAL ("reproduce and diagnose"), nothing more. It writes one git-ignored file under
// .gea/proposals/, runs no fix, and a person still approves it (docs/gea/hooks.md). Any problem here is ignored: the gate result stands.
function proposeFailure(check) {
  try {
    const ref = spawnSync("git", ["branch", "--show-current"], { cwd: root, encoding: "utf8" }).stdout.trim() || "detached";
    const r = spawnSync(node, [join("scripts", "gea.mjs"), "propose", "ci-failure", "--ref", ref, "--check", check], { cwd: root, encoding: "utf8" });
    const line = (r.stdout ?? "").split("\n").find((l) => /^(PROPOSED|DUPLICATE)/.test(l));
    if (line) console.log(`gate: ${line.trim()} (a proposal only; see \`npm run gea -- proposals\`)`);
  } catch { /* the gate result is already printed */ }
}
