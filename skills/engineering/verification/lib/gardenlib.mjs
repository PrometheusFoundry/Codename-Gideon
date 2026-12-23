// Codebase gardener: pure analysis over file text. Finds what agents would copy or trip over: dead exports, duplicated blocks,
// unused dependencies, stale doc references and growth hot spots. Reports with severity; it changes nothing.
import { importsOf } from "./archcheck.mjs";

const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

/** Names a module exports (functions, consts, classes, types, `export { a, b }`). */
export function exportsOf(text) {
  const t = strip(text); const out = new Set();
  for (const m of t.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|var|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/g)) out.add(m[1]);
  for (const m of t.matchAll(/export\s*\{([^}]*)\}/g)) for (const p of m[1].split(",")) { const n = p.trim().split(/\s+as\s+/).pop(); if (n) out.add(n); }
  return [...out];
}

/** Exports no other file mentions. `files` is every src and test file; a name counts as used if it appears as a word elsewhere. */
export function deadExports(files) {
  const out = [];
  const entries = Object.entries(files);
  for (const [f, t] of entries) {
    if (!f.startsWith("src/")) continue;
    for (const n of exportsOf(t)) {
      const re = new RegExp(`(^|[^\\w$])${n.replace(/\$/g, "\\$")}([^\\w$]|$)`);
      if (!entries.some(([g, u]) => g !== f && re.test(u))) out.push({ file: f, name: n });
    }
  }
  return out;
}

/** Windows of `size` consecutive non-trivial lines that appear in two or more files. */
export function duplicateBlocks(files, size = 8) {
  const seen = new Map();
  for (const [f, t] of Object.entries(files)) {
    if (!f.startsWith("src/")) continue;
    const lines = strip(t).split("\n").map((l, i) => ({ n: i + 1, s: l.trim() })).filter((l) => l.s.length > 12 && !/^[})\]];?,?$/.test(l.s) && !l.s.startsWith("import "));
    for (let i = 0; i + size <= lines.length; i++) {
      const key = lines.slice(i, i + size).map((l) => l.s).join("\n");
      const at = seen.get(key) ?? []; at.push({ file: f, line: lines[i].n }); seen.set(key, at);
    }
  }
  const groups = [];
  const covered = new Set();
  for (const at of seen.values()) {
    const files2 = new Set(at.map((a) => a.file));
    if (files2.size < 2) continue;
    const k = at.map((a) => `${a.file}:${a.line}`);
    if (k.every((x) => covered.has(x))) continue;
    // overlapping windows of one long clone: keep the first only
    const near = (a) => groups.some((g) => g.some((b) => b.file === a.file && Math.abs(b.line - a.line) < size));
    if (at.every(near)) continue;
    groups.push(at);
    for (const x of k) covered.add(x);
  }
  return groups;
}

/** Dependencies in package.json that nothing imports and no script names. */
export function unusedDependencies(pkg, files) {
  const used = new Set();
  for (const t of Object.values(files)) for (const s of importsOf(t)) if (!s.startsWith(".") && !s.startsWith("node:")) used.add(s.startsWith("@") ? s.split("/").slice(0, 2).join("/") : s.split("/")[0]);
  const scripts = Object.values(pkg.scripts ?? {}).join(" ") + " " + (pkg.__configText ?? "");
  const all = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  // Packages used through a binary, not an import: name the binary here so they are not reported as unused.
  const viaBinary = { "@tauri-apps/cli": "tauri", vite: "vite", oxlint: "oxlint" };
  return Object.keys(all).filter((d) => !used.has(d) && !scripts.includes(d) && !(viaBinary[d] && scripts.includes(viaBinary[d])) && !d.startsWith("@types/") && d !== "typescript");
}

/** Backticked repo paths in docs that point at nothing. */
export function staleDocRefs(docs, exists) {
  const out = [];
  for (const [f, t] of Object.entries(docs)) {
    for (const m of t.matchAll(/`((?:src|scripts|tests|docs|skills|src-tauri)\/[\w./-]+\.(?:ts|mjs|md|json|rs|css))`/g)) if (!exists(m[1])) out.push({ file: f, ref: m[1] });
  }
  return out;
}

/** Recurring patterns that are cheap to turn into a rule. */
export function patternCounts(files) {
  const pats = { "as any": /\bas any\b/g, "empty catch": /catch\s*(\([^)]*\))?\s*\{\s*\}/g, "TODO/FIXME": /\b(TODO|FIXME|HACK)\b/g };
  const out = {};
  for (const [k, re] of Object.entries(pats)) {
    out[k] = Object.entries(files).filter(([f]) => f.startsWith("src/")).map(([f, t]) => [f, (t.match(re) ?? []).length]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  }
  return out;
}

export function sizeHotSpots(files, limit = 1500) {
  return Object.entries(files).filter(([f]) => f.startsWith("src/")).map(([f, t]) => ({ file: f, lines: t.split("\n").length })).filter((x) => x.lines > limit).sort((a, b) => b.lines - a.lines);
}

/** Roll everything into a report with severities and proposed rules. */
export function buildReport({ files, docs, pkg, exists }) {
  const dead = deadExports(files), dup = duplicateBlocks(files), unused = unusedDependencies(pkg, files), stale = staleDocRefs(docs, exists), pats = patternCounts(files), big = sizeHotSpots(files);
  const items = [
    ...stale.map((s) => ({ severity: "medium", kind: "stale-doc-reference", where: s.file, detail: `${s.ref} does not exist` })),
    ...unused.map((d) => ({ severity: "medium", kind: "unused-dependency", where: "package.json", detail: d })),
    ...dup.map((g) => ({ severity: "medium", kind: "duplicate-block", where: g.map((a) => `${a.file}:${a.line}`).join(" = "), detail: "same 8+ lines in several files; agents copy this" })),
    ...dead.map((d) => ({ severity: "low", kind: "dead-export", where: d.file, detail: d.name })),
    ...big.map((b) => ({ severity: "low", kind: "large-module", where: b.file, detail: `${b.lines} lines` })),
  ];
  const proposals = [];
  for (const [k, list] of Object.entries(pats)) { const total = list.reduce((a, [, n]) => a + n, 0); if (total >= 3 && k !== "TODO/FIXME") proposals.push(`${k}: ${total} uses in ${list.length} files; add a forbidden-pattern rule with a ratchet (existing uses listed, new ones fail)`); }
  if (dup.length) proposals.push("duplicate blocks: extract one paved-path helper and add it to the feature map, then delete the copies");
  return { items, counts: { stale: stale.length, unusedDeps: unused.length, duplicates: dup.length, deadExports: dead.length, largeModules: big.length }, patterns: Object.fromEntries(Object.entries(pats).map(([k, v]) => [k, v.reduce((a, [, n]) => a + n, 0)])), proposals };
}
