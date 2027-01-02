#!/usr/bin/env node
// Release security gate. Runs the automated checks and then STOPS for a person. It never hardens, installs, pushes or publishes.
//   node scripts/releasegate.mjs [--skip-gate]
// Steps: (1) secscan history + tree, strict (TruffleHog required); (2) npm run gate (unless --skip-gate); (3) no source maps or
// debug databases in dist/ or the bundle folders; (4) SHA-256 inventory of the built artifacts, saved to .security-reports/ (git-ignored,
// local only, never commit it); (5) prints the BLA dry-run recipe for a person to run and approve.
// Exit 0 means the automated checks passed. It is never a release approval: bla apply, install and publish need the maintainer.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const node = process.execPath;
const skipGate = process.argv.includes("--skip-gate");
const results = [];
const step = (name, status, note = "") => { results.push({ name, status }); console.log(`${status.padEnd(8)} ${name}${note ? " - " + note : ""}`); };
const run = (name, cmd, args) => {
  console.log(`\n== ${name}`);
  const r = spawnSync(cmd, args, { cwd: root, stdio: "inherit", shell: false });
  step(name, r.error ? (r.error.code === "ENOENT" ? "NOT RUN" : "FAILED") : r.status === 0 ? "PASS" : "FAILED");
};

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "node_modules" && e.name !== "deps" && e.name !== "build" && e.name !== ".fingerprint" && e.name !== "incremental") walk(p, out); } else out.push(p);
  }
  return out;
}
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

run("secscan history (strict)", node, ["scripts/secscan.mjs", "--history", "--strict"]);
run("secscan tree (strict)", node, ["scripts/secscan.mjs", "--tree", "--strict"]);
if (skipGate) step("npm run gate", "SKIPPED", "not a release check when skipped");
else run("npm run gate", node, ["scripts/gate.mjs"]);

// Debug material that must not ship.
const roots = [join(root, "dist"), join(root, "src-tauri", "target", "release", "bundle")];
const leaks = roots.flatMap((d) => walk(d)).filter((p) => /\.(map|pdb)$/i.test(p));
if (!roots.some(existsSync)) step("build output present", "NOT RUN", "run npm run build / tauri build first");
else step("no source maps or debug databases in build output", leaks.length ? "FAILED" : "PASS", leaks.map((p) => relative(root, p)).join(", "));

// Hash inventory (own bundle + installers), local report only.
const arts = roots.flatMap((d) => walk(d)).filter((p) => /[\\/]assets[\\/]index-[^\\/]+\.js$|setup\.exe$|\.msi$|\.exe$/i.test(p));
if (arts.length) {
  const dir = join(root, ".security-reports"); mkdirSync(dir, { recursive: true });
  const lines = arts.map((p) => `${sha(p)}  ${statSync(p).size}  ${relative(root, p).replace(/\\/g, "/")}`);
  const file = join(dir, `artifacts-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`);
  writeFileSync(file, lines.join("\n") + "\n");
  step("artifact hash inventory", "PASS", `${arts.length} file(s) -> ${relative(root, file).replace(/\\/g, "/")}`);
} else step("artifact hash inventory", "NOT RUN", "no artifacts found");

const bad = results.filter((r) => r.status === "FAILED" || r.status === "NOT RUN");
console.log("\n== release security gate summary");
for (const r of results) console.log(`${r.status.padEnd(8)} ${r.name}`);
console.log(`\nAnti-REA hardening is a person's decision. Next, run by hand, in this order (see docs/integrations/bla-assessment.md):
  1. bla_harden { directory: "./dist", allow_lane_independent: true, exclude: [every file except assets/index-*.js], dry_run: true }
  2. review the dry run; apply only on a throwaway build, keep the originals, run the tests on the hardened build
  3. compare the hashes before and after; restore is available (restore: true)
BLA makes analysis harder and dearer. It does not make reverse engineering impossible.`);
if (bad.length) { console.log(`\nRELEASE BLOCKED: ${bad.length} check(s) failed or did not run. Review them first.`); process.exit(1); }
console.log("\nAutomated checks passed. This is NOT a release approval: a person reviews and approves before any publish or hardening apply.");
