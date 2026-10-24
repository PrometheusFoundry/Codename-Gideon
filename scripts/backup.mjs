// Full-history repo backup outside %APPDATA% (a private GitHub repo is not a backup).
// Usage: node scripts/backup.mjs [dir]   default: %USERPROFILE%\OneDrive\Backups\Codename-Gideon
// Writes codename-gideon-<YYYY-MM-DD>.bundle, verifies it, keeps the newest 8.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const oneDrive = path.join(os.homedir(), "OneDrive");
if (!process.argv[2] && !fs.existsSync(oneDrive)) { console.error(`backup FAILED: ${oneDrive} not found; pass a folder`); process.exit(1); }
const dir = process.argv[2] || path.join(oneDrive, "Backups", "Codename-Gideon");
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `codename-gideon-${new Date().toISOString().slice(0, 10)}.bundle`);
const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url))); // bundle this repo, whatever the shell's cwd
const git = (...a) => execFileSync("git", a, { encoding: "utf8", cwd: repo });
git("bundle", "create", file, "--all");
git("bundle", "verify", file);
const old = fs.readdirSync(dir).filter((f) => /^codename-gideon-.*\.bundle$/.test(f)).sort().slice(0, -8);
for (const f of old) fs.rmSync(path.join(dir, f));
console.log(`backup ok: ${file} (${fs.statSync(file).size} bytes)${old.length ? `, removed ${old.length} old` : ""}`);
console.log(`restore: git clone "${file}" codename-gideon`);
