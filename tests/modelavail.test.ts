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

import { parseClaudeAuth, parseAgyModels, parseOllamaTags, parseNvidiaCatalog, makeProbeDeps } from "../src/composerprobes.ts";
import { gatherProbes as gather, listModels as list, check as chk } from "../src/modelavail.ts";

test("claude auth: signed in is ok, anything else says why", () => {
  assert.deepEqual(parseClaudeAuth({ code: 0, stdout: '{"loggedIn":true}', stderr: "" }), { ok: true });
  assert.equal(parseClaudeAuth({ code: 0, stdout: '{"loggedIn":false}', stderr: "" }).ok, false);
  assert.equal(parseClaudeAuth({ code: 0, stdout: "garbage", stderr: "" }).ok, false);
  assert.match(parseClaudeAuth({ code: 1, stdout: "", stderr: "boom" }).error!, /boom/);
});

test("agy models parses ids; a failed run is not ok; no ids is ok but unconfirmed", () => {
  const r = parseAgyModels({ code: 0, stdout: "Fetching available models...\ngemini-helium-high\tGemini Helium (High)\ngemini-helium-low\tX\n", stderr: "" });
  assert.deepEqual(r.models, ["gemini-helium-high", "gemini-helium-low"]);
  assert.equal(parseAgyModels({ code: 1, stdout: "", stderr: "not signed in" }).ok, false);
  assert.equal(parseAgyModels({ code: 0, stdout: "Fetching available models...\n", stderr: "" }).models, null);
});

test("ollama tags and nvidia catalog parse; bad JSON gives null, not a guess", () => {
  assert.deepEqual(parseOllamaTags('{"models":[{"name":"qwen3.5:0.8b"}]}'), ["qwen3.5:0.8b"]);
  assert.equal(parseOllamaTags("nope"), null);
  assert.deepEqual(parseNvidiaCatalog('{"data":[{"id":"a/b"}]}'), ["a/b"]);
  assert.equal(parseNvidiaCatalog("{}"), null);
});

test("a working Claude CLI makes Claude models 'unconfirmed', never 'confirmed'; a recent success confirms that one", () => {
  const l = list({ claude: { ok: true, confirmed: ["claude-haiku-5-5"] } });
  const claude = l.filter((m) => m.provider === "claude");
  assert.ok(claude.length > 1);
  assert.equal(claude.find((m) => m.spec === "claude-haiku-5-5")!.status, "confirmed");
  assert.ok(claude.filter((m) => m.spec !== "claude-haiku-5-5").every((m) => m.status === "unconfirmed" && m.available));
});

test("nvidia: key without catalog is unconfirmed; catalog decides; no key is unavailable", () => {
  const nv = (p: object) => list({ nvidia: p as never }).filter((m) => m.provider === "nvidia");
  assert.ok(nv({ keySet: true }).every((m) => m.status === "unconfirmed"));
  assert.ok(nv({ keySet: true, catalog: null }).every((m) => m.status === "unconfirmed"));
  assert.ok(nv({ keySet: true, catalog: [] }).every((m) => m.status === "unavailable"));
  assert.ok(nv({ keySet: false }).every((m) => m.status === "unavailable"));
});

test("antigravity: agy models decides; failed agy is unavailable; unknown listed ids are added", () => {
  const some = list({ antigravity: { ok: true, models: ["gemini-helium-high"] } }).filter((m) => m.provider === "antigravity");
  assert.ok(some.find((m) => m.spec === "agy:gemini-helium-high")!.status === "confirmed");
  assert.ok(some.filter((m) => m.spec !== "agy:gemini-helium-high").every((m) => m.status === "unavailable"));
  assert.ok(list({ antigravity: { ok: false, error: "not signed in" } }).filter((m) => m.provider === "antigravity").every((m) => m.status === "unavailable"));
  assert.equal(list({ antigravity: { ok: true, models: null } }).filter((m) => m.provider === "antigravity").every((m) => m.status === "unconfirmed"), true);
});

test("check() lets an unconfirmed model through with its status; unavailable still refuses", () => {
  const l = list({ claude: { ok: true } });
  const c = chk(l, "claude-sonnet-5-6");
  assert.ok(c.ok && c.item.status === "unconfirmed");
  assert.equal(chk(list({}), "claude-sonnet-5-6").ok, false);
});

test("makeProbeDeps with a fake invoke: failures never throw, they become reasons", async () => {
  const bad = (async () => { throw new Error("no such program"); }) as never;
  const p = await gather(makeProbeDeps(bad));
  assert.equal(p.claude!.ok, false);
  assert.equal(p.antigravity!.ok, false);
  assert.equal(p.ollama!.tags, null);
  assert.equal(p.nvidia!.keySet, false);
});
