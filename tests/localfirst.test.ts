import assert from "node:assert/strict";
import { test } from "node:test";
import { askLocalFirst, localFirstOrder, CANNOT } from "../src/localfirst.ts";

const ORDER = ["llama:sherlock_prose", "claude-sonnet-5-5", "claude-opus-5-5"];
const spy = (f: (m: string) => string | Error) => { const calls: string[] = []; return { calls, ask: async (m: string) => { calls.push(m); const r = f(m); if (r instanceof Error) throw r; return r; } }; };

test("order: best local, then Sonnet, then Opus; freeOnly stops at local; never 5.6", () => {
  assert.deepEqual(localFirstOrder("sherlock_prose", false), ORDER);
  assert.deepEqual(localFirstOrder("forge_heavy", true), ["llama:forge_heavy"]);
});

test("the local answer wins and Claude is never called", async () => {
  const t = spy(() => "local says hi");
  const r = await askLocalFirst(ORDER, "q", t.ask);
  assert.equal(r.model, "llama:sherlock_prose");
  assert.deepEqual(t.calls, ["llama:sherlock_prose"]);
});

test("only the local model is told about the CANNOT_ANSWER marker", async () => {
  const seen: Record<string, string> = {};
  await askLocalFirst(ORDER, "q", async (m, p) => { seen[m] = p; return m.startsWith("llama:") ? CANNOT : "ok"; });
  assert.ok(seen["llama:sherlock_prose"].includes(CANNOT));
  assert.equal(seen["claude-sonnet-5-5"], "q");
});

test("a declined, empty or failed local answer goes to Sonnet, and the steps say why", async () => {
  for (const local of [CANNOT, "   ", new Error("ECONNREFUSED")]) {
    const t = spy((m) => (m.startsWith("llama:") ? local : "sonnet ok"));
    const r = await askLocalFirst(ORDER, "q", t.ask);
    assert.equal(r.model, "claude-sonnet-5-5");
    assert.deepEqual(r.steps.map((s) => s.ok), [false, true]);
    assert.ok(r.steps[0].why);
    assert.ok(!t.calls.includes("claude-opus-5-5"));
  }
});

test("Opus answers only when local and Sonnet both fail; all three failing is an error naming each", async () => {
  const r = await askLocalFirst(ORDER, "q", async (m) => { if (m !== "claude-opus-5-5") throw new Error("down"); return "opus ok"; });
  assert.equal(r.model, "claude-opus-5-5");
  await assert.rejects(askLocalFirst(ORDER, "q", async () => { throw new Error("down"); }), /llama:sherlock_prose: down; claude-sonnet-5-5: down; claude-opus-5-5: down/);
});
