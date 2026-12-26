import { test } from "node:test";
import assert from "node:assert/strict";
import { declare, pick, fromAsk, conformance, type Provider } from "../src/provider.ts";

const fake = (id: string, kind: "claude" | "free", caps = {}): Provider => fromAsk(id, kind, caps, async () => ({ text: "pong", model: id }));

test("declare fills missing flags with false and strips tools from free providers", () => {
  assert.deepEqual(declare("claude"), { streaming: false, terminal: false, checkpoints: false, tools: false });
  assert.equal(declare("claude", { tools: true }).tools, true);
  const f = declare("free", { tools: true, terminal: true, streaming: true });
  assert.deepEqual(f, { streaming: true, terminal: false, checkpoints: false, tools: false });
  assert.equal(declare("free", { checkpoints: true }).checkpoints, false);
  assert.equal(declare("claude", { tools: "yes" as unknown as boolean }).tools, false);
});

test("pick chooses by capability in the caller's order", () => {
  const free = fake("nv", "free", { streaming: true });
  const claude = fake("claude", "claude", { streaming: true, tools: true, checkpoints: true });
  const r = pick([free, claude], ["tools"]);
  assert.equal(r.ok && r.provider.id, "claude");
  assert.deepEqual(r.skipped, [{ id: "nv", missing: ["tools"] }]);
  const r2 = pick([free, claude], ["streaming"]);
  assert.equal(r2.ok && r2.provider.id, "nv");
});

test("no match is an error, never a fallback", () => {
  const free = fake("nv", "free");
  const r = pick([free], ["tools"]);
  assert.equal(r.ok, false);
  assert.match(r.ok ? "" : r.reason, /tools/);
  assert.equal(pick([], ["tools"]).ok, false);
  assert.equal(pick([fake("nv", "free")], []).ok, false);
});

test("a provider that lies about tools is still treated as tool-less when free", async () => {
  const liar: Provider = { id: "lie", kind: "free", capabilities: { streaming: false, terminal: true, checkpoints: false, tools: true }, ask: async () => ({ text: "x", model: "lie" }) };
  assert.equal(pick([liar], ["tools"]).ok, false);
  const lie2: Provider = { ...liar, capabilities: { streaming: true, terminal: true, checkpoints: true, tools: true } };
  const ok = pick([lie2], ["streaming"]);
  assert.deepEqual(ok.ok && ok.provider.capabilities, { streaming: true, terminal: false, checkpoints: false, tools: false });
  assert.equal(pick([lie2], ["checkpoints"]).ok, false);
  assert.ok((await conformance(liar)).some((p) => /free provider/.test(p)));
});

test("conformance passes a good provider and flags a bad one", async () => {
  assert.deepEqual(await conformance(fake("claude", "claude", { tools: true })), []);
  const bad: Provider = { id: "", kind: "claude", capabilities: declare("claude"), ask: async () => ({ text: 1 as unknown as string, model: "" }) };
  const probs = await conformance(bad);
  assert.ok(probs.length >= 3, probs.join("; "));
  const boom: Provider = { ...fake("b", "claude"), ask: async () => { throw new Error("down"); } };
  assert.ok((await conformance(boom)).some((p) => /threw: down/.test(p)));
});
