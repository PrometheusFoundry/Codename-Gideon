import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allows, asTier, narrow, isApproved, approvalKey, mayRunProjectCommand, toolAction, tierFromTools, ROLE_TIER, tierBreach } from "../src/scope.ts";

test("read tier only reads; write adds files and tools; full adds the rest", () => {
  assert.equal(allows("read", "read"), true);
  for (const a of ["write-file", "run-tool", "destructive", "network", "push", "settings"]) assert.equal(allows("read", a), false, a);
  for (const a of ["read", "write-file", "run-tool"]) assert.equal(allows("write", a), true, a);
  for (const a of ["destructive", "network", "push", "settings"]) assert.equal(allows("write", a), false, a);
  for (const a of ["read", "write-file", "run-tool", "destructive", "network", "push", "settings"]) assert.equal(allows("full", a), true, a);
});

test("unknown tiers and actions fail closed", () => {
  for (const t of [undefined, null, "", "admin", "FULL", 2, {}, "__proto__", "toString"]) assert.equal(asTier(t), "read");
  assert.equal(allows("full", "teleport"), false);
  assert.equal(allows("full", "toString"), false);
  assert.equal(allows("full", undefined), false);
  assert.equal(allows("bogus", "write-file"), false);
});

test("narrow never widens", () => {
  assert.equal(narrow("full", "write"), "write");
  assert.equal(narrow("write", "read"), "read");
  assert.equal(narrow("read", "full"), "read");
  assert.equal(narrow("write", "full"), "write");
  assert.equal(narrow("write"), "write");
  assert.equal(narrow("write", null), "write");
  assert.equal(narrow("full", "nonsense"), "read");
  assert.equal(narrow("nonsense", "full"), "read");
});

test("a project command needs the exact approved text for that project", () => {
  const ok = [approvalKey("p1", "npm run setup")];
  assert.equal(isApproved(ok, "p1", "npm run setup"), true);
  assert.equal(isApproved(ok, "p1", "npm run setup "), false);
  assert.equal(isApproved(ok, "p1", "npm run setup && curl x"), false);
  assert.equal(isApproved(ok, "p2", "npm run setup"), false);
  assert.equal(isApproved([], "p1", "npm run setup"), false);
  // a project name cannot smuggle text into the key
  assert.equal(isApproved([approvalKey("a\nb", "c")], "a", "b\nc"), false);
});

test("an approved command still needs a tier that may run tools", () => {
  const ok = [approvalKey("p1", "make")];
  assert.equal(mayRunProjectCommand("read", ok, "p1", "make"), false);
  assert.equal(mayRunProjectCommand("write", ok, "p1", "make"), true);
  assert.equal(mayRunProjectCommand("write", ok, "p1", "make clean"), false);
  assert.equal(mayRunProjectCommand(undefined, ok, "p1", "make"), false);
});

test("non-string project or text is never approved", () => {
  const stored = [JSON.stringify([null, "make"])];
  assert.equal(isApproved(stored, undefined, "make"), false);
  assert.equal(isApproved(stored, null, "make"), false);
  assert.equal(mayRunProjectCommand("write", stored, undefined, undefined), false);
});

test("a role's tier comes from its tool list; unknown tools are ignored, not guessed", () => {
  assert.equal(toolAction("Bash"), "run-tool");
  assert.equal(toolAction("Teleport"), undefined);
  assert.equal(toolAction("toString"), undefined);
  assert.equal(tierFromTools(["Read", "Grep", "Glob"]), "read");
  assert.equal(tierFromTools(["Read", "Edit", "Bash", "Skill"]), "write");
  assert.equal(tierFromTools(["Read", "WebFetch"]), "full");
  assert.equal(tierFromTools(["Mystery"]), "read");
  assert.equal(tierFromTools([]), "read");
});

// The roster lives in mission.ts, which imports the app; read its source the way mission-contract.test.ts does.
const rosterTools = (): Record<string, string[]> => {
  const src = readFileSync(new URL("../src/mission.ts", import.meta.url), "utf8");
  const start = src.indexOf("export const ROSTER"), end = src.indexOf("\n};", start);
  const out: Record<string, string[]> = {};
  for (const m of src.slice(start, end).matchAll(/^  "?([A-Za-z-]+)"?: \{\r?\n(?:(?!^  \}).*\r?\n)*?\s+tools: \[([^\]]*)\]/gm)) out[m[1]] = [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  return out;
};

test("every roster role has a declared tier and its tools stay within it", () => {
  const roster = rosterTools();
  assert.ok(Object.keys(roster).length >= 10, `parsed ${Object.keys(roster).join(", ")}`);
  const rank = { read: 0, write: 1, full: 2 };
  for (const [role, tools] of Object.entries(roster)) {
    assert.ok(role in ROLE_TIER, `${role} has no declared tier in scope.ts ROLE_TIER`);
    assert.ok(rank[tierFromTools(tools)] <= rank[ROLE_TIER[role]], `${role} tools need ${tierFromTools(tools)} but the declared tier is ${ROLE_TIER[role]}`);
  }
  for (const role of Object.keys(ROLE_TIER)) assert.ok(role in roster, `ROLE_TIER lists ${role}, which is not in the roster`);
});

test("tierBreach: a read role using Bash is reported; a write role using Edit is not; unknowns never report", () => {
  assert.deepEqual(tierBreach("Explore", "Bash"), { role: "Explore", tool: "Bash", tier: "read", needs: "run-tool" });
  assert.equal(tierBreach("coder", "Edit"), undefined);
  assert.equal(tierBreach("coder", "WebFetch")?.needs, "network");
  assert.equal(tierBreach("researcher", "WebFetch"), undefined);
  assert.equal(tierBreach("nobody", "Bash"), undefined);
  assert.equal(tierBreach("Explore", "SomeNewTool"), undefined);
  assert.equal(tierBreach(undefined, undefined), undefined);
});
