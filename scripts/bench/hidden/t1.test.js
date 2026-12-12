import { test } from "node:test";
import assert from "node:assert/strict";
import { average, median } from "../src/mathx.js";

test("average of nothing is 0", () => assert.equal(average([]), 0));
test("average still works", () => assert.equal(average([2, 4]), 3));
test("median untouched", () => assert.equal(median([3, 1, 2]), 2));
