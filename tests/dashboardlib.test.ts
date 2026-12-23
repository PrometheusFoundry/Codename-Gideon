import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error plain ESM module without types
import { renderDashboard } from "../skills/engineering/verification/lib/dashboardlib.mjs";

const rec = { id: "gea-1", task: "t<script>", profile: "quick", verdict: "VERIFIED", finishedAt: "2026-12-23T18:00:00Z", git: { branch: "b", head: "abcdef123456", dirty: false }, counts: { PASS: 1 }, checks: [{ id: "typecheck", status: "PASS", cmd: "tsc" }] };

test("empty data says so and invents nothing", () => {
  const h = renderDashboard({ records: [], chainErrors: [] });
  assert.match(h, /No evidence records yet/); assert.match(h, /No runtime run on record/); assert.match(h, /No gardener report/);
});
test("records render and every value is escaped", () => {
  const h = renderDashboard({ records: [rec], chainErrors: [] });
  assert.match(h, /Evidence chain intact: 1 record/);
  assert.ok(!h.includes("<script>")); assert.match(h, /t&lt;script&gt;/);
});
test("a broken chain is shown as broken", () => {
  const h = renderDashboard({ records: [rec], chainErrors: ["gea-1: hash mismatch"] });
  assert.match(h, /Evidence chain BROKEN/); assert.match(h, /hash mismatch/);
});
test("runtime and garden sections appear with their scope note", () => {
  const h = renderDashboard({ records: [], chainErrors: [], runtime: { status: "PASS", metrics: { navFound: ["a"], navMissing: [], domNodes: 9, pageErrors: [] } }, garden: { counts: { stale: 2 }, proposals: ["as any: 12"], at: "2026-12-23T18:00", head: "abc" } });
  assert.match(h, /Tauri window are not covered/); assert.match(h, /Proposed rule: as any/);
});
test("a record without a checks array does not crash the page", () => {
  assert.match(renderDashboard({ records: [{ ...rec, checks: undefined }], chainErrors: [] }), /Latest verification/);
});
