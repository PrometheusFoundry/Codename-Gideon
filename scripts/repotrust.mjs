#!/usr/bin/env node
// Repository trust check: look at a folder as DATA and say what would run if someone opened, installed or built it.
//   node scripts/repotrust.mjs <folder> [--json] [--url <origin-url>]
// It reads files. It never runs anything from the folder, never follows symlinks, never installs, and never writes.
// Exit 0 clean, 3 review, 1 blocked, 2 incomplete or usage error. The rules live in src/repotrust.ts.
import { lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { assessRepo, checkOrigin } from "../src/repotrust.ts";

const args = process.argv.slice(2), ui = args.indexOf("--url"), dir = args.find((a, i) => !a.startsWith("--") && i !== ui + 1 || (ui < 0 && !a.startsWith("--")));
if (!dir) { console.error("usage: node scripts/repotrust.mjs <folder> [--json] [--url <origin-url>]"); process.exit(2); }
const MAX_FILE = 512 * 1024, MAX_FILES = 20000, SKIP = new Set(["node_modules", ".git"]);
const files = []; let complete = true;
const walk = (d) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    if (files.length >= MAX_FILES) { complete = false; return; }
    const full = join(d, e.name), rel = relative(dir, full).split(sep).join("/");
    if (e.name === ".git" && d === dir) { try { for (const h of readdirSync(join(full, "hooks"))) files.push({ path: `.git/hooks/${h}`, size: 1 }); } catch {} continue; }
    if (SKIP.has(e.name)) continue;
    const st = lstatSync(full);
    if (st.isSymbolicLink()) { files.push({ path: rel, symlink: readlinkSync(full) }); continue; }
    if (st.isDirectory()) { walk(full); continue; }
    if (!st.isFile()) continue;
    if (st.size > MAX_FILE) { files.push({ path: rel, size: st.size }); continue; }
    try { const b = readFileSync(full); files.push({ path: rel, size: st.size, text: b.includes(0) ? undefined : b.toString("utf8") }); } catch { files.push({ path: rel, unreadable: true }); }
  }
};
walk(dir);
// HEAD is read from the files, never by running git: git reads the folder's own config, and a hostile config can name a program to run.
let origin; try {
  const head = readFileSync(join(dir, ".git", "HEAD"), "utf8").trim(); let commit = head;
  const ref = /^ref:\s*(\S+)/.exec(head)?.[1];
  if (ref && !ref.includes("..")) { try { commit = readFileSync(join(dir, ".git", ref), "utf8").trim(); } catch { commit = new RegExp(`^([0-9a-f]{40}) ${ref.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m").exec(readFileSync(join(dir, ".git", "packed-refs"), "utf8"))?.[1] ?? ""; } }
  if (/^[0-9a-f]{40}$/.test(commit)) origin = { commit, url: ui >= 0 ? args[ui + 1] : undefined };
} catch {}
const report = assessRepo({ files, origin, complete });
const originCheck = origin?.url ? checkOrigin(origin.url) : undefined;
if (args.includes("--json")) console.log(JSON.stringify({ ...report, origin: originCheck }, null, 2));
else {
  console.log(`repotrust: ${report.verdict.toUpperCase()}  read=${report.read}  execute=${report.execute}  (${files.length} files)`);
  for (const f of report.findings) console.log(`  [${f.severity}] ${f.path}${f.line ? ":" + f.line : ""}  ${f.title}  (runs: ${f.runs})`);
  for (const n of report.notModeled) console.log(`  [not modeled] ${n}`);
  if (originCheck?.problems.length) console.log(`  origin: ${originCheck.problems.join("; ")}`);
}
process.exit({ clean: 0, review: 3, blocked: 1, incomplete: 2 }[report.verdict]);
