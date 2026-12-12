import { test } from "node:test";
import assert from "node:assert/strict";
import { engineeringHtml, disabledOf } from "../src/engineering.ts";
import { MANIFESTS } from "../src/capabilities/select.ts";
import type { Manifest } from "../src/capabilities/registry.ts";

test("disabledOf: missing or damaged data means none off", () => {
  assert.deepEqual(disabledOf({}), []);
  assert.deepEqual(disabledOf({ disabledCaps: "x" }), []);
  assert.deepEqual(disabledOf({ disabledCaps: ["a", 3, null, "b"] }), ["a", "b"]);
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
