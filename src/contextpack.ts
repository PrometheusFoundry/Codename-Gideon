// Context pack: the few lines a task needs, picked from files the repo already keeps. No model call, no new store.
// Pure, so node tests can run it; scripts/contextpack.ts reads the files. Every line names its source.

export type Feature = { id: string; name: string; files: string[]; purpose: string; path: string };
export type Pack = { text: string; sources: string[] };
export type PackInput = { features: Feature[]; invariants: string; patterns?: string; bugs?: string };

const words = (s: string) => new Set((s.toLowerCase().match(/[a-z][a-z0-9]{3,}/g) ?? []).filter((w) => !STOP.has(w)));
const STOP = new Set(["that", "this", "with", "from", "have", "will", "into", "when", "then", "than", "task", "make", "file", "files", "should"]);
const PATH = /[\w.-]+(?:\/[\w.-]+)*\.[a-z0-9]{1,5}\b/gi;

/** Reads the front matter and the Purpose section of a feature-map file. Undefined when it has no id or files. */
export function parseFeature(md: string, path = ""): Feature | undefined {
  const t = md.replace(/\r\n/g, "\n"), fm = /^---\n([\s\S]*?)\n---/.exec(t)?.[1] ?? "";
  const get = (k: string) => new RegExp(`^${k}:\\s*(.*)$`, "m").exec(fm)?.[1].trim() ?? "";
  const id = get("id"), files = get("files").split(",").map((f) => f.trim()).filter(Boolean);
  if (!id || !files.length) return undefined;
  const purpose = /## Purpose\n+([\s\S]*?)(?:\n## |$)/.exec(t)?.[1].trim().split("\n")[0] ?? "";
  return { id, name: get("name") || id, files, purpose, path };
}

/** Score = 3 per named file the feature owns + 1 per shared keyword. Features that score 0 are left out. */
export function pickFeatures(task: string, features: Feature[], max = 2): Feature[] {
  const named = new Set((task.match(PATH) ?? []).map((p) => p.replace(/\\/g, "/")));
  const tw = words(task);
  return features
    .map((f) => {
      const own = f.files.filter((p) => named.has(p) || [...named].some((n) => p.endsWith("/" + n) || n.endsWith("/" + p))).length;
      const kw = [...words(`${f.name} ${f.purpose}`)].filter((w) => tw.has(w)).length;
      return { f, s: own * 3 + kw };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, max)
    .map((x) => x.f);
}

/** The lines of a text block that share a keyword with the task, best first. */
const related = (task: string, block: string | undefined, max: number) => {
  const tw = words(task);
  return (block ?? "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#") || /^## \d{4}-/.test(l))
    .map((l) => ({ l, s: [...words(l)].filter((w) => tw.has(w)).length }))
    .filter((x) => x.s >= 2).sort((a, b) => b.s - a.s).slice(0, max).map((x) => x.l);
};

export function contextPack(task: string, inp: PackInput, cap = 3000): Pack {
  const parts: string[] = [], sources: string[] = [];
  const add = (head: string, lines: string[], src: string) => {
    if (!lines.length) return;
    parts.push(`${head} (from ${src}):\n` + lines.map((l) => `- ${l}`).join("\n"));
    sources.push(src);
  };
  for (const f of pickFeatures(task, inp.features)) add(`Feature ${f.name}`, [f.purpose, `files: ${f.files.slice(0, 8).join(", ")}${f.files.length > 8 ? ", …" : ""}`].filter((l) => l.replace(/^files: /, "")), f.path || f.id);
  add("Invariants to keep", inp.invariants.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^\d+\.\s/.test(l)).map((l) => l.replace(/\*\*/g, "").slice(0, 200)), "docs/invariants.md");
  add("Earlier notes on similar work", related(task, inp.patterns, 3), ".paddock/patterns.md");
  add("Known bugs", related(task, inp.bugs, 3), "docs/known-bugs.md");
  let text = parts.join("\n\n");
  if (text.length > cap) text = text.slice(0, cap - 1).replace(/\n[^\n]*$/, "") + "\n…(cut to fit)";
  return { text, sources };
}
