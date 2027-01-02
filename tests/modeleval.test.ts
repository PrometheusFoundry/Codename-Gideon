import { test } from "node:test";
import assert from "node:assert/strict";
import { CASES, CATEGORIES, gradeReply, planRun, summarize, dispatchHint, compareToReal, type Candidate } from "../src/modeleval.ts";

const cand = (spec: string, o: Partial<Candidate> = {}): Candidate => ({ spec, provider: "claude", available: true, external: false, ...o });

test("every category has at least one case; cases carry a token cap; graders are deterministic", () => {
  for (const c of CATEGORIES) assert.ok(CASES.some((x) => x.category === c), c);
  assert.ok(CASES.every((c) => c.maxOutputTokens > 0 && c.maxOutputTokens <= 200));
  assert.ok(CASES.every((c) => c.grade("nonsense reply") === c.grade("nonsense reply")));
});
test("known right and wrong answers are graded right", () => {
  const g = (id: string, r: string) => gradeReply("m", id, r).score;
  assert.equal(g("code-predict", "36"), 1); assert.equal(g("code-predict", "42"), 0);
  assert.equal(g("reason-order", "Ben"), 1); assert.equal(g("reason-order", "Ana"), 0);
  assert.equal(g("instr-format", "- apple\n- pear\n- fig"), 1); assert.equal(g("instr-format", "Here:\n- a\n- b\n- c"), 0);
  assert.equal(g("instr-last-word", "It rained all day, so bring an umbrella."), 0); assert.equal(g("instr-last-word", "Rain fell so bring an umbrella."), 1);
  assert.equal(g("ctx-recall", "PLUM-4417"), 1);
  assert.equal(g("tool-call", 'Sure: {"name":"add","args":{"a":17,"b":25}}'), 1); assert.equal(g("tool-call", '{"name":"add","args":{"a":"17","b":25}}'), 0);
  assert.equal(g("struct-json", '{"city":"Lisbon","pop":545000,"coastal":true}'), 1); assert.equal(g("struct-json", "Lisbon is coastal"), 0);
});
test("a missing or empty reply scores 0 and counts as an error, and an unknown case throws", () => {
  const r = gradeReply("m", "code-predict", undefined); assert.equal(r.score, 0); assert.equal(r.error, true);
  assert.equal(gradeReply("m", "code-predict", "  ").error, true);
  assert.throws(() => gradeReply("m", "nope", "x"));
});
test("planning: unavailable, escalation and outside-provider models are skipped with a reason; nothing is invented", () => {
  const plan = planRun([cand("claude-sonnet-5-5", { external: true }), cand("claude-opus-5-6", { external: true }), cand("local:unsloth", { provider: "local" }), cand("gone", { available: false })], { allowExternal: false });
  assert.deepEqual(plan.run.map((r) => r.spec), ["local:unsloth"]);
  assert.equal(plan.skipped.length, 3);
  const allowed = planRun([cand("claude-sonnet-5-5", { external: true }), cand("claude-opus-5-6", { external: true })], { allowExternal: true });
  assert.deepEqual(allowed.run.map((r) => r.spec), ["claude-sonnet-5-5"]); // escalation still off
});
test("offline runs keep local models and drop outside providers even if allowed; low memory holds local models back", () => {
  const p = planRun([cand("claude-sonnet-5-5", { external: true }), cand("local:a", { provider: "local" })], { allowExternal: true, offline: true });
  assert.deepEqual(p.run.map((r) => r.spec), ["local:a"]);
  assert.equal(planRun([cand("local:a", { provider: "local" })], { allowExternal: false, lowMemory: true }).run.length, 0);
});
test("the prompts Gideon would send contain nothing private", () => {
  const text = CASES.map((c) => c.prompt).join("\n");
  assert.ok(!/[A-Za-z]:\\|\/home\/|\/Users\/|@[\w-]+\.\w+|sk-|api[_-]?key|paddock|gideon/i.test(text));
});
test("summaries keep errors in the average, mark incomplete runs, and feed dispatch hints only when complete", () => {
  const full = CASES.map((c) => gradeReply("good", c.id, c.id === "code-predict" ? "36" : undefined, { latencyMs: 100, tokensOut: 10, costUsd: 0.001 }));
  const part = [gradeReply("part", "code-predict", "36")];
  const [a, b] = summarize([...full, ...part]);
  const good = [a, b].find((s) => s.spec === "good")!, partial = [a, b].find((s) => s.spec === "part")!;
  assert.equal(good.n, CASES.length); assert.ok(good.errors === CASES.length - 1); assert.equal(good.complete, true); assert.equal(partial.complete, false);
  assert.ok(good.score < 0.2);
  assert.deepEqual(dispatchHint([good, partial], "coding").map((h) => h.spec), ["good"]);
  assert.ok(dispatchHint([good], "coding")[0].note.includes("benchmark only"));
});
test("benchmark and real results are compared, never merged", () => {
  const sums = [{ spec: "m", n: 10, score: 0.9, byCategory: {}, errors: 0, complete: true }];
  const cells = [{ model: "m", kind: "all", tasks: 9, judged: 9, verified: 3, verifiedRate: 0.33, enough: true, unpriced: 0, escalation: false, shared: 0 }];
  const out = compareToReal(sums, cells as any); assert.equal(out.length, 1); assert.match(out[0].note, /fails more real tasks/);
  assert.equal(compareToReal(sums, [{ ...cells[0], enough: false }] as any).length, 0); // too few real tasks to say
});
