import { test } from "node:test";
import assert from "node:assert/strict";
import { withRemoteControl, threadUrl, claudeAppLink } from "../src/claudeapp.ts";
import { deriveBoard } from "../src/agile.ts";

test("claudeAppLink takes only a session uuid", () => {
  assert.equal(claudeAppLink("9e23fff3-766c-41fa-a892-398bf05adc1b"), "claude://resume?session=9e23fff3-766c-41fa-a892-398bf05adc1b");
  for (const bad of [undefined, "", "abc", "9e23fff3-766c-41fa-a892-398bf05adc1b&x=1"]) assert.equal(claudeAppLink(bad), undefined);
});

test("interactive claude joins Remote Control under a shell-safe name", () => {
  assert.equal(withRemoteControl("claude --model haiku", 'Gideon: "a"; rm -rf $x'), 'claude --model haiku --remote-control "Gideon a rm -rf x"');
  assert.equal(withRemoteControl("claude", "  "), 'claude --remote-control "Gideon"');
});

test("headless and other commands are left alone", () => {
  for (const c of ["claude -p", "claude --print --model haiku", "codex", "claude-foo", "powershell"]) assert.equal(withRemoteControl(c, "x"), c);
});

test("threadUrl finds this run's session and ignores the rest", () => {
  const rec = (sessionId: string, bridgeSessionId: unknown, startedAt: number) => JSON.stringify({ sessionId, bridgeSessionId, startedAt });
  const url = threadUrl(["{broken", rec("other", "session_A", 9), rec("me", "session_old", 1), rec("me", "session_new", 5)], "me", 2);
  assert.equal(url, "https://claude.ai/code/session_new");
  assert.equal(threadUrl([rec("me", "session_old", 1)], "me", 2), undefined);
  assert.equal(threadUrl([rec("me", undefined, 5)], "me", 2), undefined);
  assert.equal(threadUrl([rec("me", "x/../evil", 5)], "me", 2), undefined);
});

test("board cards carry the Claude app link", () => {
  const cols = deriveBoard({ now: 1, backlog: [{ id: "k", title: "t", notes: "", project: "p", assignee: "", priority: "", status: "sent", createdAt: 0, sentAt: 0, missionNode: "m" }],
    nodes: [{ id: "m", kind: "mission", title: "t", project: "p", status: "working", agent: "GIDEON", model: "", at: 0, url: "https://claude.ai/code/session_a" }],
    pipelines: [{ id: "q", title: "t", project: "p", stage: "building", at: 0, url: "https://claude.ai/code/session_b" }], outcomes: [] });
  const urls = cols.flatMap((c) => c.cards).map((c) => c.url);
  assert.ok(urls.includes("https://claude.ai/code/session_a"));
  assert.ok(urls.includes("https://claude.ai/code/session_b"));
});
