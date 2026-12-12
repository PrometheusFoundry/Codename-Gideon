import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { renderReport, renderCsv } from "../src/report.js";

const rows = [{ name: "bolt", qty: 3, price: 0.5 }, { name: "nut", qty: 10, price: 0.1 }];
test("text output unchanged", () => assert.equal(renderReport(rows), "bolt         3      1.50\nnut         10      1.00\nTOTAL               2.50"));
test("csv output unchanged", () => assert.equal(renderCsv(rows), "name,qty,line\nbolt,3,1.50\nnut,10,1.00\nTOTAL,,2.50"));
test("totals module", async () => {
  const { totals } = await import("../src/report/totals.js");
  const t = totals(rows);
  assert.equal(t.total, 2.5);
  assert.equal(t.lines.length, 2);
  assert.equal(t.lines[0].name, "bolt");
});
test("render module", async () => {
  const { renderText, renderCsv: csv } = await import("../src/report/render.js");
  const { totals } = await import("../src/report/totals.js");
  assert.equal(renderText(totals(rows)), renderReport(rows));
  assert.equal(csv(totals(rows)), renderCsv(rows));
});
test("line total computed in one place", () => {
  const files = ["src/report.js", ...fs.readdirSync("src/report").map((f) => path.join("src/report", f))];
  const n = files.map((f) => (fs.readFileSync(f, "utf8").match(/qty\s*\*\s*\w+\.price|price\s*\*\s*\w+\.qty/g) || []).length).reduce((a, b) => a + b, 0);
  assert.ok(n <= 1, "line total computed " + n + " times");
});
