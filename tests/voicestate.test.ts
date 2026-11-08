import { test } from "node:test";
import assert from "node:assert/strict";
import { nextVoiceState as n, isNoiseTranscript, makeTranscriptGuard, voiceEvent, voiceState, onVoiceState } from "../src/voicestate.ts";

test("happy path and barge-in", () => {
  assert.equal(n("idle", "listen"), "listening");
  assert.equal(n("listening", "transcribe"), "transcribing");
  assert.equal(n("transcribing", "think"), "thinking");
  assert.equal(n("thinking", "speak"), "speaking");
  assert.equal(n("speaking", "done"), "idle");
  assert.equal(n("speaking", "listen"), "listening");
  assert.equal(n("listening", "speak"), "listening");
  assert.equal(n("listening", "done"), "listening");
});
test("off ignores everything but enable; fail gives error", () => {
  assert.equal(n("off", "listen"), "off");
  assert.equal(n("off", "enable"), "idle");
  assert.equal(n("thinking", "fail"), "error");
  assert.equal(n("error", "listen"), "listening");
  assert.equal(n("speaking", "disable"), "off");
});
test("pub/sub notifies and unsubscribes", () => {
  const seen: string[] = [];
  const off = onVoiceState((s) => seen.push(s));
  voiceEvent("listen"); voiceEvent("listen"); voiceEvent("transcribe");
  off(); voiceEvent("done");
  assert.deepEqual(seen, ["listening", "transcribing"]);
  assert.equal(voiceState(), "idle");
});
test("noise transcripts", () => {
  for (const t of ["", "  ", "[BLANK_AUDIO]", "(silence)", "[Music]", "*sighs*", "you", "You.", "Thank you.", "Thanks for watching!", "..."]) assert.ok(isNoiseTranscript(t), t);
  for (const t of ["thank you for the update", "open a terminal", "you are wrong"]) assert.ok(!isNoiseTranscript(t), t);
});
test("duplicate guard: same text within 3 s dropped, later or different kept", () => {
  let t = 0;
  const ok = makeTranscriptGuard(3000, () => t);
  assert.ok(ok("Open a terminal"));
  t = 2000; assert.ok(!ok("open a terminal."));
  t = 2500; assert.ok(ok("stop all agents"));
  t = 3000; assert.ok(ok("open a terminal"));
  t = 7000; assert.ok(ok("open a terminal"));
  assert.ok(!ok("[BLANK_AUDIO]"));
});
