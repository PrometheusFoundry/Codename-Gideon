// Drift check: agent contracts, ROSTER (mission.ts), scope.ts tiers, personas and AGENTS.md must agree. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CONTRACTS, CONTRACT } from "../src/agentcontracts.ts";
import { PERSONAS, personaFor } from "../src/personas.ts";
import { ROLE_TIER, tierFromTools } from "../src/scope.ts";

const rank = { read: 0, write: 1, full: 2 };
// ROSTER lives in mission.ts, which imports the app; read its source the way scope.test.ts does.
const rosterTools = (): Record<string, string[]> => {
  const src = readFileSync(new URL("../src/mission.ts", import.meta.url), "utf8");
  const start = src.indexOf("export const ROSTER"), end = src.indexOf("\n};", start);
  const out: Record<string, string[]> = {};
  for (const m of src.slice(start, end).matchAll(/^  "?([A-Za-z-]+)"?: \{\r?\n(?:(?!^  \}).*\r?\n)*?\s+tools: \[([^\]]*)\]/gm)) out[m[1]] = [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  return out;
};
const roster = rosterTools();
const agents = PERSONAS.filter((p) => p.id !== "standby");

test("every persona except STANDBY has exactly one contract, and no contract is unknown", () => {
  assert.equal(agents.length, 17);
  assert.deepEqual(CONTRACTS.map((c) => c.id).sort(), agents.map((p) => p.id).sort());
  assert.equal(new Set(CONTRACTS.map((c) => c.id)).size, CONTRACTS.length);
});

test("every ROSTER role is owned by the contract of the persona it maps to, and the contract lists no other roles", () => {
  assert.ok(Object.keys(roster).length >= 10, `parsed ${Object.keys(roster).join(", ")}`);
  for (const c of CONTRACTS) {
    const owned = Object.keys(roster).filter((k) => personaFor(k).id === c.id).sort();
    assert.deepEqual([...c.roster].sort(), owned, `${c.id}: contract roster ${JSON.stringify(c.roster)} but ROSTER maps ${JSON.stringify(owned)}`);
  }
});

test("a contract's tier is never below what its roster roles' tools and declared tiers need", () => {
  for (const c of CONTRACTS) for (const k of c.roster) {
    assert.ok(rank[c.tier] >= rank[tierFromTools(roster[k])], `${c.id}: ${k} tools need ${tierFromTools(roster[k])}, contract tier is ${c.tier}`);
    assert.ok(rank[c.tier] >= rank[ROLE_TIER[k]], `${c.id}: ${k} is declared ${ROLE_TIER[k]}, contract tier is ${c.tier}`);
  }
});

test("only the researcher-backed ORACLE and RELEASE hold the full tier (network, push), and only by contract", () => {
  assert.deepEqual(CONTRACTS.filter((c) => c.tier === "full").map((c) => c.id).sort(), ["oracle", "release"]);
});

test("each contract is complete and read-only agents promise no edits", () => {
  for (const c of CONTRACTS) {
    for (const k of ["mission", "inputs", "output", "escalate", "handoff"] as const) assert.ok(c[k].trim().length > 3, `${c.id}.${k}`);
    assert.ok(c.does.length > 0 && c.never.length > 0, `${c.id} needs does and never`);
    if (c.tier === "read") assert.ok(!/edit|write|push/.test(c.does.join(" ")), `${c.id} is read tier but its does list names a write`);
  }
  assert.equal(CONTRACT.forge.profile, "standard");
  assert.equal(CONTRACT.release.profile, "release");
});

test("contracts carry no model names (the model policy owns them)", () => {
  assert.ok(!/\b(haiku|sonnet|opus|fable|nemotron|qwen|minimax)\b/i.test(JSON.stringify(CONTRACTS)));
});

test("AGENTS.md has a section for every contract and names the contracts file as the source", () => {
  const md = readFileSync(new URL("../AGENTS.md", import.meta.url), "utf8");
  for (const c of CONTRACTS) assert.ok(new RegExp(`^### ${c.id.toUpperCase()} `, "m").test(md), `AGENTS.md has no section for ${c.id.toUpperCase()}`);
  assert.ok(md.includes("src/agentcontracts.ts"), "AGENTS.md must point to src/agentcontracts.ts");
});
