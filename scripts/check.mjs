// Deterministic repo + vault checker. No dependencies.
// Usage: node scripts/check.mjs [repo|vault|all] [--root <dir>] [--vault <dir>]
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import os from "node:os";

const DEFAULT_VAULT = process.env.GIDEON_VAULT || path.join(os.homedir(), "Documents", "Obsidian Vault");
const DEFAULT_EXCLUDE = ["client OS Graph", ".obsidian", ".trash"];
const REQUIRED = ["AGENTS.md", "HANDOFF.md", "CLAUDE.md", "README.md"];
const SECRETS = [
  /nvapi-[A-Za-z0-9_-]{20,}/, /sk-ant-[A-Za-z0-9_-]{20,}/, /ghp_[A-Za-z0-9]{30,}/,
  /github_pat_[A-Za-z0-9_]{30,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];
const NON_NOTE = Object.freeze([]); // resolve() result for a link to an existing non-note file
const f = (level, area, message, p) => ({ level, area, message, path: p });

// Parity fixtures are JSON (no comments) and hold fake redaction inputs; listed by exact path, never by pattern.
const SECRET_FIXTURES = new Set(["tests/fixtures/parity/learning/pure.json"]);

export function gitFiles(root) {
  // -z: without it git quotes non-ASCII paths ("\303\251.txt") and those files were silently skipped (SENTINEL, 2026-10-24).
  const out = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 });
  return [...new Set(out.split("\0").filter(Boolean))];
}

export function checkRepo(root) {
  const out = [];
  for (const r of REQUIRED) if (!fs.existsSync(path.join(root, r))) out.push(f("FAIL", "repo", "required file missing", r));
  let files;
  try { files = gitFiles(root); } catch {
    // FAIL, not WARN: a skipped secret scan must never read as a pass (CRITIC finding, 2026-10-24).
    out.push(f("FAIL", "repo", "git file list failed; json/secret/nested-repo checks did not run", root));
    return out;
  }
  const tops = new Set();
  for (const rel of files) {
    if (rel.includes("/")) tops.add(rel.split("/")[0]);
    const abs = path.join(root, rel);
    let st; try { st = fs.statSync(abs); } catch { out.push(f("WARN", "repo", "listed by git but unreadable; not scanned", rel)); continue; }
    if (!st.isFile()) { tops.add(rel.replace(/\/$/, "")); continue; }
    if (st.size > 1 << 20) { out.push(f("WARN", "secret", "over 1 MB; not scanned", rel)); continue; }
    const buf = fs.readFileSync(abs);
    if (buf.subarray(0, 8000).includes(0)) continue; // binary
    const text = buf.toString("utf8");
    // tsconfig files are JSONC (comments allowed); `npx tsc --noEmit` validates them.
    if (rel.endsWith(".json") && !/(^|\/)tsconfig[^/]*\.json$/.test(rel)) {
      try { JSON.parse(text.replace(/^\uFEFF/, "")); } catch (e) {
        // Node quotes the start of the source in its message; drop it so a secret can't leak.
        out.push(f("FAIL", "json", "invalid JSON: " + String(e.message).replace(/,? ?"[^"]*"(\.\.\.)?/g, "").slice(0, 120), rel));
      }
    }
    text.split("\n").forEach((line, i) => {
      if (line.includes("check:allow-secret") || SECRET_FIXTURES.has(rel)) return;
      if (SECRETS.some((re) => re.test(line))) out.push(f("FAIL", "secret", "secret-like value", `${rel}:${i + 1}`));
    });
  }
  for (const top of tops) {
    if (fs.existsSync(path.join(root, top, ".git"))) out.push(f("WARN", "repo", "nested git repo among commit candidates", top));
  }
  return out;
}

/** Each src/capabilities manifest's commit and licence against the table in docs/integrations/LICENCE_AND_ATTRIBUTION.md. Local files only. */
export function checkManifests(root) {
  const dir = path.join(root, "src", "capabilities");
  if (!fs.existsSync(dir)) return [];
  const docRel = "docs/integrations/LICENCE_AND_ATTRIBUTION.md", out = [];
  let rows = null;
  try { rows = [...fs.readFileSync(path.join(root, docRel), "utf8").matchAll(/^\|\s*(\w+)\s*\|\s*([0-9a-f]{7,40})\s*\|\s*`?LICENSE`?\s+([A-Za-z0-9.-]+)/gm)].map((m) => ({ source: m[1], commit: m[2], licence: m[3] })); } catch { /* reported below */ }
  for (const file of fs.readdirSync(dir).filter((n) => n.endsWith(".ts"))) {
    const m = /source:\s*"([^"]+)"[^{}]*?commit:\s*"([^"]*)"[^{}]*?licence:\s*"([^"]*)"/.exec(fs.readFileSync(path.join(dir, file), "utf8"));
    if (!m) continue; // not a manifest
    const [, source, commit, licence] = m, p = `src/capabilities/${file}`;
    if (!rows) { out.push(f("FAIL", "manifest", `${docRel} is missing or unreadable`, p)); continue; }
    const row = rows.find((r) => r.source === source);
    if (!row) out.push(f("FAIL", "manifest", `${source} has no row in ${docRel}`, p));
    else if (!commit.startsWith(row.commit)) out.push(f("FAIL", "manifest", `${source} commit ${commit.slice(0, 8)} differs from ${row.commit} in ${docRel}`, p));
    else if (licence !== row.licence) out.push(f("FAIL", "manifest", `${source} licence ${licence} differs from ${row.licence} in ${docRel}`, p));
  }
  return out;
}

