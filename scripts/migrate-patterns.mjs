#!/usr/bin/env node
// One-off (Phase 1 of docs/research/second-brain-implementation-plan.md): turn each project's vault Patterns.md entries into
// `pattern` memory notes from an agent (status inferred), through the same gate as `gideon memory propose`.
// Dry run by default: prints what it would write. Pass --write to write. Needs Node 22.6+:
//   node --experimental-strip-types scripts/migrate-patterns.mjs --vault "<vault dir>" [--write]
// Run it from outside the Claude Desktop package (see CLAUDE.md, install safety), and back up the vault's Gideon folder first.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { memoryCommand, patternProposals } from "../src/memorycli.ts";

const args = process.argv.slice(2);
const vault = args[args.indexOf("--vault") + 1];
const write = args.includes("--write");
if (!args.includes("--vault") || !vault || !existsSync(join(vault, "Gideon"))) {
  console.error('Use: node --experimental-strip-types scripts/migrate-patterns.mjs --vault "<vault dir>" [--write]');
  process.exit(2);
}

const walk = (dir) => (existsSync(dir) ? readdirSync(dir).flatMap((n) => {
  if (n.startsWith(".")) return [];
  const p = join(dir, n);
  return statSync(p).isDirectory() ? walk(p).map((r) => `${n}/${r}`) : n.endsWith(".md") ? [n] : [];
}) : []);
const io = {
  list: async (root) => walk(root),
  read: async (p) => { try { return readFileSync(p, "utf8"); } catch (e) { if (e.code === "ENOENT") return ""; throw e; } },
  write: async (p, text) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); },
};

const projectsDir = join(vault, "Gideon", "Projects");
let total = 0;
for (const project of existsSync(projectsDir) ? readdirSync(projectsDir) : []) {
  const file = join(projectsDir, project, "Patterns.md");
  if (!existsSync(file)) continue;
  for (const p of patternProposals(readFileSync(file, "utf8"), project)) {
    total++;
    if (!write) { console.log(`[dry run] ${project}  ${p.subject}: ${p.claim.slice(0, 120)}`); continue; }
    const who = { vault, project, by: "migrate-patterns" };
    console.log(`${project}  ${p.subject}: ${await memoryCommand(io, who, ["propose", p.claim], { type: "pattern", subject: p.subject, kind: "agent" })}`);
  }
}
console.log(`${total} pattern entr${total === 1 ? "y" : "ies"} ${write ? "proposed" : "found (dry run; pass --write to write)"}.`);
