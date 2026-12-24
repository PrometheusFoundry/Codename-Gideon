import { test } from "node:test";
import assert from "node:assert/strict";
import { assuranceRow, assuranceHtml, sortRows, verdictClass } from "../src/assurance.ts";

const rec = (id: string, finishedAt: string, verdict = "VERIFIED", checks = [{ id: "test", status: "PASS" }]) => ({ id, verdict, finishedAt, profile: "quick", task: "t", checks });

test("the newest record is the latest, whatever order the files came in", () => {
  const r = assuranceRow("Gideon", "/g", [rec("b", "2026-12-23T19:00:00Z"), rec("a", "2026-12-23T18:00:00Z", "FAILED")], "intact");
  assert.equal(r.latest?.id, "b"); assert.equal(r.records, 2); assert.deepEqual(r.history.map((h) => h.verdict), ["FAILED", "VERIFIED"]);
});
test("failing and not-run checks are named, passes are counted", () => {
  const r = assuranceRow("G", "/g", [rec("a", "2026-12-23T18:00:00Z", "FAILED", [{ id: "test", status: "FAIL" }, { id: "lint", status: "PASS" }, { id: "runtime", status: "NOT_RUN" }, { id: "audit", status: "BLOCKED" }])], "broken");
  assert.deepEqual(r.latest?.failing, ["test"]); assert.deepEqual(r.latest?.notRun, ["runtime", "audit"]);
  assert.equal(r.latest?.passed, 1); assert.equal(r.latest?.total, 4); assert.equal(r.chain, "broken");
});
test("a project without records has no latest and is listed after those with records", () => {
  const empty = assuranceRow("Empty", "/e", [], "unchecked");
  assert.equal(empty.latest, undefined); assert.equal(empty.records, 0);
  const rows = sortRows([empty, assuranceRow("Old", "/o", [rec("a", "2026-12-01T00:00:00Z")], "intact"), assuranceRow("New", "/n", [rec("b", "2026-12-23T00:00:00Z")], "intact")]);
  assert.deepEqual(rows.map((r) => r.project), ["New", "Old", "Empty"]);
});
test("records without id or verdict are ignored; unknown verdicts are muted", () => {
  assert.equal(assuranceRow("G", "/g", [{ id: "", verdict: "VERIFIED" } as any, { id: "x" } as any], "unchecked").records, 0);
  assert.equal(verdictClass("VERIFIED"), "ok"); assert.equal(verdictClass("FAILED"), "bad"); assert.equal(verdictClass("???"), "dim");
});

const esc = (v: string) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
test("the table escapes names, shows failing and not-run checks, and names projects without records", () => {
  const rows = [assuranceRow("<b>Evil</b>", "/e", [rec("gea-1", "2026-12-23T18:00:00Z", "FAILED", [{ id: "test", status: "FAIL" }, { id: "runtime", status: "NOT_RUN" }])], "broken"), assuranceRow("Empty", "/x", [], "unchecked")];
  const h = assuranceHtml(rows, esc, () => "1h ago");
  assert.ok(!h.includes("<b>Evil</b>")); assert.match(h, /failing: test/); assert.match(h, /not run: runtime/);
  assert.match(h, /chain broken/); assert.match(h, /1h ago/); assert.match(h, /No records yet: Empty/); assert.match(h, /0\/2 passed/);
});

test("a record with no usable finish time is never shown as the latest", () => {
  const r = assuranceRow("G", "/g", [rec("old", "2026-12-23T18:00:00Z"), { ...rec("bad", ""), finishedAt: undefined }], "unchecked");
  assert.equal(r.latest?.id, "old"); assert.equal(r.records, 1);
});
