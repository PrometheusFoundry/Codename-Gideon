// One-job-per-skill check, an idea from Noodle's skill guidance (reference only, no code copied).
// Usage: node scripts/skilllint.mjs [dir ...]   default: .claude/skills
// A skill must have a name and a description. The description must say when it runs
// in one sentence with at most one " and ". Exit 1 if any skill fails.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function parseFrontmatter(text) {
  const m = text.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---/);
  if (!m) return null;
  const out = {};
  const lines = m[1].split("\n");
  for (let i = 0; i < lines.length; i++) {
    const kv = lines[i].match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (!kv) continue;
    let v = kv[2];
    if (/^[>|][+-]?$/.test(v)) { // block scalar: take the indented lines
      const buf = [];
      while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) buf.push(lines[++i].trim());
      v = buf.join(" ");
    }
    out[kv[1]] = v.replace(/^["']|["']$/g, "").trim();
  }
  return out;
}

export function lintSkill(text) {
  const fm = parseFrontmatter(text);
  if (!fm) return ["no frontmatter"];
  const problems = [];
  if (!fm.name) problems.push("missing name");
  if (!fm.description) { problems.push("missing description"); return problems; }
  const first = fm.description.split(/(?<=[.!?])\s+/)[0];
  const ands = (first.match(/\band\b/gi) || []).length;
  if (ands > 1) problems.push(`first sentence has ${ands} "and": likely more than one job, split it`);
  return problems;
}

export function lintDirs(dirs) {
  const res = [];
  for (const d of dirs) {
    if (!fs.existsSync(d)) continue;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name, "SKILL.md");
      if (e.isDirectory() && fs.existsSync(f)) res.push({ file: f, problems: lintSkill(fs.readFileSync(f, "utf8")) });
    }
  }
  return res;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dirs = process.argv.length > 2 ? process.argv.slice(2) : [".claude/skills"];
  const res = lintDirs(dirs);
  for (const r of res) console.log(`${r.problems.length ? "FAIL" : "ok  "} ${r.file}${r.problems.length ? ": " + r.problems.join("; ") : ""}`);
  if (!res.length) console.log("skilllint: no skills found");
  process.exit(res.some((r) => r.problems.length) ? 1 : 0);
}
