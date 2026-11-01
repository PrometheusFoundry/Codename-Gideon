// Tests for the chat model order in src/router.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { askChat, chatOrder } from "../src/router.ts";

const S = { chatModel: "auto", routeFallback: "local:qwen3.5:0.8b", routeGeneral: "nv:minimax", routeLight: "nv:light", routeStrong: "", routeBrain: "", freeOnly: false } as any;

test("chatOrder: auto is Opus, local, NVIDIA; free mode skips Opus; a named model stands alone", () => {
  assert.deepEqual(chatOrder(S), ["claude-opus-5-5", "local:qwen3.5:0.8b", "nv:minimax"]);
  assert.deepEqual(chatOrder({ ...S, freeOnly: true }), ["local:qwen3.5:0.8b", "nv:minimax"]);
  assert.deepEqual(chatOrder({ ...S, chatModel: "light" }), ["nv:light"]);
  assert.deepEqual(chatOrder({ ...S, chatModel: "sonnet" }), ["sonnet"]);
});

test("askChat: Opus answers and no third party is called", async () => {
  let ext = 0;
  const r = await askChat(S, "p", async () => "hi", { external: async () => (ext++, "x") });
  assert.equal(r.model, "claude-opus-5-5"); assert.equal(r.note, ""); assert.equal(ext, 0);
});

test("askChat: a capped Claude or an error moves down the order and says so", async () => {
  const seen: string[] = [];
  const r = await askChat(S, "p", async () => "You've hit your limit", { external: async (_s, m) => { seen.push(m); if (m.startsWith("local:")) throw new Error("Ollama down"); return "ok"; } });
  assert.deepEqual(seen, ["local:qwen3.5:0.8b", "nv:minimax"]);
  assert.equal(r.model, "nv:minimax"); assert.match(r.note, /Ollama down/); assert.match(r.note, /Used nv:minimax/);
});

test("askChat: when all fail the error names each", async () => {
  await assert.rejects(askChat(S, "p", async () => { throw new Error("a"); }, { external: async () => { throw new Error("b"); } }), /a.*b/);
});
