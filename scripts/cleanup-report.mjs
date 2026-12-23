// Read-only storage report. Deletes nothing. Usage: npm run cleanup:report
// Flags any generated dir over 5 GB and total build artifacts over 10 GB (CLAUDE.md, "Storage and cleanup").
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const GB = 1024 ** 3;
const SINGLE = 5 * GB, TOTAL = 10 * GB;
// Generated dirs only. Never list source, .git, fixtures, docs or app data here.
const GENERATED = ["src-tauri/target/debug", "src-tauri/target/release", "src-tauri/target/tmp", "src-tauri/target", "dist"];

export function dirSize(dir) {
  let n = 0;
  let ents;
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return 0; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    try {
      if (e.isSymbolicLink()) continue; // never follow links or junctions
      n += e.isDirectory() ? dirSize(p) : fs.statSync(p).size;
    } catch { /* file vanished or unreadable: skip */ }
  }
  return n;
}
export const fmt = (b) => (b >= GB ? (b / GB).toFixed(2) + " GB" : (b / 1048576).toFixed(0) + " MB");

export function report(roots) {
  const rows = [];
  for (const root of roots) for (const g of GENERATED) {
    const p = path.join(root, g);
    if (fs.existsSync(p)) rows.push({ path: p, bytes: dirSize(p), top: g === "src-tauri/target" || g === "dist" });
  }
  // Total counts each tree once: the target dir already holds debug/release/tmp.
  const total = rows.filter((r) => r.top).reduce((a, r) => a + r.bytes, 0);
  return { rows, total };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  let roots = [repo];
  try {
    roots = execFileSync("git", ["worktree", "list", "--porcelain"], { cwd: repo, encoding: "utf8" })
      .split("\n").filter((l) => l.startsWith("worktree ")).map((l) => l.slice(9));
  } catch { /* not a git checkout: report this folder only */ }
  const s = fs.statfsSync(repo);
  console.log(`disk free: ${fmt(s.bavail * s.bsize)} of ${fmt(s.blocks * s.bsize)}`);
  const { rows, total } = report(roots);
  for (const r of rows.sort((a, b) => b.bytes - a.bytes)) console.log(`${fmt(r.bytes).padStart(10)}  ${r.bytes > SINGLE ? "FLAG>5GB " : "         "}${r.path}`);
  console.log(`build artifacts total (target + dist): ${fmt(total)}${total > TOTAL ? "  FLAG>10GB" : ""}`);
  console.log("read-only: nothing deleted");
}
