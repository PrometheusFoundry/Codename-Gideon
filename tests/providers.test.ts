import { test } from "node:test";
import assert from "node:assert/strict";
import { pick, conformance } from "../src/provider.ts";
import { claudeProvider, freeProvider } from "../src/providers.ts";

const calls: string[] = [];
const fakeCall = async (model: string, prompt: string) => { calls.push(`${model}:${prompt}`); return `answer from ${model}`; };

test("both wrappers pass the shared conformance check and report the model that ran", async () => {
  const c = claudeProvider("claude-opus-5-5", fakeCall), f = freeProvider("nv:nemotron", fakeCall);
  assert.deepEqual(await conformance(c), []);
  assert.deepEqual(await conformance(f), []);
  assert.deepEqual(await f.ask("hi"), { text: "answer from nv:nemotron", model: "nv:nemotron" });
  assert.ok(calls.includes("nv:nemotron:hi"));
});

test("a free wrapper never gets tools even if asked; work that needs tools goes to Claude by capability", () => {
  const f = freeProvider("nv:nemotron", fakeCall), c = claudeProvider("claude-opus-5-5", fakeCall);
  assert.equal(pick([f], ["tools"]).ok, false);
  const r = pick([f, c], ["tools"]);
  assert.equal(r.ok && r.provider.id, "claude:claude-opus-5-5");
  assert.deepEqual(r.skipped.map((s) => s.id), ["free:nv:nemotron"]);
});

test("a failing call surfaces as a conformance problem, not a silent success", async () => {
  const bad = claudeProvider("m", async () => { throw new Error("rate limit"); });
  assert.ok((await conformance(bad)).some((p) => /rate limit/.test(p)));
});