// Notes (.md) go in `acc`; other files (.base, .canvas, images, PDFs) go in `other`, as link targets only.
// Hidden folders (.obsidian, .trash, .git, Gideon/.memory) are app data, not notes, and are not walked.
function walk(dir, base, acc, other = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    const rel = path.relative(base, p).split(path.sep).join("/");
    if (e.isDirectory()) { if (!e.name.startsWith(".")) walk(p, base, acc, other); }
    else if (e.name.endsWith(".md")) acc.push(rel);
    else other.push(rel);
  }
  return acc;
}

// Remove fenced code blocks and inline code, keep everything else.
function stripCode(text) {
  let fence = null; const keep = [];
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*(```+|~~~+)/);
    if (fence) { if (m && m[1][0] === fence[0] && m[1].length >= fence.length) fence = null; continue; }
    if (m) { fence = m[1]; continue; }
    keep.push(line.replace(/(\[\[[^\]]*\]\])|`[^`]*`/g, (_, w) => w || "")); // backticks inside a wikilink are title text
  }
  return keep.join("\n");
}

// FNV-1a 32-bit, hex: must match hashOf in src/memory.ts (tests/check-vault.test.ts compares the two on a fixture).
export function hashOf(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

/** Same rules as verifyChain in src/memory.ts. Returns the 0-based index into `lines` of the first bad row, or -1. */
export function chainBreak(lines) {
  let prev;
  for (let i = 0; i < lines.length; i++) {
    let o; try { o = JSON.parse(lines[i]); } catch { return i; }
    if (!o || typeof o !== "object" || Array.isArray(o) || typeof o.hash !== "string" || typeof o.prev !== "string") return i;
    const { hash, ...rest } = o;
    if (hashOf(JSON.stringify(rest)) !== hash) return i;
    if (prev !== undefined && o.prev !== prev) return i;
    prev = hash;
  }
  return -1;
}

// Read-only. Memory notes are `key: JSON` frontmatter lines (see serialize in src/memory.ts).
function frontmatter(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines[0] !== "---") return null;
  const end = lines.indexOf("---", 1);
  if (end < 0) return null;
  const raw = {};
  for (const line of lines.slice(1, end)) {
    const i = line.indexOf(": ");
    if (i < 1) continue;
    try { raw[line.slice(0, i)] = JSON.parse(line.slice(i + 2)); } catch { /* not a Gideon-written line */ }
  }
  return raw;
}

