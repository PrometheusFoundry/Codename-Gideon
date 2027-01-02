import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validate, load } from "../scripts/research-registry.mjs";

test("the registry has all 15 repositories in two groups, unique, and sound", () => {
  const repos = load();
  assert.equal(repos.length, 15);
  assert.equal(repos.filter((r: any) => r.group === "chiefgyk3d").length, 9);
  assert.deepEqual(repos.filter((r: any) => r.group === "ylove").map((r: any) => r.id).sort(), ["agent-im", "agent-roundtable", "agent-union", "expo-advanced-protection", "git-bouncer", "lawglass"]);
  assert.deepEqual(validate(repos), []);
});
test("validation rejects duplicates, non-github or plain-http addresses and short hashes", () => {
  const ok = { id: "a", group: "g", url: "https://github.com/o/a" };
  assert.ok(validate([ok, ok]).some((p: string) => /duplicate/.test(p)));
  assert.ok(validate([{ ...ok, url: "http://github.com/o/a" }]).length);
  assert.ok(validate([{ ...ok, url: "https://evil.example/o/a" }]).length);
  assert.ok(validate([{ ...ok, url: "git@github.com:o/a" }]).length);
  assert.ok(validate([{ ...ok, reviewedCommit: "abc" }]).length);
  assert.ok(validate([]).length);
});
test("upstream clones stay out of the repository and the update script never runs clone code", () => {
  assert.match(readFileSync(new URL("../.gitignore", import.meta.url), "utf8"), /^external\/$/m);
  const src = readFileSync(new URL("../scripts/research-registry.mjs", import.meta.url), "utf8");
  assert.ok(/core\.hooksPath=\/dev\/null/.test(src) && /protocol\.ext\.allow=never/.test(src) && /--ff-only/.test(src));
  assert.ok(!/npm (i|ci|install)|execFileSync\("(node|sh|bash)"/.test(src));
});
