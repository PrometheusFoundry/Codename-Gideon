import test from "node:test";
import assert from "node:assert/strict";
import { independenceGap, isRisky, family } from "../src/independence.ts";

const sub = (type: string, model: string, status = "done") => ({ type, model, status });
const RISKY = "Change auth handling in src/permissions.ts";

test("families", () => {
  assert.equal(family("claude-sonnet-5-5"), "sonnet");
  assert.equal(family("nv:minimaxai/minimax-m3.1-flash"), "free");
});
test("a plain task is not risky", () => assert.equal(isRisky("Fix a typo in README.md"), false));
test("risky words or a sensitive path make it risky", () => {
  assert.equal(isRisky("migrate the schema"), true);
  assert.equal(isRisky(RISKY), true);
});
test("same family on a risky change is a gap", () => {
  assert.match(independenceGap(RISKY, [sub("coder", "claude-sonnet-5-5"), sub("reviewer", "claude-sonnet-5-6")])!, /same model family.*sonnet/);
});
test("a different family is independent", () => {
  assert.equal(independenceGap(RISKY, [sub("coder", "claude-sonnet-5-5"), sub("reviewer", "claude-opus-5-6")]), undefined);
});
test("one independent reviewer among several is enough", () => {
  assert.equal(independenceGap(RISKY, [sub("coder", "sonnet"), sub("reviewer", "sonnet"), sub("reviewer", "opus")]), undefined);
});
test("no gap without risk, code or a finished reviewer", () => {
  assert.equal(independenceGap("Fix a typo", [sub("coder", "sonnet"), sub("reviewer", "sonnet")]), undefined);
  assert.equal(independenceGap(RISKY, [sub("reviewer", "sonnet")]), undefined);
  assert.equal(independenceGap(RISKY, [sub("coder", "sonnet"), sub("reviewer", "sonnet", "running")]), undefined);
});

test("whole words only: author is not auth", () => {
  assert.equal(isRisky("update the author field in the README"), false);
  assert.equal(isRisky("change the auth flow"), true);
});
