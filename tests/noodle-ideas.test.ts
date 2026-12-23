import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// @ts-ignore plain .mjs scripts
import { buildEvent, emit, tail } from "../scripts/eventlog.mjs";
// @ts-ignore plain .mjs scripts
import { lintSkill } from "../scripts/skilllint.mjs";

test("buildEvent rejects bad types and bad JSON", () => {
  assert.throws(() => buildEvent("bad type"), /bad event type/);
  assert.throws(() => buildEvent("ci.failed", "{nope"), /not valid JSON/);
  assert.deepEqual(buildEvent("ci.failed", '{"a":1}', new Date(0)), { ts: "1970-01-01T00:00:00.000Z", type: "ci.failed", payload: { a: 1 } });
});

test("emit appends and tail reads the last lines", () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ev-")), "sub", "events.jsonl");
  emit("a.one", undefined, f);
  emit("a.two", '{"x":2}', f);
  emit("a.three", undefined, f);
  assert.deepEqual(tail(2, f).map((e: any) => e.type), ["a.two", "a.three"]);
  assert.deepEqual(tail(5, path.join(path.dirname(f), "none.jsonl")), []);
});

test("skilllint passes a one-job skill and flags a two-job one", () => {
  const ok = "---\nname: review\ndescription: >\n  Review code changes when a branch is ready.\n---\nbody";
  assert.deepEqual(lintSkill(ok), []);
  const bad = "---\nname: x\ndescription: Review code and deploy it and notify Slack.\n---";
  assert.match(lintSkill(bad)[0], /2 "and"/);
  assert.deepEqual(lintSkill("---\nname: x\n---"), ["missing description"]);
  assert.deepEqual(lintSkill("nothing"), ["no frontmatter"]);
});
