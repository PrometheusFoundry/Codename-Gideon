import { test } from "node:test";
import assert from "node:assert/strict";
import { isLegacyConsoleText, menuTrigger, ofKind, protectedRanges, toRequest, type Mention, type Seg } from "../src/mentions.ts";

const A = (id: string): Seg => ({ t: "mention", mention: { kind: "agent", id, label: id.toUpperCase() } });
const M = (spec: string, label = spec): Seg => ({ t: "mention", mention: { kind: "model", spec, label } });
const T = (text: string): Seg => ({ t: "text", text });
const ids = (r: ReturnType<typeof toRequest>) => r.mentions.map((p) => (p.mention.kind === "model" ? p.mention.spec : (p.mention as { id: string }).id));

test("single agent token becomes a typed mention and leaves the text", () => {
  const r = toRequest([A("atlas"), T(" review the design")]);
  assert.equal(r.text, "review the design");
  assert.deepEqual(ids(r), ["atlas"]);
  assert.equal(r.mentions[0].mention.kind, "agent");
  assert.equal(r.authorizedBy, "user");
});
test("several agents and a model keep their order", () => {
  const r = toRequest([A("atlas"), T(" "), A("forge"), T(" "), A("critic"), T(" "), M("claude-sonnet-5-6"), T(" do it")]);
  assert.deepEqual(ids(r), ["atlas", "forge", "critic", "claude-sonnet-5-6"]);
  assert.equal(r.text, "do it");
});
test("a model after exactly one agent is that agent's; after several it covers the mission", () => {
  const one = toRequest([A("atlas"), T(" "), M("claude-opus-5-6"), T(" assess")]);
  assert.equal(one.mentions[1].bound, "agent:atlas");
  const many = toRequest([A("atlas"), T(" "), A("forge"), T(" "), M("claude-sonnet-5-6"), T(" go")]);
  assert.equal(many.mentions[2].bound, "mission");
});
test("a model with no agent in its run, or separated by words, covers the mission", () => {
  assert.equal(toRequest([M("claude-opus-5-6"), T(" plan it")]).mentions[0].bound, "mission");
  const sep = toRequest([A("atlas"), T(" look at this then use "), M("claude-opus-5-6")]);
  assert.equal(sep.mentions[1].bound, "mission");
});
test("two runs bind separately", () => {
  const r = toRequest([A("atlas"), T(" "), M("claude-opus-5-6"), T(" design. "), A("forge"), T(" "), M("claude-sonnet-5-6"), T(" build.")]);
  assert.equal(r.mentions[1].bound, "agent:atlas");
  assert.equal(r.mentions[3].bound, "agent:forge");
});
test("duplicates stay in the request (the plan decides what to do with them)", () => {
  assert.equal(ofKind(toRequest([A("atlas"), T(" "), A("atlas"), T(" x")]), "agent").length, 2);
});
test("machine tokens are kept as typed machine mentions, never bound", () => {
  const r = toRequest([{ t: "mention", mention: { kind: "machine", id: "m1", label: "Desktop" } }, T(" run")]);
  assert.equal(r.mentions[0].mention.kind, "machine");
  assert.equal(r.mentions[0].bound, undefined);
});

test("tokens inside a fenced block, inline code, a quote line or a quoted phrase are plain text, and are reported", () => {
  const cases: Seg[][] = [
    [T("```\nrun "), A("forge"), T("\n```\nreal task")],
    [T("use `"), A("forge"), T("` here")],
    [T("> "), A("forge"), T(" said so\nreal task")],
    [T('he said "'), A("forge"), T('" loudly')],
  ];
  for (const segs of cases) {
    const r = toRequest(segs);
    assert.equal(r.mentions.length, 0, JSON.stringify(segs));
    assert.deepEqual(r.demoted.map((m: Mention) => m.kind), ["agent"]);
    assert.match(r.text, /@FORGE/);
  }
});
test("an unclosed fence protects to the end; a closed one does not protect what follows", () => {
  assert.equal(toRequest([T("```\nfoo "), A("forge")]).mentions.length, 0);
  const r = toRequest([T("```\nfoo\n```\n"), A("forge"), T(" go")]);
  assert.equal(r.mentions.length, 1);
});
test("protectedRanges finds each kind", () => {
  const s = "a `b` c\n> q\n```\nd\n```\n\"e\"";
  assert.ok(protectedRanges(s).length >= 4);
});

test("legacy @console text is recognised only when no typed token is present", () => {
  assert.equal(isLegacyConsoleText([T("@Shell 2 run the tests")]), true);
  assert.equal(isLegacyConsoleText([T("fix it")]), false);
  assert.equal(isLegacyConsoleText([A("atlas"), T(" @Shell")]), false);
  assert.equal(isLegacyConsoleText([T("  @all stop")]), true);
});

test("menuTrigger opens on a fresh @, with spaces in the query, but not in an email, code or a quote", () => {
  assert.deepEqual(menuTrigger("hi @atl", 7), { start: 3, query: "atl" });
  assert.deepEqual(menuTrigger("@claude son", 11), { start: 0, query: "claude son" });
  assert.equal(menuTrigger("mail me@example.com", 19), null);
  assert.equal(menuTrigger("```\n@atl", 8), null);
  assert.equal(menuTrigger("> @atl", 6), null);
  assert.equal(menuTrigger('say "@atl', 9), null);
  assert.equal(menuTrigger("no at sign", 10), null);
  assert.deepEqual(menuTrigger("(@a", 3), { start: 1, query: "a" });
});
test("indentation inside code survives, and an inline triple-backtick line is not a fence", () => {
  const r = toRequest([{ t: "text", text: "code:\n```\nif x:\n    y\n```\ngo " }, { t: "mention", mention: { kind: "agent", id: "forge", label: "FORGE" } }]);
  assert.ok(r.text.includes("\n    y\n"));
  const q = toRequest([{ t: "text", text: "```npm test``` then " }, { t: "mention", mention: { kind: "agent", id: "forge", label: "FORGE" } }, { t: "text", text: " fix" }]);
  assert.equal(q.mentions.length, 1);
  assert.equal(q.demoted.length, 0);
});
