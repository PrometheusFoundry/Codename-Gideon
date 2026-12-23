// Architecture rules for src/, as pure functions over file text. No file access here, so tests can feed in fixtures.
// Rules (enforcement continuum, hard layer): no import cycles; modules covered by unit tests ("core") never touch the DOM or Tauri
// and never import a UI module; forbidden patterns stay out. Known exceptions live in architecture-rules.json with a reason.

const IMPORT = /(?:import|export)\s[^'";]*?from\s*["']([^"']+)["']|import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
const blank = (m) => m.replace(/[^\n]/g, " ");
export const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|[^:"'`\\])\/\/.*$/gm, (m, a) => a + " ".repeat(m.length - a.length));

export function importsOf(text, { runtimeOnly = false } = {}) {
  const t = strip(text);
  return [...t.matchAll(IMPORT)].filter((m) => !(runtimeOnly && /^\s*(?:import|export)\s+type\b/.test(m[0]))).map((m) => m[1] ?? m[2] ?? m[3]);
}
const localName = (spec) => (spec.startsWith("./") ? spec.slice(2).replace(/\.(ts|js)$/, "") + ".ts" : null);

export function findCycles(graph) {
  const seen = {}, stack = [], out = [];
  const dfs = (f) => {
    seen[f] = 1; stack.push(f);
    for (const n of graph[f] ?? []) {
      if (seen[n] === 1) out.push([...stack.slice(stack.indexOf(n)), n]);
      else if (!seen[n] && graph[n]) dfs(n);
    }
    stack.pop(); seen[f] = 2;
  };
  for (const f of Object.keys(graph)) if (!seen[f]) dfs(f);
  return out;
}

const usesDom = (t) => /(^|[^\w.$])(document|localStorage|sessionStorage)\.|(^|[^\w.$])window\.(?!match)\w/.test(strip(t));

/**
 * @param {{files: Record<string,string>, tested: string[], rules: {exceptions?: Record<string,string>, forbidden?: {id:string,pattern:string,message:string}[], knownCycles?: string[]}}} input
 * `files` maps "name.ts" to its text. `tested` lists the src modules some unit test imports.
 */
export function checkArchitecture({ files, tested, rules }) {
  const ex = rules.exceptions ?? {};
  const findings = [];
  const graph = {}; const ext = {};
  for (const [f, t] of Object.entries(files)) {
    const specs = importsOf(t, { runtimeOnly: true });
    graph[f] = specs.map(localName).filter((x) => x && files[x]);
    ext[f] = specs.filter((s) => !s.startsWith("."));
  }
  const known = new Set(rules.knownCycles ?? []);
  for (const c of findCycles(graph)) {
    const key = c.join(">");
    if (!known.has(key)) findings.push({ level: "FAIL", rule: "no-cycles", path: c[0], message: `import cycle: ${key}` });
  }
  const core = new Set(tested.filter((f) => files[f]));
  const ui = new Set(Object.keys(files).filter((f) => !core.has(f) && usesDom(files[f])));
  for (const f of core) {
    if (ex[f]) continue;
    if (ext[f].some((s) => s.startsWith("@tauri-apps"))) findings.push({ level: "FAIL", rule: "core-no-tauri", path: `src/${f}`, message: `${f} is covered by unit tests and must not import @tauri-apps (move the native call to a UI or adapter module)` });
    if (usesDom(files[f])) findings.push({ level: "FAIL", rule: "core-no-dom", path: `src/${f}`, message: `${f} is covered by unit tests and must not touch document, window or storage` });
    for (const d of graph[f]) if (ui.has(d)) findings.push({ level: "FAIL", rule: "core-no-ui-import", path: `src/${f}`, message: `${f} imports UI module ${d}` });
  }
  for (const f of Object.keys(ex)) if (!files[f]) findings.push({ level: "WARN", rule: "stale-exception", path: "architecture-rules.json", message: `exception for ${f}, which no longer exists` });
  for (const r of rules.forbidden ?? []) {
    const re = new RegExp(r.pattern);
    for (const [f, t] of Object.entries(files)) {
      if ((r.allow ?? []).includes(f)) continue;
      const hit = (r.scanComments ? t : strip(t)).split("\n").findIndex((l) => re.test(l));
      if (hit >= 0) findings.push({ level: "FAIL", rule: r.id, path: `src/${f}:${hit + 1}`, message: r.message });
    }
  }
  return { status: findings.some((x) => x.level === "FAIL") ? "FAIL" : "PASS", findings, summary: { modules: Object.keys(files).length, core: core.size, ui: ui.size, exceptions: Object.keys(ex).length } };
}
