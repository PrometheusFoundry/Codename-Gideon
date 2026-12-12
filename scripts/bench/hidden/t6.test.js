import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { slugify } from "../src/text.js";
import { chunk } from "../src/arrays.js";
import { isPalindrome } from "../src/words.js";

test("slugify", () => assert.equal(slugify("  Hello, World! 2x "), "hello-world-2x"));
test("slugify collapses dashes", () => assert.equal(slugify("a -- b"), "a-b"));
test("chunk", () => assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]));
test("chunk empty", () => assert.deepEqual(chunk([], 3), []));
test("isPalindrome", () => { assert.equal(isPalindrome("A man, a plan, a canal: Panama"), true); assert.equal(isPalindrome("hello"), false); });
test("README documents all three", () => { const r = fs.readFileSync("README.md", "utf8"); for (const n of ["slugify", "chunk", "isPalindrome"]) assert.ok(r.includes(n), n); });