/** Validates the strict YAML subset that memoryYaml (src/memorycli.ts) emits. No YAML parser: every value is JSON. Returns "line N: ..." strings. */
export function validateMemoryYaml(text) {
  const errs = [], lines = text.split("\n");
  while (lines.length && lines.at(-1).replace(/\r$/, "") === "") lines.pop(); // trailing blank lines are fine
  let generated = false, scopes = false, scope = false, group = false;
  const json = (s) => { try { return [JSON.parse(s)]; } catch { return []; } };
  lines.forEach((raw, i) => {
    const l = raw.replace(/\r$/, ""), bad = (m) => errs.push(`line ${i + 1}: ${m}`);
    if (l.includes("\t")) return bad("tab character");
    if (/[\u0085\u2028\u2029]/.test(l)) return bad("raw U+0085/U+2028/U+2029 (must be escaped)");
    let m;
    if (l.startsWith("# ")) return;
    if ((m = l.match(/^generated: (.*)$/))) { generated = true; if (typeof json(m[1])[0] !== "string") bad("generated must be a JSON string"); }
    else if (l === "scopes:") scopes = true;
    else if ((m = l.match(/^  ("(?:[^"\\]|\\.)*"):$/))) { if (!scopes) bad("scope before scopes:"); scope = true; group = false; if (typeof json(m[1])[0] !== "string") bad("scope key must be a JSON string"); }
    else if ((m = l.match(/^    counts: (.*)$/))) {
      if (!scope) return bad("counts before any scope");
      const o = json(m[1])[0];
      if (!o || typeof o !== "object" || Array.isArray(o)) return bad("counts must be a JSON object");
      for (const k of ["rules", "notes", "awaiting_approval", "history"]) if (!Number.isInteger(o[k]) || o[k] < 0) bad(`counts.${k} must be a non-negative integer`);
    }
    else if (/^    (rules|decision|fact|lesson|pattern):$/.test(l)) { if (!scope) bad("group before any scope"); group = true; }
    else if ((m = l.match(/^      - (.*)$/))) {
      if (!group) return bad("entry before any group");
      const o = json(m[1])[0];
      if (!o || typeof o !== "object" || Array.isArray(o)) return bad("entry must be a JSON object");
      for (const k of ["id", "subject", "claim", "status", "confidence"]) if (typeof o[k] !== "string") bad(`entry.${k} must be a string`);
    }
    else bad(`unexpected line: ${l.slice(0, 60)}`);
  });
  if (!generated) errs.push("line 1: missing generated:");
  if (!scopes) errs.push("line 1: missing scopes:");
  return errs;
}

function lintMemory(vault, all, out, other = []) {
  const log = path.join(vault, "Gideon/.memory/events.jsonl");
  if (fs.existsSync(log)) {
    const rows = fs.readFileSync(log, "utf8").split("\n").map((l, i) => ({ l: l.replace(/\r$/, ""), n: i + 1 })).filter((r) => r.l.trim());
    const bad = chainBreak(rows.map((r) => r.l));
    if (bad >= 0) out.push(f("FAIL", "memory", `event hash chain breaks at line ${rows[bad].n}`, `Gideon/.memory/events.jsonl:${rows[bad].n}`));
  }
  // walk() lists .yaml among the attachments (`other`), not the notes.
  for (const n of other.filter((x) => x.startsWith("Gideon/Memory/") && path.posix.basename(x) === "memory.yaml"))
    for (const e of validateMemoryYaml(fs.readFileSync(path.join(vault, n), "utf8"))) out.push(f("FAIL", "memory", `memory.yaml: ${e}`, n));
  const mem = new Map();
  for (const n of all.filter((x) => x.startsWith("Gideon/Memory/"))) {
    const fm = frontmatter(fs.readFileSync(path.join(vault, n), "utf8"));
    if (fm && typeof fm.id === "string" && fm.id) mem.set(fm.id, { fm, n });
  }
  const ids = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  for (const [id, { fm, n }] of mem) {
    for (const t of ids(fm.supersedes)) if (!mem.has(t)) out.push(f("FAIL", "memory", `supersedes ${t}, which has no note`, n));
    if (fm.status !== "conflicted") continue;
    const partners = new Set(ids(fm.conflicts_with));
    for (const [oid, o] of mem) if (oid !== id && ids(o.fm.conflicts_with).includes(id)) partners.add(oid);
    const live = [...partners].some((p) => p !== id && mem.get(p)?.fm.status === "conflicted");
    if (!live) out.push(f("WARN", "memory", "conflicted note has no other live member in its conflict group", n));
  }
}

function lintTasks(vault, all, out) {
  for (const n of all) {
    if (!/^Gideon\/Projects\/[^/]+\/Tasks\/[^/]+\.md$/.test(n)) continue;
    let inCommits = false;
    for (const line of fs.readFileSync(path.join(vault, n), "utf8").replace(/\r\n/g, "\n").split("\n")) {
      const h = line.match(/^#{1,6}\s+(.*?)\s*$/);
      if (h) { inCommits = h[1].toLowerCase() === "commits"; continue; }
      const m = inCommits && line.match(/^\s*[-*]\s+(\S+)/);
      if (!m || /^not$/i.test(m[1])) continue;
      const sha = m[1].replace(/[.,;:]+$/, "");
      if (!/^[0-9a-f]{7,40}$/i.test(sha)) out.push(f("WARN", "task", `commit "${sha.slice(0, 40)}" is not 7-40 hex characters`, n));
    }
  }
}

// Excluded folders still resolve as link targets; their notes are just not checked.
export function checkVault(vault, exclude = DEFAULT_EXCLUDE) {
  const out = [];
  if (!fs.existsSync(vault)) return [f("FAIL", "vault", "vault directory not found", vault)];
  const attachments = [];
  const all = walk(vault, vault, [], attachments);
  const skip = (n) => exclude.some((x) => n.startsWith(x.replace(/\/+$/, "") + "/"));
  const notes = all.filter((n) => !skip(n));
  const byPath = new Map(), byBase = new Map();
  for (const n of all) {
    byPath.set(n.slice(0, -3).toLowerCase(), n);
    const b = path.posix.basename(n, ".md").toLowerCase();
    byBase.set(b, [...(byBase.get(b) || []), n]);
  }
  // Ambiguous basename: prefer the linking note's own folder, else the shortest path (like Obsidian).
  const files = new Set(attachments.map((x) => x.toLowerCase()));
  const fileBases = new Set(attachments.map((x) => path.posix.basename(x).toLowerCase()));
  const resolve = (target, from) => {
    const raw = target.trim().toLowerCase();
    // [[Board.base]], [[diagram.canvas]], [[photo.png]]: an existing non-note file is a valid target
    if (/\.[a-z0-9]{1,6}$/.test(raw) && !raw.endsWith(".md") && (files.has(raw) || fileBases.has(path.posix.basename(raw)) || [...files].some((x) => x.endsWith("/" + raw)))) return NON_NOTE;
    const t = raw.replace(/\.md$/i, "");
    if (byPath.has(t)) return [byPath.get(t)];
    // partial paths (Runs/README) match by path suffix, as in Obsidian
    const c = t.includes("/") ? [...byPath].filter(([k]) => k.endsWith("/" + t)).map(([, v]) => v) : byBase.get(t) || [];
    if (c.length < 2) return c;
    const dir = path.posix.dirname(from);
    const same = c.filter((x) => path.posix.dirname(x) === dir);
    return [(same.length ? same : c).slice().sort((a, b) => a.length - b.length || (a < b ? -1 : 1))[0]];
  };
  const inbound = new Set(), homeLinked = new Map();
  for (const n of notes) {
    const text = stripCode(fs.readFileSync(path.join(vault, n), "utf8"));
    const linked = new Set();
    for (const m of text.matchAll(/\[\[([^\]]*)\]\]/g)) {
      const target = m[1].split("|")[0].replace(/\\$/, "").split("#")[0];
      if (!target.trim()) continue;
      const hits = resolve(target, n);
      if (hits === NON_NOTE) continue;
      if (!hits.length) out.push(f("FAIL", "vault", `broken wikilink [[${m[1]}]]`, n));
      for (const h of hits) { linked.add(h); if (h !== n) inbound.add(h); }
    }
    homeLinked.set(n, linked.has("Gideon/Home.md"));
  }
  for (const n of notes) {
    const base = path.posix.basename(n);
    if (["Home.md", "README.md", "Welcome.md"].includes(base) || n.split("/").includes("Runs")) continue;
    if (!inbound.has(n)) out.push(f("WARN", "vault", "orphan note (no inbound links)", n));
  }
  for (const n of notes) {
    if (n.startsWith("Gideon/Projects/") && path.posix.basename(n) === "Overview.md" && !homeLinked.get(n))
      out.push(f("FAIL", "vault", "project overview does not link to Gideon Home", n));
  }
  lintMemory(vault, all, out, attachments);
  lintTasks(vault, all, out);
  return out;
}

export function format(findings) {
  const lines = findings.map((x) => `${x.level} ${x.area}: ${x.message} (${x.path})`);
  const fail = findings.filter((x) => x.level === "FAIL").length;
  lines.push(`check: ${fail} fail, ${findings.length - fail} warn`);
  return { text: lines.join("\n"), fail };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const a = process.argv.slice(2);
  const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const mode = ["repo", "vault", "all"].find((m) => a.includes(m)) || "all";
  const root = path.resolve(opt("--root", process.cwd()));
  const vault = opt("--vault", DEFAULT_VAULT);
  const ex = a.flatMap((x, i) => (x === "--exclude" ? [a[i + 1]] : []));
  const findings = [...(mode !== "vault" ? [...checkRepo(root), ...checkManifests(root)] : []), ...(mode !== "repo" ? checkVault(vault, ex.length ? ex : DEFAULT_EXCLUDE) : [])];
  const { text, fail } = format(findings);
  console.log(text);
  process.exit(fail ? 1 : 0);
}
