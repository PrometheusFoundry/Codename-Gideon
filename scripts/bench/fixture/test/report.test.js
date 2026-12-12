import { test } from "node:test";
import assert from "node:assert/strict";
import { renderReport, renderCsv } from "../src/report.js";

const rows = [{ name: "bolt", qty: 3, price: 0.5 }];
test("text report has a total", () => assert.match(renderReport(rows), /TOTAL\s+1\.50/));
test("csv report has a total", () => assert.match(renderCsv(rows), /TOTAL,,1\.50/));
