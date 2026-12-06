// Frozen TS-vs-Rust parity fixture for src/recall.ts. Run: npm run parity:gen
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "../../src/memory.ts";
import type { Memory } from "../../src/memory.ts";
import { recall, packText, estimateTokens } from "../../src/recall.ts";
import { writeFixture, wellFormed } from "./util.ts";

const ROOT = fileURLToPath(new URL("../fixtures/recall-vault/", import.meta.url));
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith(".md") ? [p] : []; });
const vault = walk(ROOT).map((p) => parse(readFileSync(p, "utf8"))).filter((m): m is Memory => !!m);
const queries: { task: string; project: string }[] = JSON.parse(readFileSync(join(ROOT, "queries.json"), "utf8"));

const NOW = "2026-11-22T00:00:00.000Z";
const ALL_TASK = "type check tests install router model api key terminal deploy migration mission stall handoff memory typescript windows git rules";
const mk = (o: Partial<Memory> & { id: string }): Memory => ({
  type: "fact", scope: "project:gideon", subject: "x.y", claim: "claim", status: "verified", confidence: "high",
  sources: [{ kind: "code", ref: "src/x.ts", agent: "forge", session: "sess-1", at: "2026-11-01T00:00:00.000Z" }],
  created: "2026-11-01T00:00:00.000Z", updated: "2026-11-01T00:00:00.000Z", last_verified: "2026-11-01T00:00:00.000Z", supersedes: [], conflicts_with: [], ...o } as Memory);

type Case = { q: { task: string; project: string; now: string }; opts?: { maxItems?: number; maxTokens?: number }; out?: unknown };
const run = (notes: Memory[], c: Case) => {
  const r = recall(notes, c.q, c.opts);
  return { ...c, out: { rules: r.rules.map((m) => m.id), items: r.items.map((i) => ({ id: i.m.id, score: i.score })), pack: packText(r) } };
};
const group = (notes: Memory[], cases: (Case | Case["q"])[]) => ({ notes, cases: cases.map((c) => wellFormed(run(notes, "q" in c ? c : { q: c }))) });

const big = { maxItems: 100, maxTokens: 100000 };
const vaultCases: Case[] = [
  ...queries.map((q) => ({ q: { task: q.task, project: q.project, now: NOW } })),
  ...["gideon", "tknl", "other", ""].map((project) => ({ q: { task: ALL_TASK, project, now: NOW }, opts: big })),
  ...["gideon", "tknl", "other"].map((project) => ({ q: { task: ALL_TASK + " hosting netlify timeout stripe pnpm clippy windows", project, now: NOW }, opts: big })),
  ...[0, 20, 60, 120, 300].map((maxTokens) => ({ q: { task: ALL_TASK, project: "gideon", now: NOW }, opts: { maxTokens, maxItems: 100 } })),
  { q: { task: "which tauri version is gideon built on", project: "gideon", now: NOW } },
  { q: { task: "run the test suite", project: "gideon", now: NOW } },
  { q: { task: "run the test suite", project: "gideon", now: NOW }, opts: { maxItems: 0 } },
  { q: { task: "run the test suite", project: "gideon", now: NOW }, opts: { maxItems: -3 } },
  { q: { task: "run the test suite", project: "gideon", now: NOW }, opts: { maxItems: 2, maxTokens: 400 } },
  { q: { task: "deploy the site hosting", project: "gideon", now: NOW } },
  { q: { task: "zzzz qqqq", project: "gideon", now: NOW } },
  { q: { task: "", project: "gideon", now: NOW } },
  { q: { task: "the and for with", project: "gideon", now: NOW } },
  { q: { task: "TESTS Testing tested TYPECHECK type-check", project: "gideon", now: NOW } },
  { q: { task: "اردو 😀 tests", project: "gideon", now: NOW } },
  { q: { task: "KELVIN K tests", project: "gideon", now: NOW } },
  // time: far future (all stale), epoch, invalid and odd dates
  ...["2027-11-22T00:00:00.000Z", "2030-01-01T00:00:00Z", "2026-11-02T00:00:00.000Z", "2026-02-01", "2026", "1970-01-01T00:00:00.000Z", "garbage", "", "2026-11-22T10:00:00+05:30"]
    .map((now) => ({ q: { task: ALL_TASK, project: "gideon", now }, opts: big })),
];

