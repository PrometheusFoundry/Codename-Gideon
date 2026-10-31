// Tests for src/neural.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGraph, refsOf, kindOf, vaultNoteFor, type NFile } from "../src/neural.ts";

const g = (fs: NFile[]) => buildGraph(fs);
const layerOf = (gr: ReturnType<typeof g>, p: string) => gr.nodes.find((n) => n.path === p)!.layer;
const has = (gr: ReturnType<typeof g>, a: string, b: string, kind?: string) => gr.edges.some((e) => { const x = gr.nodes[e.a].path, y = gr.nodes[e.b].path; return ((x === a && y === b) || (x === b && y === a)) && (!kind || e.kind === kind); });

test("kinds: vault, doc, code, test", () => {
  assert.equal(kindOf({ path: "vault/a.md", text: "", vault: true }), "vault");
  assert.equal(kindOf({ path: "docs/a.md", text: "" }), "doc");
  assert.equal(kindOf({ path: "src/a.ts", text: "" }), "code");
  assert.equal(kindOf({ path: "tests/a.test.ts", text: "" }), "test");
  assert.equal(kindOf({ path: "src/a.spec.ts", text: "" }), "test");
});

test("refs: wikilinks, md links, imports, rust mod, file mentions", () => {
  assert.deepEqual(refsOf({ path: "a.md", text: "see [[Plan#x|alias]] and [b](docs/b.md#top)" }).filter((r) => r.kind === "link").map((r) => r.target), ["Plan", "docs/b.md"]);
  assert.deepEqual(refsOf({ path: "src/a.ts", text: 'import { x } from "./b";\nconst y = await import("../c.js");' }).map((r) => r.target), ["./b", "../c.js"]);
  assert.deepEqual(refsOf({ path: "src/lib.rs", text: "pub mod extras;\nmod x;" }).map((r) => r.target), ["./extras.rs", "./x.rs"]);
  assert.ok(refsOf({ path: "README.md", text: "Key file: `src/mission.ts`." }).some((r) => r.kind === "mention" && r.target === "src/mission.ts"));
});

test("edges resolve to real files only and never duplicate", () => {
  const gr = g([
    { path: "README.md", text: "Start in `src/main.ts`. See [[Plan]] and [[Missing]]. Again `main.ts`." },
    { path: "docs/Plan.md", text: "[back](../README.md)" },
    { path: "src/main.ts", text: 'import { a } from "./a"; import { a2 } from "./a.ts";' },
    { path: "src/a.ts", text: "export const a = 1;" },
  ]);
  assert.ok(has(gr, "README.md", "src/main.ts", "mention"));
  assert.ok(has(gr, "README.md", "docs/Plan.md", "link"));
  assert.ok(has(gr, "src/main.ts", "src/a.ts", "import"));
  assert.equal(gr.edges.filter((e) => e.kind !== "similar").length, 3);
  assert.equal(gr.stats.links, 3);
});

test("layers flow vault -> docs -> code -> tests, and imports go forward", () => {
  const gr = g([
    { path: "vault/idea.md", text: "Build per [[README]]", vault: true },
    { path: "README.md", text: "Entry is `src/main.ts`." },
    { path: "src/main.ts", text: 'import "./util";' },
    { path: "src/util.ts", text: "" },
    { path: "tests/util.test.ts", text: 'import "../src/util.ts";' },
  ]);
  const L = (p: string) => layerOf(gr, p);
  assert.ok(L("vault/idea.md") < L("README.md"));
  assert.ok(L("README.md") < L("src/main.ts"));
  assert.ok(L("src/main.ts") < L("src/util.ts"));
  assert.ok(L("src/util.ts") < L("tests/util.test.ts"));
  assert.deepEqual(gr.layers.map((l) => l.label), ["Vault", "Docs", "Code", "Code", "Tests"]);
});

test("cycles terminate and many layers squeeze to at most 8 without mixing kinds", () => {
  const chain = Array.from({ length: 20 }, (_, i) => ({ path: `src/m${i}.ts`, text: `import "./m${(i + 1) % 20}";` }));
  const docs = Array.from({ length: 6 }, (_, i) => ({ path: `d${i}.md`, text: `[[d${i + 1}]]` }));
  const gr = g([...docs, ...chain]);
  assert.ok(gr.layers.length <= 8);
  for (const l of gr.layers) assert.equal(new Set(l.nodes.map((i) => gr.nodes[i].kind)).size, 1);
});

test("similar synapses only join neighbouring layers and are counted apart", () => {
  const gr = g([
    { path: "voice-queue.md", text: "# Voice queue\nvoice queue speech kokoro" },
    { path: "src/voice.ts", text: "// voice queue speech kokoro" },
  ]);
  const sim = gr.edges.filter((e) => e.kind === "similar");
  assert.equal(sim.length, 1);
  assert.equal(gr.stats.similar, 1);
  assert.equal(Math.abs(gr.nodes[sim[0].a].layer - gr.nodes[sim[0].b].layer), 1);
  assert.equal(buildGraph(gr.nodes.map(() => ({ path: "", text: "" }))).nodes.length, 0);
});

test("vault notes belong to a project by folder or by name", () => {
  assert.ok(vaultNoteFor("Crossload Manager", "Crossload Manager/plan.md", ""));
  assert.ok(vaultNoteFor("gideon", "Runs/x.md", "Run for Gideon today"));
  assert.ok(!vaultNoteFor("gideon", "Runs/x.md", "Run for Gideonish"));
  assert.ok(!vaultNoteFor("", "a.md", "anything"));
});

test("vault notes match any project alias", () => {
  assert.ok(vaultNoteFor(["paddock", "Codename-Gideon", "Gideon"], "Runs/x.md", "Gideon shipped 0.9.16"));
  assert.ok(!vaultNoteFor(["paddock", "c++ (v2)"], "Runs/x.md", "nothing here"));
});
