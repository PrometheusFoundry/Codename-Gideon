import { test } from "node:test";
import assert from "node:assert/strict";
import { engineeringHtml, briefsOff } from "../src/engineering.ts";
import { MANIFESTS, engineeringHint } from "../src/capabilities/select.ts";
import type { Manifest } from "../src/capabilities/registry.ts";

test("briefsOff: every brief is off until switched on, also with missing or damaged data", () => {
  const all = MANIFESTS.flatMap((m) => m.capabilities).map((c) => c.id), task = "implement the new feature across several files";
  assert.deepEqual(briefsOff({}, MANIFESTS), all);
  assert.deepEqual(briefsOff({ enabledCaps: "pstack.tdd" }, MANIFESTS), all);
  assert.deepEqual(briefsOff({ enabledCaps: ["pstack.tdd", 3, null] }, MANIFESTS), all.filter((x) => x !== "pstack.tdd"));
  assert.equal(engineeringHint(task, undefined, briefsOff({}, MANIFESTS)), "");
  assert.match(engineeringHint(task, undefined, briefsOff({ enabledCaps: ["pstack.tdd"] }, MANIFESTS)), /pstack\.tdd/);
});

test("panel lists every upstream and capability with its state and a checkbox for ready ones", () => {
  const h = engineeringHtml(MANIFESTS, { on: true, off: ["gstack.design-review"], gates: "Gates R2: 5 pass" });
  for (const m of MANIFESTS) { assert.ok(h.includes(m.commit.slice(0, 8)) && h.includes(m.licence) && h.includes(`href="${m.url}"`)); for (const c of m.capabilities) assert.ok(h.includes(c.id)); }
  assert.ok(h.includes("<b>on</b>") && h.includes("Gates R2: 5 pass"));
  assert.match(h, /data-cap="gstack\.design-review" \/>/); // switched off: unchecked
  assert.match(h, /data-cap="gstack\.plan-eng-review" checked/);
  assert.ok(!h.includes('data-cap="gstack.code-review"')); // planned: no checkbox
  assert.ok(h.includes("gstack.code-review") && h.includes("without a switch")); assert.ok(!h.includes('data-cap="mstack.plan-check"')); // runs in the app, so a switch would do nothing
  assert.ok(engineeringHtml(MANIFESTS, { on: false, off: [] }).includes("no gate line yet"));
});

test("panel escapes all text and drops non-https links", () => {
  const bad = '<img src=x onerror=1>"';
  const m: Manifest = { source: bad, url: "javascript:alert(1)", commit: "a".repeat(40), licence: bad, copyright: "c", capabilities: [
    { id: bad, source: bad, upstreamPath: "p", localVersion: "1", reuse: "concept", description: bad, requires: [], roles: [bad], tier: "light", permissions: [], gate: null, brief: "b", enabled: true, status: "ready" }] };
  const h = engineeringHtml([m], { on: true, off: [], gates: bad });
  assert.ok(!h.includes("<img") && !h.includes("javascript:"));
});
