import { test } from "node:test";
import assert from "node:assert/strict";
import { sum, average, median } from "../src/mathx.js";

test("sum", () => assert.equal(sum([1, 2, 3]), 6));
test("average", () => assert.equal(average([2, 4]), 3));
test("median", () => assert.equal(median([3, 1, 2]), 2));
