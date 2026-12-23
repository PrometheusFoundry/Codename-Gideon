import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// @ts-ignore plain .mjs script
import { dirSize, fmt } from "../scripts/cleanup-report.mjs";

test("dirSize sums files, fmt scales units, nothing is deleted", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "cr-"));
  fs.mkdirSync(path.join(d, "a"));
  fs.writeFileSync(path.join(d, "a", "x"), "12345");
  fs.writeFileSync(path.join(d, "y"), "123");
  assert.equal(dirSize(d), 8);
  assert.equal(dirSize(path.join(d, "missing")), 0);
  assert.equal(fmt(2 * 1024 ** 3), "2.00 GB");
  assert.ok(fs.existsSync(path.join(d, "a", "x")));
  fs.rmSync(d, { recursive: true });
});
