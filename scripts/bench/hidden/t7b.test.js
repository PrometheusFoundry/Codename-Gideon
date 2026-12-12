import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv } from "../src/csv.js";

test("simple rows", () => assert.deepEqual(parseCsv("a,b\n1,2"), [["a", "b"], ["1", "2"]]));
test("trailing newline ignored", () => assert.deepEqual(parseCsv("a,b\n1,2\n"), [["a", "b"], ["1", "2"]]));
test("empty fields", () => assert.deepEqual(parseCsv("a,,c"), [["a", "", "c"]]));
test("quoted comma", () => assert.deepEqual(parseCsv('a,"b,c"'), [["a", "b,c"]]));
test("escaped quote", () => assert.deepEqual(parseCsv('"say ""hi""",2'), [['say "hi"', "2"]]));
test("quoted newline", () => assert.deepEqual(parseCsv('"x\ny",z'), [["x\ny", "z"]]));
