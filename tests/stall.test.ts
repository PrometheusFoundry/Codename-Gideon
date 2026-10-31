// Tests for src/stall.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { isAsking, noReportVerdict, MAX_SETTLE_TRIES } from "../src/stall.ts";

test("a Claude Code permission prompt on screen is asking", () => {
  assert.equal(isAsking(" Bash command\n   npm test 2>&1; echo \"EXIT=$?\"\n Do you want to proceed?\n > 1. Yes"), true);
  assert.equal(isAsking("This command requires approval"), true);
  assert.equal(isAsking("All tests passed\n@@DONE"), false);
});

test("a worker that is still working or still printing is not reported as stopped", () => {
  assert.equal(noReportVerdict({ busy: true, ready: false, tries: 0 }), "ignore"); // new turn started: its own Stop will check again
  assert.equal(noReportVerdict({ busy: false, ready: false, tries: 0 }), "retry"); // output still arriving: report not drawn yet
});

test("a worker that really stopped quietly without a report still alerts", () => {
  assert.equal(noReportVerdict({ busy: false, ready: true, tries: 0 }), "alert");
  assert.equal(noReportVerdict({ busy: false, ready: false, tries: MAX_SETTLE_TRIES }), "alert"); // never settles: do not wait forever
});
