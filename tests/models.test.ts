import { test } from "node:test";
import assert from "node:assert/strict";
import { MODELS, modelInfo, isFree } from "../src/models.ts";

test("spec forms resolve", () => {
  assert.equal(modelInfo("nv:nvidia/nemotron-3.5-bolt-e4b")?.tier, "light");
  assert.equal(modelInfo("local:qwen3.5:0.8b")?.provider, "ollama");
  for (const [s, id] of [["haiku", "claude-haiku-5-5"], ["claude-sonnet-5-5", "claude-sonnet-5-5"], ["claude-opus", "claude-opus-5-5"], ["Opus", "claude-opus-5-5"]]) assert.equal(modelInfo(s)?.id, id, s);
  assert.equal(modelInfo("nv:nope/x"), undefined);
  assert.equal(modelInfo("gpt-9"), undefined);
});
test("free flags: Claude paid, nv/local free, unregistered nv/local still free", () => {
  assert.equal(isFree("claude-opus-5-5"), false);
  assert.equal(isFree("sonnet"), false);
  assert.equal(isFree("nv:minimaxai/minimax-m3.1-flash"), true);
  assert.equal(isFree("local:whatever"), true);
  assert.equal(isFree("nv:new/model"), true);
  assert.equal(isFree("mystery"), false);
});
test("registry ids are unique and context is unknown", () => {
  assert.equal(new Set(MODELS.map((m) => m.provider + m.id)).size, MODELS.length);
  assert.ok(MODELS.every((m) => m.context === undefined));
});

test("agy: specs resolve to Antigravity models and are never free", () => {
  assert.equal(modelInfo("agy:gemini-3.8-flash-low")?.provider, "antigravity");
  assert.equal(modelInfo("agy:claude-sonnet-4-6")?.provider, "antigravity"); // not the Claude sonnet row
  assert.equal(modelInfo("agy:nope"), undefined);
  assert.equal(isFree("agy:gemini-3.8-flash-low"), false);
  assert.equal(isFree("agy:unregistered"), false);
  assert.equal(MODELS.filter((m) => m.provider === "antigravity").length, 6);
  assert.ok(MODELS.filter((m) => m.provider === "antigravity").every((m) => !m.free && m.id.startsWith("agy:")));
});

test("Fable 5.2 resolves as a strong, paid, unpriced Claude model", async () => {
  const { PRICES } = await import("../src/models.ts");
  for (const s of ["claude-fable-5-2", "fable", "Fable"]) { const m = modelInfo(s); assert.equal(m?.id, "claude-fable-5-2", s); assert.equal(m?.provider, "claude"); assert.equal(m?.tier, "strong"); assert.equal(m?.free, false); }
  assert.equal(isFree("claude-fable-5-2"), false);
  assert.ok(!Object.keys(PRICES).some((k) => /fable/i.test(k)));
  assert.equal(modelInfo("claude-opus-5-5")?.id, "claude-opus-5-5");
});
