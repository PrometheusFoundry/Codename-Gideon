import { test } from "node:test";
import assert from "node:assert/strict";
import { check, displayName, gatherProbes, listModels, priceNote, specOf, type Probes } from "../src/modelavail.ts";
import { MODELS } from "../src/models.ts";

const ALL_OK: Probes = { claude: { ok: true }, nvidia: { keySet: true }, ollama: { tags: ["qwen3.5:0.8b", "llama9:1b"] }, antigravity: { ok: true } };

test("nothing checked means nothing available, never assumed", () => {
  const l = listModels({});
  assert.equal(l.length, MODELS.length);
  assert.ok(l.every((m) => !m.available && m.reason === "not checked" && m.checked === "none"));
});
test("a signed-in Claude makes Claude models available; others stay off", () => {
  const l = listModels({ claude: { ok: true } });
  assert.ok(l.filter((m) => m.provider === "claude").every((m) => m.available));
  assert.ok(l.filter((m) => m.provider !== "claude").every((m) => !m.available));
});
test("a failed Claude check is unavailable with its reason", () => {
  const l = listModels({ claude: { ok: false, error: "not signed in" } });
  assert.ok(l.filter((m) => m.provider === "claude").every((m) => !m.available && m.reason === "not signed in"));
});
test("Ollama: only installed models are available, and an unlisted installed model appears", () => {
  const l = listModels(ALL_OK);
  assert.equal(l.find((m) => m.spec === "local:qwen3.5:0.8b")?.available, true);
  assert.equal(l.find((m) => m.spec === "local:llama9:1b")?.available, true);
  assert.equal(l.find((m) => m.spec === "local:llama9:1b")?.local, true);
  const none = listModels({ ...ALL_OK, ollama: { tags: [] } });
  assert.equal(none.find((m) => m.spec === "local:qwen3.5:0.8b")?.reason, "not installed in Ollama");
  const down = listModels({ ...ALL_OK, ollama: { tags: null, error: "refused" } });
  assert.equal(down.find((m) => m.spec === "local:qwen3.5:0.8b")?.reason, "refused");
});
test("NVIDIA needs a key and a closed breaker", () => {
  assert.equal(listModels({ ...ALL_OK, nvidia: { keySet: false } }).find((m) => m.provider === "nvidia")?.reason, "NVIDIA key not set");
  const l = listModels({ ...ALL_OK, nvidia: { keySet: true, breakerOpen: (s) => s === "nv:qwen/qwen4-35b-a3b" } });
  assert.equal(l.find((m) => m.spec === "nv:qwen/qwen4-35b-a3b")?.available, false);
  assert.equal(l.find((m) => m.spec === "nv:minimaxai/minimax-m3.1-flash")?.available, true);
});
test("check resolves aliases and refuses unknown or unavailable specs", () => {
  const l = listModels(ALL_OK);
  assert.equal(check(l, "claude-opus-5-6").ok, true);
  assert.equal(check(l, "gpt-9").ok, false);
  const off = listModels({ claude: { ok: false } });
  const r = check(off, "claude-opus-5-6");
  assert.equal(r.ok, false);
});
test("display names read like people write them", () => {
  assert.equal(displayName("claude-sonnet-5-6"), "Claude Sonnet 5.6");
  assert.equal(displayName("claude-haiku-5-5"), "Claude Haiku 5.5");
  assert.equal(displayName("claude-fable-5-2"), "Claude Fable 5.2");
  assert.equal(displayName("agy:gemini-3.8-flash-low"), "gemini-3.8-flash-low");
});
test("prices carry their date; unknown ids say unknown", () => {
  assert.match(priceNote("claude-sonnet-5-6"), /\$2\/M in.*dated 2026-11-07/);
  assert.equal(priceNote("mystery"), "price unknown");
  assert.equal(listModels(ALL_OK).find((m) => m.spec === "nv:qwen/qwen4-35b-a3b")?.priceNote, "free");
});
test("specOf round-trips the router forms", () => {
  assert.equal(specOf(MODELS.find((m) => m.provider === "nvidia")!).startsWith("nv:"), true);
  assert.equal(specOf(MODELS.find((m) => m.provider === "ollama")!).startsWith("local:"), true);
  assert.equal(specOf(MODELS.find((m) => m.provider === "antigravity")!).startsWith("agy:"), true);
});
test("gatherProbes records a failing or slow check and never throws", async () => {
  const p = await gatherProbes({
    claudeOk: async () => true,
    nvidiaKeySet: async () => { throw new Error("env unreadable"); },
    ollamaTags: () => new Promise(() => {}), // never answers
    antigravityOk: async () => false,
  }, 30);
  assert.equal(p.claude?.ok, true);
  assert.equal(p.nvidia?.keySet, false);
  assert.equal(p.ollama?.tags, null);
  assert.match(p.ollama?.error ?? "", /no answer/);
  assert.equal(p.antigravity?.ok, false);
});
