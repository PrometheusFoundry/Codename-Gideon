import { test } from "node:test";
import assert from "node:assert/strict";
import { formatPrice, pad } from "../src/format.js";

test("whole and cents", () => assert.equal(formatPrice(1234), "$12.34"));
test("small amounts keep leading zero", () => assert.equal(formatPrice(5), "$0.05"));
test("zero", () => assert.equal(formatPrice(0), "$0.00"));
test("negative", () => assert.equal(formatPrice(-250), "-$2.50"));
test("fractional cents round", () => assert.equal(formatPrice(1999.6), "$20.00"));
test("pad untouched", () => assert.equal(pad(7, 3), "  7"));
