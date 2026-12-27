import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, beforeEach } from "node:test";
import { classifyError, askTier, askChat, claudeDown, circuits, makeCircuits, providerFor, retryCircuitOpen } from "../src/router.ts";
beforeEach(() => circuits.reset()); // the default circuit is shared module state

const S = (o: Record<string, string> = {}) => ({ routeLight: "nv:a/b", routeGeneral: "claude-sonnet", routeStrong: "claude-opus", routeFallback: "local:qwen", nvidiaModels: "a/b", ...o }) as never;
const claudeSpy = () => { const calls: string[] = []; return { calls, fn: async (m: string) => { calls.push(m); return "claude-ok"; } }; };

test("claudeDown: Claude Code's own failure lines count, talk about limits does not", () => {
  for (const l of ["You've hit your session limit · resets 3pm", "  ⎿  You've reached your weekly limit", "● API Error: 529 Overloaded", "⎿  API Error: 401 Invalid API key · Please run /login", "Credit balance too low · Add funds", "Please run /login", "API Error: Connection error.", "Failed to authenticate: OAuth session expired and could not be refreshed"])
    assert.ok(claudeDown(["● ok", l, "───", "> "]), l);
  for (const l of ["● The rate limit is 35 calls a minute and you've hit your limit", "I saw API Error: 429 in the log", "API Error: 400 duplicate tool_use ID", "● Fixed the 429 handling"])
    assert.equal(claudeDown([l]), "", l);
  assert.equal(claudeDown(["You've hit your limit"], true), "", "mid-turn text is not trusted");
  assert.equal(claudeDown(["✻ 401 fake · Retrying in 2s · attempt 3/10"], true), "", "the first retries are Claude Code's own");
  assert.ok(claudeDown(["✻ 529 Overloaded · Retrying in 20s · attempt 4/10"], true));
  assert.equal(claudeDown(["You've hit your limit", ...Array(20).fill("later output")]), "", "only the tail counts");
});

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

test("agy: specs dispatch as external; a free fallback is never agy and agy is refused as fallback", async () => {
  const { isExternal } = await import("../src/router.ts");
  assert.equal(isExternal("agy:gemini-3.8-flash-low"), true);
  const seen: string[] = [];
  const s = { routeLight: "agy:gemini-3.8-flash-low", routeFallback: "" } as any;
  assert.deepEqual(await askTier(s, "light", "hi", claudeSpy().fn, { external: async (_s, m) => { seen.push(m); return "ok"; } }), { model: "agy:gemini-3.8-flash-low", text: "ok" });
  assert.deepEqual(seen, ["agy:gemini-3.8-flash-low"]);
  const f = { routeLight: "nv:a/b", routeFallback: "agy:gemini-3.8-flash-low" } as any;
  await assert.rejects(askTier(f, "light", "hi", claudeSpy().fn, { external: async () => { throw new Error("NVIDIA a/b timed out"); } }), /fallback agy:gemini-3.8-flash-low refused/);
  assert.equal(classifyError("Antigravity unauthorized: sign in"), "auth");
});

test("antigravity: flag-like model ids are refused before any call", async () => {
  const { antigravity } = await import("../src/router.ts");
  await assert.rejects(() => antigravity("--dangerously-skip-permissions", "hi"), /unknown model/);
});
test("askChat: a model that never answers is cut off at the cap and the next one answers", async () => {
  const r = await askChat(S({ chatModel: "nv:a/b", routeFallback: "" }), "hi", async () => "claude", { capMs: 30, external: (_s, m) => (m === "nv:a/b" ? new Promise<string>(() => {}) : Promise.resolve("x")) }).catch((e) => e as Error);
  assert.match(String((r as Error).message), /nv:a\/b failed: no answer in/);
  // a Claude model is never cut off by the cap
  const c = await askChat(S(), "hi", () => new Promise<string>((ok) => setTimeout(() => ok("slow-claude"), 80)), { capMs: 20, external: async () => "ext" });
  assert.equal(c.text, "slow-claude");
});

test("circuit: opens after K failures, half-open lets one probe, success closes, failure reopens longer", async () => {
  const { makeCircuits } = await import("../src/router.ts");
  let t = 0; const c = makeCircuits(() => t, 2, 1000, 3000);
  c.record("m", false); assert.equal(c.state("m"), "closed");
  c.record("m", false); assert.equal(c.state("m"), "open"); assert.equal(c.allow("m"), false);
  t = 1000; assert.equal(c.state("m"), "half-open"); assert.equal(c.allow("m"), true); assert.equal(c.allow("m"), false, "exactly one probe");
  c.record("m", false); t += 1999; assert.equal(c.allow("m"), false, "second cooldown is 2000");
  t += 1; assert.equal(c.allow("m"), true); c.record("m", true); assert.equal(c.state("m"), "closed"); assert.equal(c.allow("m"), true);
  c.record("m", false); c.record("m", false); c.record("m", false); c.record("m", false); c.record("m", false); t += 3000; assert.equal(c.allow("m"), true, "cooldown capped at 3000");
  t += 2999; assert.equal(c.allow("m"), false, "probe still in flight"); t += 1; assert.equal(c.allow("m"), true, "a probe that never settles expires after cap");
});

