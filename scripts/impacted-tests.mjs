#!/usr/bin/env node
// Print the tests/*.test.ts files worth running for a set of changed paths (args, or --base <ref> for git diff).
// Exit 0 with the list (maybe empty), 3 with "ALL" when the change can affect anything, 2 on bad usage.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const usage = (m) => { console.error(`impacted-tests: ${m}\nusage: impacted-tests.mjs <path>... | --base <ref>`); process.exit(2); };
const args = process.argv.slice(2);
let paths = args;
if (args[0] === "--base") {
  if (args.length !== 2 || !args[1] || args[1].startsWith("-")) usage("--base needs one ref");
  try { paths = execFileSync("git", ["diff", "--name-only", `${args[1]}...HEAD`], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean); }
  catch { usage(`git diff failed for ${args[1]}`); }
}
if (!paths.length && args[0] !== "--base") usage("no paths given");
paths = paths.map((p) => p.replace(/\\/g, "/"));
for (const p of paths) if (p.startsWith("-") || p.split("/").includes("..")) usage(`refused path ${p}`);

const ALL = [/^package(-lock)?\.json$/, /^tsconfig[^/]*\.json$/, /^vite\.config\./, /^scripts\//, /^tests\/fixtures\//, /^tests\/parity\//, /^src-tauri\//, /^\.github\//];
const NONE = [/^docs\//, /\.md$/i, /\.(png|jpe?g|gif|svg|ico|webp)$/i];
const testsDir = join(root, "tests");
const tests = readdirSync(testsDir).filter((f) => f.endsWith(".test.ts"));
const out = new Set();
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const importRe = (stem) => new RegExp(`${stem}(\\.tsx?)?["']`);
const srcDir = join(root, "src");
const srcFiles = readdirSync(srcDir).filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".d.ts"));
const srcCache = new Map();
const srcText = (f) => srcCache.get(f) ?? srcCache.set(f, readFileSync(join(srcDir, f), "utf8")).get(f);
for (const p of paths) {
  if (ALL.some((r) => r.test(p))) { console.error(`impacted-tests: ${p} can affect every test`); console.log("ALL"); process.exit(3); }
  if (NONE.some((r) => r.test(p))) continue;
  let m;
  if ((m = /^tests\/([^/]+\.test\.ts)$/.exec(p))) { out.add(`tests/${m[1]}`); continue; }
  if ((m = /^src\/(.+)\.tsx?$/.exec(p))) {
    // The module and every src module that imports it, directly or through others (top-level src/ only).
    const mods = new Set([m[1]]);
    for (let grew = true; grew;) {
      grew = false;
      for (const f of srcFiles) {
        const name = f.replace(/\.tsx?$/, "");
        if (!mods.has(name) && [...mods].some((b) => importRe(`\\./${esc(b)}`).test(srcText(f)))) { mods.add(name); grew = true; }
      }
    }
    for (const base of mods) {
      if (existsSync(join(testsDir, `${base}.test.ts`))) out.add(`tests/${base}.test.ts`);
      const imp = importRe(`/src/${esc(base)}`);
      for (const t of tests) if (imp.test(readFileSync(join(testsDir, t), "utf8"))) out.add(`tests/${t}`);
    }
    continue;
  }
  console.error(`impacted-tests: unknown path ${p}`); console.log("ALL"); process.exit(3);
}
for (const t of [...out].sort()) console.log(t);
