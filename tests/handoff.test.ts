import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error plain ESM module without types
import { checkHandoff } from "../skills/engineering/verification/lib/handofflib.mjs";

const good = (over: Record<string, string> = {}) => {
  const f: Record<string, string> = { STATUS: "VERIFIED", OBJECTIVE: "fix x", FILES: "src/a.ts", DECISIONS: "chose y", EVIDENCE: "gea-20261223T185508179-quick", "NOT RUN": "native commands", "OPEN ISSUES": "none", NEXT: "GIDEON decides", ...over };
  return Object.entries(f).map(([k, v]) => `${k}: ${v}`).join("\n");
};
test("a complete handoff passes", () => assert.equal(checkHandoff(good()).ok, true));
test("a missing field fails", () => assert.match(checkHandoff(good().replace(/NEXT:.*/, "")).errors.join(), /missing NEXT/));
test("an unknown status fails", () => assert.equal(checkHandoff(good({ STATUS: "DONE" })).ok, false));
test("VERIFIED without an evidence id fails, PROPOSED does not need one", () => {
  assert.equal(checkHandoff(good({ EVIDENCE: "tests passed" })).ok, false);
  assert.equal(checkHandoff(good({ STATUS: "PROPOSED", EVIDENCE: "none" })).ok, true);
});
test("VERIFIED must say what was not run", () => assert.equal(checkHandoff(good({ "NOT RUN": "none" })).ok, false));
test("fields out of order fail and multi-line values are kept", () => {
  assert.equal(checkHandoff(good().replace("OBJECTIVE: fix x\nFILES: src/a.ts", "FILES: src/a.ts\nOBJECTIVE: fix x")).ok, false);
  assert.match(checkHandoff(good().replace("FILES: src/a.ts", "FILES: src/a.ts\n  src/b.ts")).fields.FILES, /src\/b\.ts/);
});
test("a field name inside another field's value does not break the order check", () => {
  assert.equal(checkHandoff(good({ OBJECTIVE: "see NEXT: step below" })).ok, true);
});
