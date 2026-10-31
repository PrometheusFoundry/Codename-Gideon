import { test } from "node:test";
import assert from "node:assert/strict";
import { looksLikeCommand, chatReply } from "../src/voicechat.ts";

test("board commands skip the local model", () => {
  for (const s of ["add a sticky note to the board", "open a new terminal", "send run the tests to Claude", "stop all the agents", "can you start a codex console for me", "make a note that the demo is friday"]) assert.ok(looksLikeCommand(s), s);
});
test("plain talk stays local", () => {
  for (const s of ["what is two plus two?", "good morning, how are you?", "what does a pull request do?"]) assert.ok(!looksLikeCommand(s), s);
});
test("only a reply string counts", () => {
  assert.equal(chatReply('{"reply": "Four."}'), "Four.");
  assert.equal(chatReply('<think>x</think>{"reply":"Four.","actions":[{"type":"stop"}]}'), "Four.");
  for (const bad of ["", "not json", '{"type":"note","text":"..."}', '{"reply":""}', '{"reply":4}']) assert.equal(chatReply(bad), "", bad);
});
