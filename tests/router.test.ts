import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyError, askTier } from "../src/router.ts";

const S = (o: Record<string, string> = {}) => ({ routeLight: "nv:a/b", routeGeneral: "claude-sonnet", routeStrong: "claude-opus", routeFallback: "local:qwen", nvidiaModels: "a/b", ...o }) as never;
const claudeSpy = () => { const calls: string[] = []; return { calls, fn: async (m: string) => { calls.push(m); return "claude-ok"; } }; };

test("classifyError table", () => {
  const t: [string, string][] = [
    ["HTTP 401 Unauthorized", "auth"], ["403 forbidden", "auth"], ["invalid API key", "auth"],
    ["HTTP 404 not found", "bad-model"], ["unknown model x", "bad-model"], ["model not found", "bad-model"],
    ["429 Too Many Requests", "rate-limit"], ["rate limit exceeded", "rate-limit"],
    ["request timed out", "transient"], ["connect ECONNREFUSED 127.0.0.1:11434", "transient"], ["HTTP 503", "transient"], ["network error", "transient"],
    ["something odd", "unknown"],
    ["timed out after 403 ms", "transient"], ["NVIDIA 401: bad credentials", "auth"], ["NVIDIA 404 model not found", "bad-model"],
  ];
  for (const [m, k] of t) assert.equal(classifyError(m), k, m);
});

test("second brain: uses routeBrain, and falls back to the free model", async () => {
  const s = S({ routeBrain: "nv:c/d" });
  assert.deepEqual(await askTier(s, "brain", "hi", claudeSpy().fn, { external: async (_s, m) => m }), { model: "nv:c/d", text: "nv:c/d" });
  const r = await askTier(s, "brain", "hi", claudeSpy().fn, { external: async (_s, m) => { if (m === "nv:c/d") throw new Error("NVIDIA c/d returned an empty answer."); return "fb"; } });
  assert.equal(r.model, "local:qwen");
  await assert.rejects(askTier(S(), "brain", "hi", claudeSpy().fn), /No model set for brain/);
});

test("primary ok: no fallback", async () => {
  const r = await askTier(S(), "light", "hi", claudeSpy().fn, { external: async () => "ok" });
  assert.deepEqual(r, { model: "nv:a/b", text: "ok" });
});

test("transient failure uses the external fallback with a note", async () => {
  const r = await askTier(S(), "light", "hi", claudeSpy().fn, { external: async (_s, m) => { if (m.startsWith("nv:")) throw new Error("ECONNREFUSED"); return "fb"; } });
  assert.equal(r.model, "local:qwen"); assert.equal(r.text, "fb");
  assert.match((r as { note: string }).note, /ECONNREFUSED.*used local:qwen/);
});

test("auth failure: no fallback, error surfaces", async () => {
  const calls: string[] = [];
  await assert.rejects(askTier(S(), "light", "hi", claudeSpy().fn, { external: async (_s, m) => { calls.push(m); throw new Error("HTTP 401 Unauthorized"); } }), /auth.*401 Unauthorized/);
  assert.deepEqual(calls, ["nv:a/b"]);
});

test("Claude fallback is refused and Claude is never called", async () => {
  const c = claudeSpy();
  await assert.rejects(askTier(S({ routeFallback: "claude-opus" }), "light", "hi", c.fn, { external: async () => { throw new Error("timeout"); } }), /refused/);
  assert.equal(c.calls.length, 0);
});

test("fallback also fails: error mentions both", async () => {
  await assert.rejects(askTier(S(), "light", "hi", claudeSpy().fn, { external: async (_s, m) => { throw new Error(m.startsWith("nv:") ? "HTTP 503 primary" : "ECONNREFUSED secondary"); } }), (e: Error) => /503 primary/.test(e.message) && /ECONNREFUSED secondary/.test(e.message));
});
