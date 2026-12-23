import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error plain ESM module without types
import { evaluateRuntime, compareBaseline, DEFAULT_BUDGET } from "../skills/engineering/verification/lib/runtimecheck.mjs";

const ok = { consoleErrors: [], pageErrors: [], failedRequests: [], domNodes: 900, longTasks: 1, loadMs: 200, heapMB: 5, navFound: ["a"], navMissing: [] };

test("a clean run passes", () => assert.equal(evaluateRuntime(ok).status, "PASS"));
test("an uncaught exception fails and is quoted", () => {
  const r = evaluateRuntime({ ...ok, pageErrors: ["TypeError: x"] });
  assert.equal(r.status, "FAIL");
  assert.ok(r.findings.some((f: any) => f.level === "INFO" && f.message.includes("TypeError")));
});
test("a missing nav item fails", () => assert.equal(evaluateRuntime({ ...ok, navMissing: ["usage"] }).status, "FAIL"));
test("each budget limit fails when exceeded", () => {
  for (const [k, v] of [["domNodes", 99999], ["longTasks", 99], ["loadMs", 99999], ["heapMB", 9999]] as const)
    assert.equal(evaluateRuntime({ ...ok, [k]: v }).status, "FAIL", k);
});
test("a custom budget overrides the default", () => {
  assert.equal(evaluateRuntime({ ...ok, pageErrors: ["e"] }, { maxPageErrors: 1 }).status, "PASS");
  assert.equal(DEFAULT_BUDGET.maxPageErrors, 0);
});
test("baseline growth warns but does not fail", () => {
  const w = compareBaseline({ ...ok, domNodes: 2000 }, { domNodes: 900 });
  assert.equal(w.length, 1); assert.equal(w[0].level, "WARN");
  assert.equal(compareBaseline(ok, { domNodes: 900 }).length, 0);
  assert.equal(compareBaseline(ok, null).length, 0);
});
