// Tests for scripts/check.mjs. Run: node --test --experimental-strip-types tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
// @ts-ignore plain .mjs without types
import { checkRepo, checkVault, format } from "../scripts/check.mjs";

type F = { level: string; area: string; message: string; path: string };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "check-"));
const put = (root: string, rel: string, body: string) => {
  const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body);
};
const repo = (files: Record<string, string>) => {
  const d = tmp();
  for (const r of ["AGENTS.md", "HANDOFF.md", "CLAUDE.md", "README.md"]) put(d, r, "x");
  for (const [k, v] of Object.entries(files)) put(d, k, v);
  execFileSync("git", ["init", "-q"], { cwd: d });
  execFileSync("git", ["config", "user.name", "t"], { cwd: d });
  execFileSync("git", ["config", "user.email", "t@t"], { cwd: d });
  return d;
};
const fails = (r: F[]) => r.filter((x) => x.level === "FAIL");
const FAKE = "nvapi-" + "A".repeat(30);

test("broken wikilink found", () => {
  const v = tmp(); put(v, "a.md", "[[Nope]]"); put(v, "b.md", "[[a]]");
  assert.ok(checkVault(v).some((x: F) => x.level === "FAIL" && x.message.includes("Nope")));
});

test("basename, path#heading, alias, code-ignored links are not flagged", () => {
  const v = tmp();
  put(v, "Gideon/Home.md", "[[Deep]] [[Gideon/Notes#Top]] [[Notes|alias]]\n```\n[[Fake]]\n```\n`[[Fake2]]`");
  put(v, "Gideon/Notes.md", "ok"); put(v, "x/y/Deep.md", "ok");
  assert.deepEqual(fails(checkVault(v)), []);
});

test("orphan found, Home and Runs exempt", () => {
  const v = tmp(); put(v, "Home.md", "x"); put(v, "lonely.md", "x"); put(v, "Runs/r.md", "x");
  const w = checkVault(v).filter((x: F) => x.level === "WARN");
  assert.equal(w.length, 1); assert.equal(w[0].path, "lonely.md");
});

test("overview without Home link flagged, with link ok", () => {
  const v = tmp();
  put(v, "Gideon/Home.md", "x");
  put(v, "Gideon/Projects/A/Overview.md", "no link"); put(v, "Gideon/Projects/B/Overview.md", "[[Gideon/Home]]");
  const r = fails(checkVault(v)).filter((x: F) => x.message.includes("overview"));
  assert.deepEqual(r.map((x: F) => x.path), ["Gideon/Projects/A/Overview.md"]);
});

test("invalid JSON flagged", () => {
  const d = repo({ "bad.json": "{oops" });
  assert.ok(checkRepo(d).some((x: F) => x.area === "json" && x.path === "bad.json"));
});

test("fake key flagged without value; allow-secret skipped", () => {
  const d = repo({ "s.txt": `k = ${FAKE}\n`, "ok.txt": `k = ${FAKE} check:allow-secret\n` });
  const r = checkRepo(d);
  assert.deepEqual(fails(r).filter((x: F) => x.area === "secret").map((x: F) => x.path), ["s.txt:1"]);
  assert.ok(!format(r).text.includes(FAKE));
});

test("clean fixture has 0 fails", () => {
  const d = repo({ "a.json": "{}" }); const v = tmp(); put(v, "Home.md", "x");
  assert.equal(fails([...checkRepo(d), ...checkVault(v)]).length, 0);
});

test("excluded folder: notes unchecked, links into it still resolve", () => {
  const v = tmp();
  put(v, "Home.md", "[[Gen]]"); put(v, "External Project Graph/Gen.md", "[[Broken]]"); put(v, "External Project Graph/Orph.md", "x");
  assert.deepEqual(checkVault(v), []);
  assert.ok(fails(checkVault(v, [])).length > 0);
});

test("ambiguous basename: own folder first, else shortest path, never broken", () => {
  const v = tmp();
  put(v, "Gideon/Home.md", "x"); put(v, "External Project/Home.md", "x");
  put(v, "Gideon/Projects/P/Overview.md", "[[Home]]"); // shortest = Gideon/Home.md -> overview ok
  put(v, "External Project/Note.md", "[[Home]]"); put(v, "Gideon/Projects/P/Q.md", "[[Overview]]");
  assert.deepEqual(fails(checkVault(v)), []);
  const w = tmp(); // here the shortest Home is not Gideon's, so the overview must be flagged
  put(w, "Gideon/Home.md", "x"); put(w, "W/Home.md", "x"); put(w, "Gideon/Projects/P/Overview.md", "[[Home]]");
  assert.equal(fails(checkVault(w)).length, 1);
  const o = tmp(); // own folder beats shortest: Long/n.md links Long/Home.md, leaving A/Home.md with no inbound (exempt by name)
  put(o, "A/Home.md", "x"); put(o, "Long Folder/Home.md", "x"); put(o, "Long Folder/n.md", "[[Home]]");
  assert.deepEqual(fails(checkVault(o)), []);
});

test("non-ASCII file names are scanned (git -z)", () => {
  const d = repo({ "é.txt": `k = ${FAKE}\n` });
  assert.deepEqual(fails(checkRepo(d)).filter((x: F) => x.area === "secret").map((x: F) => x.path), ["é.txt:1"]);
});

test("invalid JSON message does not echo file contents", () => {
  const d = repo({ "bad.json": `${FAKE}\n` });
  const r = checkRepo(d);
  assert.equal(fails(r).filter((x: F) => x.area === "json").length, 1);
  assert.ok(!format(r).text.includes("nvapi-"));
});

// manifests against the licence document
import { checkManifests } from "../scripts/check.mjs";
const DOC = "| Repo | Commit | Licence file | Copyright line |\n|---|---|---|---|\n| gstack | c5ac3d0d | `LICENSE` MIT | x |\n| mstack | 843dd94e | `LICENSE` Apache-2.0 | x |\n";
const man = (commit: string, licence = "MIT") => `export default { source: "gstack", url: "u", commit: "${commit}", licence: "${licence}", copyright: "c", capabilities: [] };\n`;
const cm = (ts: string, doc: string | null = DOC) => { const d = tmp(); put(d, "src/capabilities/gstack.ts", ts); if (doc !== null) put(d, "docs/integrations/LICENCE_AND_ATTRIBUTION.md", doc); return checkManifests(d) as F[]; };
test("manifest check: matching commit and licence pass; no capabilities folder is skipped", () => {
  assert.deepEqual(cm(man("c5ac3d0d" + "0".repeat(32))), []);
  assert.deepEqual(checkManifests(tmp()), []);
});
test("manifest check: a wrong commit, a wrong licence, a missing row or a missing document fails", () => {
  assert.equal(fails(cm(man("d5ac3d0d" + "0".repeat(32)))).length, 1);
  assert.equal(fails(cm(man("c5ac3d0d" + "0".repeat(32), "Apache-2.0"))).length, 1);
  assert.equal(fails(cm(man("c5ac3d0d" + "0".repeat(32)), "| other | 12345678 | `LICENSE` MIT |\n")).length, 1);
  assert.equal(fails(cm(man("c5ac3d0d" + "0".repeat(32)), null)).length, 1);
});
test("manifest check passes on this repo", () => assert.deepEqual(checkManifests(path.resolve(import.meta.dirname, "..")), []));
