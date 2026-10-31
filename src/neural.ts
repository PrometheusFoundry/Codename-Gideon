// Pure model for the Knowledge page's neural graph: one graph per project, built from that project's notes and code.
// No DOM here so it runs under `npm test`. The canvas view is in neuralview.ts.

export type NKind = "vault" | "doc" | "code" | "test";
export type EKind = "link" | "import" | "mention" | "similar";
export interface NFile { path: string; text: string; vault?: boolean }
export interface NNode { id: number; path: string; name: string; kind: NKind; layer: number; deg: number; folder: string }
export interface NEdge { a: number; b: number; kind: EKind; w: number }
export interface NLayer { index: number; nodes: number[]; label: string; folder: string }
export interface NGraph { nodes: NNode[]; edges: NEdge[]; layers: NLayer[]; stats: { notes: number; code: number; links: number; similar: number } }

export const CODE_EXT = ["ts", "tsx", "js", "mjs", "jsx", "rs", "py", "go", "cs", "lua", "sh"];
const MAX_LAYERS = 8;
const STOP = new Set("the and for with that this from are was were you your not but have has had can will into then than when what which there their they them its it's our out all any use used using also only more most such each over under about after before just like make made need needs done todo file files note notes code const let var function return import export true false null undefined string number type interface new class self pub mod use crate struct impl enum match some none ok err".split(" "));

const base = (p: string) => p.split("/").pop() ?? p;
const stem = (p: string) => base(p).replace(/\.[^.]+$/, "");
const ext = (p: string) => (base(p).match(/\.([^.]+)$/)?.[1] ?? "").toLowerCase();
const dir = (p: string) => p.split("/").slice(0, -1).join("/");

export function kindOf(f: NFile): NKind {
  if (f.vault) return "vault";
  if (ext(f.path) === "md") return "doc";
  if (/(^|\/)(tests?|__tests__|spec)\/|\.(test|spec)\.[^.]+$/i.test(f.path)) return "test";
  return "code";
}

