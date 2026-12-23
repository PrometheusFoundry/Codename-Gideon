// Feature-map validator (pure parts) for gideon-verify. A feature file starts with a header block:
//   ---
//   id: task-state
//   name: Task state and evidence
//   files: src/a.ts, src/b.ts        (source the feature lives in)
//   tests: tests/a.test.ts           (tests that cover it)
//   verify: node scripts/gea.mjs test --task <id>   (how to check a change to it)
//   nav: tasks                       (optional: NavId values from src/nav.ts)
//   ---
// followed by the eight required sections. `map check` fails on a broken reference, an unmapped source module, a missing section
// or a nav item with no feature, and warns when a mapped file changed after the map was last reviewed (map.lock.json).
import { createHash } from "node:crypto";

export const SECTIONS = ["Purpose", "Where it lives", "How it works", "How to access", "Dependencies", "How to reproduce", "How to verify", "Gotchas"];
const list = (v) => String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

/** Parses one feature file. Returns { feature, errors }. */
export function parseFeature(text, path) {
  const errors = [];
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  if (!m) return { feature: null, errors: [`${path}: no header block`] };
  const h = {};
  for (const line of m[1].split(/\r?\n/)) { const k = /^(\w+):\s*(.*)$/.exec(line); if (k) h[k[1]] = k[2].trim(); }
  for (const k of ["id", "name", "files", "verify"]) if (!h[k]) errors.push(`${path}: header is missing "${k}"`);
  const heads = [...m[2].matchAll(/^## (.+?)\s*$/gm)].map((x) => x[1]);
  for (const s of SECTIONS) if (!heads.includes(s)) errors.push(`${path}: missing section "${s}"`);
  const body = (s) => new RegExp(`^## ${s}\\s*\\r?\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, "m").exec(m[2])?.[1].trim() ?? "";
  for (const s of SECTIONS) if (heads.includes(s) && body(s).length < 8) errors.push(`${path}: section "${s}" is empty`);
  return { feature: { id: h.id, name: h.name, files: list(h.files), tests: list(h.tests), verify: h.verify, nav: list(h.nav), path }, errors };
}

/**
 * Checks parsed features against the repo.
 *  input: { features, srcFiles (src/*.ts without .d.ts), exists(path)->bool, navIds, unmapped: {file: reason} }
 * Returns [{ level: "FAIL"|"WARN", message, path }].
 */
export function checkMap({ features, srcFiles, exists, navIds, unmapped = {} }) {
  const out = [], f = (level, message, path) => out.push({ level, message, path });
  const ids = new Set();
  const claimed = new Map();
  for (const ft of features) {
    if (ids.has(ft.id)) f("FAIL", `duplicate feature id ${ft.id}`, ft.path);
    ids.add(ft.id);
    for (const p of [...ft.files, ...ft.tests]) if (!exists(p)) f("FAIL", `${ft.id}: referenced file does not exist: ${p}`, ft.path);
    for (const p of ft.files) { if (claimed.has(p)) f("WARN", `${p} is claimed by ${claimed.get(p)} and ${ft.id}`, ft.path); else claimed.set(p, ft.id); }
    if (!ft.tests.length) f("WARN", `${ft.id}: no tests listed`, ft.path);
    if (!/\b(gea|gideon-verify|npm|node|cargo)\b/.test(ft.verify ?? "")) f("FAIL", `${ft.id}: verify is not a runnable command`, ft.path);
  }
  for (const s of srcFiles) if (!claimed.has(s) && !unmapped[s]) f("FAIL", `source module is not in any feature: ${s}`, s);
  for (const [p] of Object.entries(unmapped)) if (!exists(p)) f("FAIL", `unmapped entry for a file that no longer exists: ${p}`, "unmapped.json");
  const navMapped = new Set(features.flatMap((x) => x.nav));
  for (const n of navIds) if (!navMapped.has(n)) f("FAIL", `navigation item "${n}" has no feature`, "src/nav.ts");
  for (const n of navMapped) if (!navIds.includes(n)) f("FAIL", `feature names nav item "${n}", which no longer exists`, "src/nav.ts");
  return out;
}

export const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);

/** Compares file hashes with the lock written at the last review. Returns WARN lines for changed, new and removed files. */
export function lockDrift(lock, current) {
  const out = [];
  for (const [p, h] of Object.entries(current)) {
    if (!(p in lock)) out.push({ level: "WARN", message: `new mapped file since the last map review: ${p}`, path: p });
    else if (lock[p] !== h) out.push({ level: "WARN", message: `changed since the last map review (check the feature text still matches): ${p}`, path: p });
  }
  for (const p of Object.keys(lock)) if (!(p in current)) out.push({ level: "WARN", message: `removed since the last map review: ${p}`, path: p });
  return out;
}