test("router skips an open model for the free fallback; config errors do not trip it; Claude is never the fallback", async () => {
  const { makeCircuits } = await import("../src/router.ts");
  const circuits = makeCircuits(() => 0, 1, 1000);
  const calls: string[] = [];
  const external = async (_s: unknown, m: string) => { calls.push(m); if (m.startsWith("nv:")) throw new Error("ECONNREFUSED"); return "fb"; };
  await askTier(S(), "light", "hi", claudeSpy().fn, { external, circuits });
  calls.length = 0;
  const r = await askTier(S(), "light", "hi", claudeSpy().fn, { external, circuits });
  assert.deepEqual(calls, ["local:qwen"]); assert.equal(r.model, "local:qwen");
  const c2 = makeCircuits(() => 0, 1, 1000);
  await assert.rejects(askTier(S(), "light", "hi", claudeSpy().fn, { external: async () => { throw new Error("HTTP 401 Unauthorized"); }, circuits: c2 }));
  assert.equal(c2.state("nv:a/b"), "closed");
  const c3 = makeCircuits(() => 0, 1, 1000); c3.record("nv:a/b", false);
  const cl = claudeSpy();
  await assert.rejects(askTier(S({ routeFallback: "claude-opus" }), "light", "hi", cl.fn, { external: async () => "x", circuits: c3 }), /refused/);
  assert.equal(cl.calls.length, 0);
});

test("providerFor: every spec becomes a conformant Provider; free and agy never get tools; model name is the spec asked for", async () => {
  const { providerFor } = await import("../src/router.ts");
  const { conformance } = await import("../src/provider.ts");
  const { makeCircuits } = await import("../src/router.ts");
  const claude = async (m: string) => `c:${m}`, ext = async (_s: any, m: string) => `e:${m}`;
  for (const spec of ["claude-sonnet-5-5", "nv:a/b", "local:q", "agy:gemini-3.8-flash-low"]) {
    const p = providerFor({} as any, spec, claude, ext, makeCircuits());
    assert.deepEqual(await conformance(p), [], spec);
    assert.deepEqual(await p.ask("hi"), { model: spec, text: `${spec.startsWith("claude") ? "c" : "e"}:${spec}` }, spec);
  }
  assert.equal(providerFor({} as any, "claude-sonnet-5-5", claude).capabilities.tools, true);
  for (const spec of ["nv:a/b", "local:q", "agy:x"]) assert.equal(providerFor({} as any, spec, claude, ext).capabilities.tools, false, spec);
  assert.equal(providerFor({} as any, "nv:a/b", claude, ext).kind, "free");
});

test("providerFor: an external call still goes through its circuit (3 failures open it, no call is made while open)", async () => {
  const { providerFor, makeCircuits } = await import("../src/router.ts");
  const cb = makeCircuits(() => 0); let calls = 0;
  const p = providerFor({} as any, "nv:a/b", async () => "", async () => { calls++; throw new Error("NVIDIA a/b timed out"); }, cb);
  for (let i = 0; i < 3; i++) await assert.rejects(p.ask("x"), /timed out/);
  await assert.rejects(p.ask("x"), /circuit open/);
  assert.equal(calls, 3);
});

test("pipeline stages go through providerFor: no private path around the circuit breaker", () => {
  const src = readFileSync(new URL("../src/pipeline.ts", import.meta.url), "utf8");
  assert.ok(src.includes("providerFor(host.settings(), model, cli).ask(prompt)") && !src.includes("askExternal"));
});

test("pipeline: a review that could not run stops the run before any round is used or sent to the builder", () => {
  const src = readFileSync(new URL("../src/pipeline.ts", import.meta.url), "utf8");
  const stop = src.indexOf("if (unrun.length) return fail("), round = src.indexOf("run.rounds.push(results)");
  assert.ok(stop > 0 && stop < round && src.includes("await retryCircuitOpen(REVIEWS,") && !src.includes("issues: [`Review failed to run"));
});

test("half-open circuit: the reviews refused during the probe run once it has succeeded", async () => {
  let t = 0, calls = 0;
  const cb = makeCircuits(() => t);
  for (let i = 0; i < 3; i++) cb.record("local:q", false);
  t = 60_000;
  const ext = async () => { calls++; await new Promise((r) => setTimeout(r, 5)); return "ok"; };
  const run = async () => { await providerFor(S(), "local:q", claudeSpy().fn, ext, cb).ask("p"); };
  assert.deepEqual(await retryCircuitOpen([1, 2, 3, 4], run), []);
  assert.equal(calls, 4);
});

test("half-open circuit: a failed probe leaves the others uncalled; other errors are not retried", async () => {
  let t = 0, calls = 0;
  const cb = makeCircuits(() => t);
  for (let i = 0; i < 3; i++) cb.record("local:q", false);
  t = 60_000;
  const run = async () => { await providerFor(S(), "local:q", claudeSpy().fn, async () => { calls++; throw new Error("HTTP 503"); }, cb).ask("p"); };
  assert.equal((await retryCircuitOpen([1, 2, 3, 4], run)).length, 4);
  assert.equal(calls, 1);
});

test("retryCircuitOpen: a failure that is not a refusal runs each key only once", async () => {
  let runs = 0;
  assert.equal((await retryCircuitOpen([1, 2, 3, 4], async () => { runs++; throw new Error("HTTP 503"); })).length, 4);
  assert.equal(runs, 4);
});