/** Outgoing references in one file: [[wikilinks]], markdown links, relative imports, Rust `mod`, and bare file names. */
export function refsOf(f: NFile): { target: string; kind: EKind }[] {
  const out: { target: string; kind: EKind }[] = [], t = f.text;
  for (const m of t.matchAll(/\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]/g)) out.push({ target: m[1].trim(), kind: "link" });
  for (const m of t.matchAll(/\]\(([^)\s#]+\.md)(?:#[^)]*)?\)/gi)) out.push({ target: decodeURI(m[1]), kind: "link" });
  if (kindOf(f) === "code" || kindOf(f) === "test") {
    for (const m of t.matchAll(/(?:import|export)[^'"`;]*?from\s*["'](\.{1,2}\/[^"']+)["']|import\s*\(\s*["'](\.{1,2}\/[^"']+)["']|require\(\s*["'](\.{1,2}\/[^"']+)["']\)|^\s*import\s*["'](\.{1,2}\/[^"']+)["']/gm)) out.push({ target: m[1] ?? m[2] ?? m[3] ?? m[4], kind: "import" });
    for (const m of t.matchAll(/^\s*(?:pub\s+)?mod\s+([a-z_][a-z0-9_]*)\s*;/gm)) out.push({ target: `./${m[1]}.rs`, kind: "import" });
  } else {
    for (const m of t.matchAll(/`?\b([\w.-]+\/)*([\w-]+\.(?:ts|tsx|js|mjs|rs|py|md))\b`?/g)) out.push({ target: m[0].replace(/`/g, ""), kind: "mention" });
  }
  return out;
}

function resolve(from: NFile, target: string, kind: EKind, byPath: Map<string, number>, byStem: Map<string, number[]>, byBase: Map<string, number[]>): number | undefined {
  const t = target.replace(/\\/g, "/");
  if (kind === "import") {
    const parts = (dir(from.path) ? dir(from.path) + "/" : "").concat(t).split("/"), norm: string[] = [];
    for (const p of parts) p === ".." ? norm.pop() : p !== "." && p && norm.push(p);
    const p = norm.join("/").replace(/\.(js|mjs)$/, "");
    for (const c of [p, ...CODE_EXT.map((e) => `${p}.${e}`), ...["ts", "js", "tsx"].map((e) => `${p}/index.${e}`)]) if (byPath.has(c)) return byPath.get(c);
    return;
  }
  if (byPath.has(t)) return byPath.get(t);
  const hits = (byBase.get(base(t).toLowerCase()) ?? byStem.get(stem(t).toLowerCase()) ?? []).filter((i) => i >= 0);
  if (!hits.length) return;
  if (hits.length === 1) return hits[0];
  // Same name in several folders: prefer one whose path ends with what was written.
  return hits.find((i) => [...byPath].find(([, v]) => v === i)![0].endsWith(t)) ?? hits[0];
}

/** Topic words of a file: file-name parts, headings and frequent words, for the faint "similar" synapses. */
export function topics(f: NFile, max = 14): Set<string> {
  const words = new Map<string, number>(), add = (w: string, n: number) => { w = w.toLowerCase(); if (w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)) words.set(w, (words.get(w) ?? 0) + n); };
  for (const w of stem(f.path).split(/[^a-zA-Z0-9]+|(?=[A-Z][a-z])/)) add(w, 6);
  for (const m of f.text.slice(0, 20000).matchAll(/^#{1,3}\s+(.+)$/gm)) for (const w of m[1].split(/[^a-zA-Z0-9]+/)) add(w, 3);
  for (const w of f.text.slice(0, 20000).split(/[^a-zA-Z]+/)) add(w, 1);
  return new Set([...words].sort((a, b) => b[1] - a[1]).slice(0, max).map(([w]) => w));
}
const jaccard = (a: Set<string>, b: Set<string>) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n ? n / (a.size + b.size - n) : 0; };

/**
 * Build the layered graph. Layers run left to right like a network's forward pass:
 * vault notes feed project docs, docs feed the code they name, code feeds what it imports, tests read last.
 * A node's layer is its longest path from a source (cycles are broken by visit order), squeezed to MAX_LAYERS.
 */
export function buildGraph(files: NFile[], opts: { similarPerNode?: number } = {}): NGraph {
  const seen = new Set<string>(), fs = files.filter((f) => f.path && !seen.has(f.path) && (seen.add(f.path), true));
  const byPath = new Map<string, number>(), byStem = new Map<string, number[]>(), byBase = new Map<string, number[]>();
  fs.forEach((f, i) => {
    byPath.set(f.path, i);
    (byBase.get(base(f.path).toLowerCase()) ?? byBase.set(base(f.path).toLowerCase(), []).get(base(f.path).toLowerCase())!).push(i);
    (byStem.get(stem(f.path).toLowerCase()) ?? byStem.set(stem(f.path).toLowerCase(), []).get(stem(f.path).toLowerCase())!).push(i);
  });
  const nodes: NNode[] = fs.map((f, i) => ({ id: i, path: f.path, name: stem(f.path), kind: kindOf(f), layer: 0, deg: 0, folder: dir(f.path).split("/")[0] || (f.vault ? "vault" : ".") }));
  const edges: NEdge[] = [], key = new Set<string>();
  const addEdge = (a: number, b: number, kind: EKind, w: number) => {
    if (a === b) return;
    const k = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (key.has(k)) return;
    key.add(k); edges.push({ a, b, kind, w }); nodes[a].deg++; nodes[b].deg++;
  };
  fs.forEach((f, i) => { for (const r of refsOf(f)) { const j = resolve(f, r.target, r.kind, byPath, byStem, byBase); if (j !== undefined) addEdge(i, j, r.kind, r.kind === "mention" ? 0.6 : 1); } });

  // Direction for layering: rank by kind first, then by reference direction inside a kind.
  const rank: Record<NKind, number> = { vault: 0, doc: 1, code: 2, test: 3 };
  const out = nodes.map(() => [] as number[]), indeg = nodes.map(() => 0);
  for (const e of edges) {
    // Lower rank feeds higher rank (code feeds the tests that read it); inside a rank, the file that refers feeds its target.
    const [from, to] = rank[nodes[e.a].kind] > rank[nodes[e.b].kind] ? [e.b, e.a] : [e.a, e.b];
    out[from].push(to); indeg[to]++;
  }
  const depth = nodes.map((n): number => (rank[n.kind] === 0 ? 0 : -1)), state = nodes.map(() => 0);
  const visit = (i: number, d: number) => {
    if (state[i] === 1 || d > 64) return; // on the stack: a cycle, stop here
    if (d <= depth[i] && state[i] === 2) return;
    depth[i] = Math.max(depth[i], d); state[i] = 1;
    for (const j of out[i]) visit(j, d + 1);
    state[i] = 2;
  };
  const order = nodes.map((n) => n.id).sort((a, b) => rank[nodes[a].kind] - rank[nodes[b].kind] || indeg[a] - indeg[b]);
  for (const i of order) if (state[i] === 0) visit(i, Math.max(depth[i], 0));
  // Keep kinds in order: no doc left of a vault note, no code left of the docs, tests at the end.
  const span = (k: NKind) => nodes.filter((n) => n.kind === k).map((n) => depth[n.id]);
  let floor = 0;
  for (const k of ["vault", "doc", "code", "test"] as NKind[]) {
    const ds = span(k);
    if (!ds.length) continue;
    const lo = Math.min(...ds), shift = floor - lo;
    for (const n of nodes) if (n.kind === k) depth[n.id] = Math.max(floor, depth[n.id] + shift);
    floor = Math.max(...nodes.filter((n) => n.kind === k).map((n) => depth[n.id])) + 1;
  }
  // Squeeze to MAX_LAYERS, keeping order. Each kind keeps its own columns so a doc never shares a column with code.
  const KINDS: NKind[] = ["vault", "doc", "code", "test"], squeeze = new Map<number, number>();
  const segs = KINDS.map((k) => [...new Set(span(k))].sort((x, y) => x - y)).filter((d) => d.length);
  const total = segs.reduce((t, d) => t + d.length, 0), budget = Math.max(MAX_LAYERS, segs.length);
  let next = 0;
  segs.forEach((ds, si) => {
    const left = budget - next - (segs.length - si - 1), want = total <= budget ? ds.length : Math.max(1, Math.min(left, Math.round((ds.length * budget) / total)));
    ds.forEach((d, i) => squeeze.set(d, next + (ds.length <= want ? i : Math.round((i * (want - 1)) / (ds.length - 1)))));
    next += Math.min(want, ds.length);
  });
  nodes.forEach((n) => (n.layer = squeeze.get(depth[n.id]) ?? 0));
  const count = nodes.length ? Math.max(...nodes.map((n) => n.layer)) + 1 : 0;
  const layers: NLayer[] = Array.from({ length: count }, (_, index) => ({ index, nodes: [] as number[], label: "", folder: "" }));
  for (const n of nodes) layers[n.layer].nodes.push(n.id);
  for (const l of layers) {
    // Neighbours sit together: sort by folder, then by degree so hubs land mid-column.
    l.nodes.sort((a, b) => nodes[a].folder.localeCompare(nodes[b].folder) || nodes[b].deg - nodes[a].deg || nodes[a].name.localeCompare(nodes[b].name));
    const kinds = new Map<string, number>(), folders = new Map<string, number>();
    for (const i of l.nodes) { kinds.set(nodes[i].kind, (kinds.get(nodes[i].kind) ?? 0) + 1); folders.set(nodes[i].folder, (folders.get(nodes[i].folder) ?? 0) + 1); }
    const top = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
    l.label = ({ vault: "Vault", doc: "Docs", code: "Code", test: "Tests" } as Record<string, string>)[top(kinds)] ?? "";
    l.folder = top(folders);
  }
  const removed = layers.filter((l) => !l.nodes.length).length;
  const live = layers.filter((l) => l.nodes.length);
  if (removed) live.forEach((l, i) => { l.index = i; for (const n of l.nodes) nodes[n].layer = i; });

  // Faint synapses: each node reaches its closest topical neighbours in the next column, which gives the dense neural look
  // without inventing references (they are drawn and counted apart from real links).
  const per = opts.similarPerNode ?? 6, tops = fs.map((f) => topics(f));
  let similar = 0;
  for (let L = 0; L + 1 < live.length && per > 0; L++) {
    for (const i of live[L].nodes) {
      const best = live[L + 1].nodes.map((j) => [j, jaccard(tops[i], tops[j])] as const).filter(([, s]) => s > 0.06).sort((a, b) => b[1] - a[1]).slice(0, per);
      for (const [j, s] of best) { const before = edges.length; addEdge(i, j, "similar", Math.min(1, s * 2)); if (edges.length > before) { similar++; nodes[i].deg--; nodes[j].deg--; } }
    }
  }
  const links = edges.length - similar;
  return { nodes, edges, layers: live, stats: { notes: nodes.filter((n) => n.kind === "vault" || n.kind === "doc").length, code: nodes.filter((n) => n.kind === "code" || n.kind === "test").length, links, similar } };
}

/** Which vault notes belong to a project: inside a folder named after it, or naming it (or one of its aliases) in the text. */
export function vaultNoteFor(project: string | string[], path: string, text: string): boolean {
  const names = (Array.isArray(project) ? project : [project]).map((p) => p.trim().toLowerCase()).filter(Boolean);
  const dirs = path.toLowerCase().split("/").slice(0, -1), head = text.slice(0, 40000);
  return names.some((p) => {
    if (dirs.includes(p)) return true;
    const re = new RegExp(`(^|[^a-z0-9])${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`, "i");
    return re.test(path) || re.test(head);
  });
}
