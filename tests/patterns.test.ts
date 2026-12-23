import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanPatterns, projectFolder, vaultProjectDir, MAX_ENTRY_LINES } from "../src/patterns.ts";

// The one entry in the vault on 2026-11-22: a good lesson with brief fields pasted after it.
const POLLUTED = `## 2026-11-01 Verify and commit clamp and slugify WIP

Fresh reviewer before commit found clamp accepting NaN and non-number input; fixed test-first, re-reviewed, then committed five named files on a new branch.
Agents: Explore/haiku, tester/haiku, reviewer/sonnet, coder/sonnet, coder/haiku.
Gotcha: passing tests hid the gap; stage files by name because the repo root holds a stray untracked env-style file.
Constraints: edit no other file. Do not open Usersuser.paddock.
Ownership: that one file only.
Done when: the entry is at the end of the file.
`;

test("brief fields are removed and the lesson is kept", () => {
  const r = cleanPatterns(POLLUTED);
  assert.equal(r.kept, 1); assert.equal(r.cleaned, 1); assert.equal(r.dropped, 0);
  assert.ok(r.text.includes("Fresh reviewer before commit") && r.text.includes("Gotcha:"));
  for (const s of ["Constraints:", "Ownership:", "Done when:"]) assert.ok(!r.text.includes(s), s);
});

test("an entry that is still too long, or empty after cleaning, is dropped", () => {
  const long = "## 2026-11-02 Long\n" + Array.from({ length: MAX_ENTRY_LINES + 1 }, (_, i) => `line ${i}`).join("\n");
  const empty = "## 2026-11-03 Only brief\nGoal: x\nFiles: y\n";
  const ok = "## 2026-11-04 Fine\nApproach.\nAgents: coder/sonnet.\nGotcha: none.\n";
  const r = cleanPatterns([long, empty, ok].join("\n"));
  assert.deepEqual([r.kept, r.dropped], [1, 2]);
  assert.ok(r.text.startsWith("## 2026-11-04 Fine"));
});

test("one lesson line that starts with a brief word is kept", () => {
  const r = cleanPatterns("## 2026-11-07 Staging\nDo: stage files by name.\nFiles: lockfiles change on install, so check them.\n");
  assert.equal(r.cleaned, 1); // two different keys: treated as a pasted brief
  const one = cleanPatterns("## 2026-11-08 Tests\nDo: run the narrow test first.\nAgents: tester/haiku.\n");
  assert.equal(one.cleaned, 0); assert.ok(one.text.includes("Do: run the narrow test first."));
});

test("redaction never reaches across lines, and a secret in the heading is redacted", () => {
  const r = cleanPatterns("## 2026-11-09 Bearer\nAgents: coder/sonnet.\n## 2026-11-10 key sk-ant-abcdefghijk\nLesson.\n");
  assert.equal(r.kept, 2);
  assert.ok(r.text.includes("Agents: coder/sonnet.") && !r.text.includes("sk-ant-abcdefghijk"));
});

test("secrets are redacted and text before the first heading is ignored", () => {
  const r = cleanPatterns("stray preamble nvapi-abcdefghijkl\n## 2026-11-05 Key\nUsed nvapi-abcdefghijklmnop by mistake.\n");
  assert.equal(r.kept, 1);
  assert.ok(!r.text.includes("nvapi-abcdefghijklmnop") && r.text.includes("[redacted]") && !r.text.includes("preamble"));
});

test("CRLF input and an empty file", () => {
  assert.equal(cleanPatterns("## 2026-11-06 Win\r\nA lesson.\r\n").kept, 1);
  assert.deepEqual(cleanPatterns(""), { text: "", kept: 0, cleaned: 0, dropped: 0 });
});

test("project folders are one safe Windows folder name", () => {
  assert.equal(projectFolder("paddock"), "paddock");
  assert.equal(projectFolder("Crossload Manager"), "Crossload Manager");
  assert.equal(projectFolder("../../etc"), "etc");
  assert.equal(projectFolder("a/b\\c:d"), "a b c d");
  assert.equal(projectFolder(".."), "Unsorted");
  assert.equal(projectFolder("CON"), "Unsorted");
  assert.equal(projectFolder("nul.txt"), "Unsorted");
  assert.equal(projectFolder("COM\u00b9"), "Unsorted");
  assert.equal(projectFolder("CONIN$"), "Unsorted");
  assert.equal(projectFolder("ab\u202ecd"), "ab cd");
  assert.equal(projectFolder("a".repeat(59) + ". b"), "a".repeat(59));
  assert.equal(projectFolder("name. "), "name");
  assert.equal(projectFolder(""), "Unsorted");
  assert.equal(projectFolder(undefined), "Unsorted");
  assert.ok(projectFolder("x".repeat(200)).length <= 60);
  assert.equal(vaultProjectDir("External Project"), "Gideon/Projects/External Project");
});

test("mission mirrors runs and patterns per project, never to the shared vault files", () => {
  const mission = readFileSync(new URL("../src/mission.ts", import.meta.url), "utf8");
  const pipeline = readFileSync(new URL("../src/pipeline.ts", import.meta.url), "utf8");
  for (const src of [mission, pipeline]) assert.ok(!src.includes("/Gideon/Patterns.md") && !src.includes("/Gideon/Runs/"));
  assert.ok(pipeline.includes("vaultProjectDir(host.project())"));
  assert.ok(mission.includes("vaultProjectDir(host.project())") && mission.includes("cleanPatterns(patterns)"));
  assert.ok(mission.includes("Never copy brief fields"));
});
