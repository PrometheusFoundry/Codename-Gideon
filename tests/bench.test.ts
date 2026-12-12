import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractSlice, loadMission, parseClaudeJson, scoreReview, parseTap, totalTokens, sumRecords, compare, markdown } from "../scripts/bench/lib.mjs";

const tasks = JSON.parse(readFileSync(new URL("../scripts/bench/tasks.json", import.meta.url), "utf8")).tasks;
const rec = (tokens: number, found: number, total = 3) => ({ tokens: { in: tokens, out: 0, cacheCreate: 0, cacheRead: 0 }, costUsd: tokens / 1e6, score: { found, total } });

test("extractSlice returns start through end, and fails loudly", () => {
  const src = "a\nexport const X = {\n  k: 1,\n};\nb";
  assert.equal(extractSlice(src, /^export const X/m, /^};/m), "export const X = {\n  k: 1,\n};");
  assert.throws(() => extractSlice(src, /^nope/m, /^};/m), /start not found/);
  assert.throws(() => extractSlice(src, /^export const X/m, /^END/m), /end not found/);
});

test("the real mission.ts yields the roster and the contract", async () => {
  const m = await loadMission(readFileSync(new URL("../src/mission.ts", import.meta.url), "utf8"));
  for (const a of ["Explore", "coder", "tester", "reviewer", "security"]) assert.ok(m.roster[a], a);
  assert.ok(m.contract.includes("You are GIDEON"));
  await assert.rejects(loadMission("export const nothing = 1;"), /slice start not found/);
});

test("parseClaudeJson reads usage and says unknown for what is missing", () => {
  const r = parseClaudeJson(JSON.stringify({ type: "result", result: "hi", total_cost_usd: 0.12, duration_ms: 900, num_turns: 3, usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100 }, modelUsage: { "m-a": {}, "m-b": {} } }));
  assert.equal(r.costUsd, 0.12); assert.equal(r.tokens.in, 10); assert.equal(r.tokens.cacheCreate, "unknown"); assert.equal(totalTokens(r.tokens), "unknown");
  assert.deepEqual(r.models, ["m-a", "m-b"]); assert.equal(r.subAgents, "unknown");
  assert.equal(parseClaudeJson("{}").costUsd, "unknown");
  assert.equal(parseClaudeJson(JSON.stringify({ subagent_stats: { spawned: 4 } })).subAgents, 4);
  const dead = parseClaudeJson(JSON.stringify({ is_error: true, result: "Failed to authenticate", usage: { input_tokens: 0, output_tokens: 0 } }));
  assert.equal(dead.infraFailure, true);
});

test("parseClaudeJson reads stream-json: run totals from modelUsage, turns and text from every result", () => {
  const line = (o: object) => JSON.stringify(o);
  const r = parseClaudeJson([line({ type: "system" }), line({ type: "result", result: "one", num_turns: 4 }), line({ type: "result", result: "two", num_turns: 1, total_cost_usd: 0.1, usage: { input_tokens: 2, output_tokens: 9 },
    modelUsage: { a: { inputTokens: 8, outputTokens: 10, cacheReadInputTokens: 5, cacheCreationInputTokens: 1 }, b: { inputTokens: 4, outputTokens: 20, cacheReadInputTokens: 5, cacheCreationInputTokens: 1 } } })].join("\n"));
  assert.deepEqual(r.tokens, { in: 12, out: 30, cacheCreate: 2, cacheRead: 10 });
  assert.equal(r.turns, 5); assert.equal(r.text, "one\n\ntwo"); assert.equal(r.costUsd, 0.1);
});

test("sumRecords never invents a number", () => {
  const a = { durationMs: 1, costUsd: 0.1, turns: 1, tokens: { in: 1, out: 1, cacheCreate: 1, cacheRead: 1 } };
  assert.equal(sumRecords([a, a]).costUsd, 0.2);
  assert.equal(sumRecords([a, { ...a, costUsd: "unknown" }]).costUsd, "unknown");
});

test("scoreReview counts found, missed and decoy matches", () => {
  const check = tasks.find((t: any) => t.id === 4).phases[0].check;
  const s = scoreReview("src/files.js:5 path traversal via name. src/run.js:5 command injection. src/mathx.js is vulnerable too", check);
  assert.deepEqual(s.found, ["path-traversal", "shell-injection"]); assert.deepEqual(s.missed, ["weak-random"]);
  assert.deepEqual(s.falsePositives, ["clean-files"]); assert.deepEqual(s.score, { found: 2, total: 3 });
  assert.equal(scoreReview("no findings", check).score.found, 0);
});

test("parseTap reads the node:test summary", () => {
  assert.deepEqual(parseTap("ok 1\n# tests 3\n# pass 2\n# fail 1\n"), { pass: 2, fail: 1, total: 3 });
  assert.equal(parseTap("garbage"), null);
});

test("compare applies the roadmap success rules", () => {
  const before = { tasks: { 1: rec(1000, 2), 2: rec(1000, 1), 4: rec(1000, 1), 8: rec(1000, 2) } };
  const good = { tasks: { 1: rec(1040, 2), 2: rec(1200, 3), 4: rec(1100, 2), 8: rec(1250, 3) } };
  const c = compare(before, good, tasks);
  assert.equal(c.rules[0].verdict, "MET"); assert.equal(c.rules[1].verdict, "MET"); assert.equal(c.overall, "MET");
  const bad = compare(before, { tasks: { 1: rec(1100, 2), 2: rec(1200, 3), 4: rec(1100, 2), 8: rec(1300, 3) } }, tasks);
  assert.equal(bad.rules[0].verdict, "NOT MET"); assert.equal(bad.rules[1].verdict, "NOT MET"); assert.equal(bad.overall, "NOT MET");
});

test("cost with no gain is flagged; missing data stays unknown", () => {
  const c = compare({ tasks: { 4: rec(1000, 2) } }, { tasks: { 4: rec(1100, 2) } }, tasks);
  assert.equal(c.rules[2].verdict, "TRIGGERED"); assert.equal(c.overall, "NOT MET");
  const u = compare({ tasks: { 1: rec(1000, 2) } }, { tasks: { 1: { name: "x" } } }, tasks);
  assert.equal(u.rules[0].verdict, "UNKNOWN"); assert.equal(u.overall, "UNKNOWN");
  assert.match(markdown(u), /unknown/);
});

test("a perfect score before and after is a ceiling, not a pass", () => {
  const c = compare({ tasks: { 2: rec(1000, 3) } }, { tasks: { 2: rec(1100, 3) } }, tasks);
  assert.equal(c.rules[1].verdict, "CEILING");
});

test("compare: no evaluable rule is UNKNOWN; different model or task set is refused; hints are shown", () => {
  const e = compare({ tasks: { 3: rec(1000, 1) } }, { tasks: { 3: rec(1000, 1) } }, tasks);
  assert.equal(e.overall, "UNKNOWN");
  assert.throws(() => compare({ model: "a", tasks: { 1: rec(1, 1) } }, { model: "b", tasks: { 1: rec(1, 1) } }, tasks), /model/);
  assert.throws(() => compare({ tasks: { 1: rec(1, 1) } }, { tasks: { 2: rec(1, 1) } }, tasks), /task set/);
  const h = compare({ hint: "no", tasks: { 1: rec(1, 1) } }, { hint: "yes", tasks: { 1: rec(1, 1) } }, tasks);
  assert.match(markdown(h), /hint: no.*hint: yes/s);
});
