// Design anti-slop check: runs the Impeccable detector (Apache-2.0, offline, no LLM) over src/ and
// compares against a ratchet baseline. Fails only when a finding type gets WORSE than docs/design/check-baseline.json.
// Usage: npm run design:check            (report + ratchet)
//        npm run design:check -- --update (rewrite the baseline after a deliberate cleanup)
// Note: the detector's engine binary ships as a platform package (@impeccable/cli-<os>-<arch>, an optional dependency locked in
// package-lock.json); if it is missing, the CLI downloads it from the Impeccable GitHub release and verifies its SHA-256 against the
// pinned checksum file. Telemetry is forced off here. Dev tool only, never shipped in the app.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative } from "node:path";

const root = join(fileURLToPath(import.meta.url), "..", "..");
const bin = join(root, "node_modules", "impeccable", "cli", "bin", "cli.js");
const baselineFile = join(root, "docs", "design", "check-baseline.json");
if (!existsSync(bin)) { console.error("impeccable is not installed (run npm ci --ignore-scripts). Nothing checked."); process.exit(2); }

const r = spawnSync(process.execPath, [bin, "detect", "src", "--json"], {
  cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
  env: { ...process.env, IMPECCABLE_TELEMETRY: "off" },
});
let findings;
try { findings = JSON.parse(r.stdout || "[]"); } catch { console.error("Could not read detector output.\n" + (r.stderr || r.stdout || "").slice(0, 800)); process.exit(2); }

const counts = {};
for (const f of findings) counts[f.antipattern] = (counts[f.antipattern] || 0) + 1;
for (const f of findings) console.log(`${f.severity.padEnd(9)} ${f.antipattern.padEnd(26)} ${relative(root, f.file)}:${f.line}  ${f.snippet ?? ""}`);
console.log(`\n${findings.length} finding(s):`, JSON.stringify(counts));

if (process.argv.includes("--update")) {
  writeFileSync(baselineFile, JSON.stringify(Object.fromEntries(Object.entries(counts).sort()), null, 2) + "\n");
  console.log("Baseline updated."); process.exit(0);
}
const base = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, "utf8")) : {};
const worse = Object.entries(counts).filter(([k, n]) => n > (base[k] ?? 0));
if (worse.length) { console.error("\nWorse than baseline: " + worse.map(([k, n]) => `${k} ${base[k] ?? 0} -> ${n}`).join(", ")); process.exit(1); }
console.log("Not worse than baseline. Fix old findings when you touch those rules, then run with --update.");