const base = { subject: "cache.policy", claim: "cache policy", scope: "project:gideon" };
const q = (task: string, project = "gideon", now = NOW) => ({ task, project, now });
const adHoc: Memory[] = [
  mk({ id: "u1", type: "instruction", subject: "lint.clippy", claim: "clippy before commit", approved_by: undefined }),
  mk({ id: "u2", type: "preference", subject: "lint.clippy", claim: "clippy before commit" }),
  mk({ id: "a1", type: "instruction", subject: "lint.clippy", claim: "clippy before commit", approved_by: "user" }),
  mk({ id: "a2", type: "preference", subject: "lint.clippy", claim: "clippy always", approved_by: "user", scope: "global" }),
  mk({ id: "a3", type: "instruction", subject: "lint.clippy", claim: "clippy x", approved_by: "user", status: "conflicted" }),
  mk({ id: "a4", type: "instruction", subject: "lint.clippy", claim: "clippy y", approved_by: "", }),
  mk({ id: "dup", subject: "lint.clippy", claim: "clippy first" }), mk({ id: "dup", subject: "lint.clippy", claim: "clippy second" }),
  mk({ id: "p1", status: "proposed", subject: "lint.clippy", claim: "clippy" }), mk({ id: "s1", status: "superseded", subject: "lint.clippy", claim: "clippy" }),
  mk({ id: "r1", status: "retracted", subject: "lint.clippy", claim: "clippy" }), mk({ id: "o1", scope: "project:other", subject: "lint.clippy", claim: "clippy" }),
  mk({ id: "i1", status: "inferred", last_verified: undefined, subject: "lint.clippy", claim: "clippy inferred" }),
  mk({ id: "c1", status: "conflicted", subject: "lint.clippy", claim: "clippy conflicted" }),
  mk({ id: "c2", status: "conflicted", conflicts_with: ["c1", "zz"], subject: "lint.clippy", claim: "clippy conflicted too" }),
];
const ranking: Memory[] = [
  mk({ id: "b-verified", ...base }), mk({ id: "a-inferred", ...base, status: "inferred", last_verified: undefined }),
  mk({ id: "z-fresh", ...base, last_verified: "2026-11-15T00:00:00.000Z" }),
  mk({ id: "a-stale", ...base, last_verified: "2026-01-01T00:00:00.000Z", updated: "2026-01-01T00:00:00.000Z" }),
  mk({ id: "m-mid", ...base, last_verified: "2026-08-01T00:00:00.000Z" }),
  mk({ id: "p-same", ...base }), mk({ id: "a-global", ...base, scope: "global" }),
  mk({ id: "bad-date", ...base, last_verified: "nope", updated: "nope" }), mk({ id: "empty-lv", ...base, last_verified: "" }),
  mk({ id: "future", ...base, last_verified: "2027-05-01T00:00:00.000Z" }),
  mk({ id: "dateonly", ...base, last_verified: "2026-11-20" }),
  mk({ id: "z1", subject: "router.models", claim: "something unrelated here" }), mk({ id: "a1x", subject: "other.thing", claim: "the router picks models" }),
  mk({ id: "n1", subject: "other.thing", claim: "nothing in common" }),
  ...["d", "b", "a", "c"].map((k) => mk({ id: `tie-${k}`, subject: "tie.break", claim: "tie break" })),
  mk({ id: "😀", subject: "tie.break", claim: "tie break" }), mk({ id: "￮", subject: "tie.break", claim: "tie break" }),
  mk({ id: "top", subject: "link.topic", claim: "link topic alpha beta", conflicts_with: ["linked"], status: "conflicted" }),
  mk({ id: "linked", subject: "other.note", claim: "link", conflicts_with: ["top"] }), mk({ id: "a-plain", subject: "other.note", claim: "link" }),
  mk({ id: "sup-new", subject: "link.topic", claim: "link topic newer", supersedes: ["a-plain"] }),
  mk({ id: "stem", subject: "stem.words", claim: "studies parties tested walking boxes classes glass runs cats ies" }),
];
const texty: Memory[] = [
  mk({ id: "long", subject: "a.longnote", claim: "longnote " + "word\n".repeat(200) }),
  mk({ id: "huge0", subject: "build.typecheck", claim: "typecheck ".repeat(100) }),
  ...Array.from({ length: 30 }, (_, i) => mk({ id: `h${String(i).padStart(2, "0")}`, subject: "build.typecheck", claim: "typecheck ".repeat(100) })),
  mk({ id: "exact240", subject: "len.note", claim: "lennote " + "x".repeat(232) }), mk({ id: "exact241", subject: "len.note", claim: "lennote " + "x".repeat(233) }),
  mk({ id: "emoji", subject: "emoji.note", claim: "emojinote " + "😀".repeat(100) }), mk({ id: "emoji2", subject: "emoji.note", claim: "emojinote ✓ اردو    spaced\t\tout " }),
  mk({ id: "ws-subject", subject: "ws.subject", claim: "wsnote one" }), mk({ id: "ws2", subject: "a  b\tc", claim: "wsnote two", status: "inferred" }),
  mk({ id: "src-multi", subject: "src.multi", claim: "srcnote", sources: [{ kind: "agent", ref: "", at: "t" }, { kind: "web", ref: "https://example.com/" + "p".repeat(100), at: "t" }, { kind: "doc", ref: "README.md", at: "t" }] }),
  mk({ id: "src-user", subject: "src.user", claim: "srcnote", sources: [{ kind: "doc", ref: "d", at: "t" }, { kind: "user", ref: "chat   msg\n4", at: "t" }] }),
  mk({ id: "src-none", subject: "src.none", claim: "srcnote", sources: [] }), mk({ id: "src-empty", subject: "src.empty", claim: "srcnote", sources: [{ kind: "agent", ref: "", at: "t" }] }),
  mk({ id: "src-ref80", subject: "src.ref", claim: "srcnote", sources: [{ kind: "code", ref: "r".repeat(80), at: "t" }] }), mk({ id: "src-ref81", subject: "src.ref", claim: "srcnote", sources: [{ kind: "code", ref: "r".repeat(81), at: "t" }] }),
  mk({ id: "src-ref-ws", subject: "src.ref", claim: "srcnote", sources: [{ kind: "code", ref: "r ".repeat(60), at: "t" }] }),
  mk({ id: "conf-none", subject: "conf.none", claim: "confnote", status: "conflicted" }), mk({ id: "conf-two", subject: "conf.two", claim: "confnote", status: "conflicted", conflicts_with: ["a", "b"] }),
  mk({ id: "rule-long", type: "instruction", subject: "rule.long", claim: "rulenote " + "y".repeat(300), approved_by: "user" }),
];

