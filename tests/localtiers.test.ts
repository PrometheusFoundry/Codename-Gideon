import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_LOCAL_TIERS, localTiers, checkServed, LOCAL_PORTS } from "../src/localtiers.ts";
import { isExternal } from "../src/router.ts";

test("llama: specs count as external text-only models", () => assert.ok(isExternal("llama:forge_heavy")));

test("defaults: 8091 is the small worker and every big tier shares 8092", () => {
  const t = localTiers();
  assert.equal(t.parallel_worker.port, 8091);
  for (const k of ["dispatch_fast", "forge_heavy", "sherlock_prose"]) assert.equal(t[k].port, 8092, k);
  assert.ok(Object.values(t).every((x) => LOCAL_PORTS.includes(x.port)));
});

test("override merges over defaults and keeps the rest", () => {
  const t = localTiers('{"forge_heavy":{"timeoutSecs":5},"mine":{"port":8091,"model":"m"}}');
  assert.equal(t.forge_heavy.timeoutSecs, 5);
  assert.equal(t.forge_heavy.model, DEFAULT_LOCAL_TIERS.forge_heavy.model);
  assert.equal(t.mine.port, 8091);
  assert.equal(DEFAULT_LOCAL_TIERS.forge_heavy.timeoutSecs, 180, "defaults are not mutated");
});

test("override refuses bad JSON, non-objects, other ports and a missing model", () => {
  assert.throws(() => localTiers("{"), /not valid JSON/);
  assert.throws(() => localTiers("[]"), /JSON object/);
  assert.throws(() => localTiers('{"x":{"port":11434,"model":"m"}}'), /not allowed/);
  assert.throws(() => localTiers('{"x":{"port":8092}}'), /no model/);
});

test("a server that reports another model is refused, a matching or silent one passes", () => {
  const t = { port: 8092, model: "m", timeoutSecs: 1, maxTokens: 1, expect: "Qwen3.5-9B" };
  assert.throws(() => checkServed("forge_heavy", t, "gemma-4-12b"), /expects "Qwen3.5-9B".*serves "gemma-4-12b"/);
  checkServed("forge_heavy", t, "/blobs/Qwen3.5-9B-UD.gguf");
  checkServed("forge_heavy", t, undefined);
  checkServed("forge_heavy", { ...t, expect: undefined }, "anything");
});
