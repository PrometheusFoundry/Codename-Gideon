import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCitation, judge, findConflicts, freshness, checkReport, renderReport, type Source, type Claim } from "../src/claims.ts";

const S: Source[] = [
  { id: "a", label: "spec.md", kind: "file", text: "Intro\nThe timeout is 30 seconds.\nRetries default to 3.", retrievedAt: "2027-01-01T00:00:00Z" },
  { id: "b", label: "notes.md", kind: "doc", text: "The   timeout is\n45 seconds in v2." },
];
const NOW = new Date("2027-01-02T00:00:00Z");

test("a quote is checked against the source text, with its line", () => {
  assert.deepEqual(checkCitation({ source: "a", quote: "Retries default to 3." }, S), { found: true, exact: true, line: 3 });
  const n = checkCitation({ source: "b", quote: "the timeout is 45 seconds" }, S); assert.equal(n.found, true); assert.equal(n.exact, false);
  assert.equal(checkCitation({ source: "a", quote: "The timeout is 99 seconds." }, S).found, false);
  assert.equal(checkCitation({ source: "zzz", quote: "anything long enough" }, S).found, false);
  assert.equal(checkCitation({ source: "a", quote: "is" }, S).found, false); // too short to prove anything
});
test("a fact needs a verified quote; an inference needs a verified premise; a recommendation is never a fact", () => {
  const f = (c: Partial<Claim>): Claim => ({ id: "c", kind: "fact", text: "t", cites: [], ...c });
  assert.equal(judge(f({ cites: [{ source: "a", quote: "The timeout is 30 seconds." }] }), S).cls, "verified");
  assert.equal(judge(f({}), S).cls, "unverified");
  assert.ok(judge(f({}), S).problems.includes("a factual claim with no citation"));
  assert.equal(judge(f({ cites: [{ source: "a", quote: "made up sentence here" }] }), S).cls, "unverified");
  assert.equal(judge(f({ kind: "inference", cites: [{ source: "a", quote: "Retries default to 3." }] }), S).cls, "inference");
  assert.equal(judge(f({ kind: "inference" }), S).cls, "unverified");
  assert.equal(judge(f({ kind: "recommendation" }), S).cls, "recommendation");
});
test("confidence: two independent exact sources are high, one exact is medium, only a normalized match is low", () => {
  const two = judge({ id: "x", kind: "fact", text: "t", cites: [{ source: "a", quote: "The timeout is 30 seconds." }, { source: "b", quote: "The   timeout is\n45 seconds in v2." }] }, S);
  assert.equal(two.confidence, "high");
  assert.equal(judge({ id: "x", kind: "fact", text: "t", cites: [{ source: "a", quote: "Retries default to 3." }] }, S).confidence, "medium");
  assert.equal(judge({ id: "x", kind: "fact", text: "t", cites: [{ source: "b", quote: "the timeout is 45 seconds in v2" }] }, S).confidence, "low");
});
test("conflicting verified claims are both kept and reported; the report is not ok", () => {
  const cl: Claim[] = [
    { id: "1", kind: "fact", text: "timeout 30", subject: "timeout", value: "30", cites: [{ source: "a", quote: "The timeout is 30 seconds." }] },
    { id: "2", kind: "fact", text: "timeout 45", subject: "Timeout", value: "45", cites: [{ source: "b", quote: "timeout is 45 seconds in v2" }] },
  ];
  const r = checkReport(cl, S, NOW);
  assert.equal(r.counts.conflicting, 2); assert.equal(r.ok, false); assert.equal(r.conflicts.length, 1);
  assert.ok(r.problems.some((p) => /disagree about "timeout"/i.test(p)));
});
test("an unsourced important fact fails the report; an unimportant one does not; undated sources are listed", () => {
  const bad = checkReport([{ id: "1", kind: "fact", text: "x", cites: [] }], S, NOW); assert.equal(bad.ok, false);
  const meh = checkReport([{ id: "1", kind: "fact", text: "x", cites: [], important: false }], S, NOW); assert.equal(meh.ok, true);
  const r = checkReport([{ id: "1", kind: "fact", text: "x", cites: [{ source: "b", quote: "timeout is 45 seconds in v2" }] }], S, NOW);
  assert.ok(r.staleSources.some((s) => s.startsWith("b (unknown)")));
});
test("freshness: a missing date is unknown, never fresh", () => {
  assert.equal(freshness(S[0], NOW), "fresh"); assert.equal(freshness(S[1], NOW), "unknown");
  assert.equal(freshness({ ...S[0], retrievedAt: "2026-01-01T00:00:00Z" }, NOW), "stale");
  assert.equal(freshness({ ...S[0], retrievedAt: "garbage" }, NOW), "unknown");
});
test("the rendered report shows class, confidence and the source line", () => {
  const md = renderReport(checkReport([{ id: "1", kind: "fact", text: "Retries are 3", cites: [{ source: "a", quote: "Retries default to 3." }] }, { id: "2", kind: "fact", text: "Unbacked", cites: [] }], S, NOW), S);
  assert.match(md, /\*\*VERIFIED\*\* \(medium\) Retries are 3 \[spec\.md:3\]/); assert.match(md, /\*\*UNVERIFIED\*\* \(none\) Unbacked/);
});