const groups = [
  group(vault, vaultCases),
  group(adHoc, [q("run clippy lint"), q("clippy"), q("clippy", "other"), q("clippy", ""), { q: q("clippy"), opts: { maxTokens: 30 } }]),
  group(ranking, [q("cache policy"), q("router"), q("tie break"), q("link topic"), q("link"), q("stem study party test walk box class glass run cat"), q("cache policy", "gideon", "2026-11-22T00:00:00Z"),
    q("cache policy", "gideon", "bad"), q("cache policy", "gideon", "2020-01-01")]),
  group(texty, [q("longnote"), q("typecheck"), q("lennote"), q("emojinote"), q("wsnote"), q("srcnote"), q("confnote"), q("rulenote"), { q: q("srcnote"), opts: { maxItems: 3 } }, { q: q("typecheck"), opts: { maxTokens: 700 } }, { q: q("typecheck"), opts: { maxTokens: 1400 } }]),
];

const packNotes = [...texty.slice(31), ...vault.slice(0, 4)];
const packCases = [
  { rules: [], items: [] }, { rules: [packNotes[0]], items: [] }, { rules: [], items: packNotes.slice(1, 6).map((m, i) => ({ m, score: i })) },
  { rules: packNotes.slice(6, 8), items: packNotes.slice(1, 4).map((m) => ({ m, score: 1 })) },
].map((r) => ({ in: r, out: packText(r as never) }));

const tokenIn = ["", "a", "abcd", "abcde", "😀", "😀😀", "اردو", "x".repeat(1000), "x".repeat(1001), "a b", "é"];
const dates = ["2026-11-22T10:00:00Z", "2026-11-22T10:00:00.000Z", "2026-11-22T10:00Z", "2026-11-22T10:00:00.5Z", "2026-11-22T10:00:00.123456789Z", "2026-11-22T10:00:00+05:30", "2026-11-22T10:00:00-0530",
  "2026-11-22T10:00:00+05", "2026-11-22", "2026-11", "2026", "+002026-11-22T00:00:00Z", "-000001-01-01T00:00:00Z", "-000000-01-01T00:00:00Z", "2026-02-30", "2026-02-29", "2024-02-29", "2026-13-01", "2026-00-10", "2026-11-00",
  "2026-11-31", "2026-11-22T24:00:00Z", "2026-11-22T24:00:01Z", "2026-11-22T10:60:00Z", "2026-11-22T10:00:60Z", "2026-11-22t10:00:00z", "2026-11-22T10", "2026-11-22T10:00:00.Z", "2026-11-22T10:00:00,5Z", "20261122",
  "not a date", "", "  2026-11-22T10:00:00Z  ", "2026-11-22T10:00:00Z ", "1970-01-01T00:00:00Z", "0000-01-01T00:00:00Z", "9999-12-31T23:59:59.999Z", "275760-09-13T00:00:00Z", "+275760-09-13T00:00:00.000Z", "+275760-09-13T00:00:00.001Z",
  "-271821-04-20T00:00:00Z", "-271821-04-19T23:59:59.999Z", "2026-11-22T10:00:00.000+00:00", "2026-11-22T10:00:00.000-00:00", "2026-11-22T10:00:00+24:00", "2026-11-22T10:00:00+23:59", "2026-11-22T10:00:00+05:60",
  "2026-11-22T1:00:00Z", "2026-11-22T10:00:00ZZ", "2026-11-22T10:00:00Z\n", "1e3", "1999-12-31T23:59:59.999Z", "2100-02-28T00:00:00Z", "1900-03-01T00:00:00Z", "1600-02-29T12:00:00Z"];
const dateCases = dates.map((s) => ({ in: s, out: Date.parse(s) }));

const total = { groups: groups.map((g) => g.cases.length), pack: packCases.length, tokens: tokenIn.length, dates: dateCases.length };
const size = writeFixture("recall/recall.json", { groups, pack: wellFormed(packCases), tokens: tokenIn.map((s) => ({ in: s, out: estimateTokens(s) })), dates: dateCases.map((d) => ({ in: d.in, out: Number.isNaN(d.out) ? null : d.out })) });
console.log(`recall: ${JSON.stringify(total)}, ${size} bytes`);
