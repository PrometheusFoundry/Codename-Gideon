// The learning pass runs in Rust (gideon-core, frozen parity fixtures in tests/fixtures/parity/learning). What stays in src/learning.ts is `clean`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clean } from "../src/learning.ts";

test("clean strips zero-width and bidi characters, control characters and secrets", () => {
  assert.equal(clean("ne​ver ‮say⁦ hi"), "never say hi");
  assert.equal(clean("use key nvapi-abcdefgh12345678\tnow"), "use key [redacted] now");
  assert.equal(clean("  a \n b  "), "a b");
});

test("the module never writes files", () => {
  const src = readFileSync(new URL("../src/learning.ts", import.meta.url), "utf8");
  assert.ok(!/from\s+["'](node:)?fs|require\(|@tauri-apps|\bdocument\.|\bwindow\./.test(src));
  assert.deepEqual([...src.matchAll(/^import .* from "([^"]+)"/gm)].map((m) => m[1]), ["./outcomes.ts", "./memory.ts"]);
});
