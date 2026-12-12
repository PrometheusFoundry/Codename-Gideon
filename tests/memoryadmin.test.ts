// The user-only memory actions. The logic runs in Rust now (the `memory` command); these checks keep the agent-facing code away from it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { proposalView } from "../src/memorytab.ts";

const read = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

test("source: mission.ts hooks intake and the pass; no agent-facing code can approve", () => {
  const mission = read("mission.ts");
  assert.match(mission, /recordCorrection\(/);
  assert.match(mission, /missionFinished\(/);
  assert.match(mission, /EVOLVE runs the learning pass/);
  const guarded = /userApproveProposal|userRejectProposal|memoryUserAction|migratePatterns/;
  const users = readdirSync(new URL("../src/", import.meta.url)).filter((f) => f.endsWith(".ts") && guarded.test(read(f))).sort();
  assert.deepEqual(users, ["command.ts", "memoryadmin.ts"]);
  assert.ok(!/userApproveProposal|memoryUserAction/.test(mission));
  assert.ok(!/approveProposal|rejectProposal|userAction|migrate/.test(read("memoryio.ts")), "memoryio.ts is the agent-facing wrapper: no approve ops");
  for (const f of ["main.ts", "mission.ts"]) assert.ok(!/memoryadmin/.test(read(f)), `${f} must not import memoryadmin`);
});

test("source: only the user's chat send passes fromUser", () => {
  assert.match(read("mission.ts"), /if \(fromUser\)[^\n]*\n[^\n]*recordCorrection\(/);
  assert.match(read("command.ts"), /mc\?\.give\(text, true\)/);
  assert.ok(!/give\([^)]*true\)/.test(read("main.ts")));
});

test("proposalView shows the cleaned claim that will be written", () => {
  const v = proposalView({ id: "p", kind: "raise", rule: "never​ use  nvapi-abcdefgh12345678", evidence: [] });
  assert.equal(v.claim, "never use [redacted]");
});
