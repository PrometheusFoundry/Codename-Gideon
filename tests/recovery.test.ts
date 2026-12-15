// D6 recovery drills: pure logic only. Touches no app data, no processes, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chatOrder, claudeDown, classifyError, askChat, askTier } from "../src/router.ts";
import { clockStep, pastLimit, migrateClock, overLimit, startOrNow, HOUR_MS, STOP_MS } from "../src/sessionclock.ts";
import { interruptedByRestart, endStaleSubs, orphanCheck, missionView, GRACE_MS } from "../src/liveness.ts";
import { gatherEvidence, completionVerdict, verdictLabel } from "../src/evidence.ts";
import { canTransition, fromMissionStatus } from "../src/taskstate.ts";
import { DEFAULT_SETTINGS, type Settings } from "../src/types.ts";

const S = (o: Partial<Settings> = {}): Settings => ({ ...DEFAULT_SETTINGS, chatModel: "auto", routeFallback: "local:qwen", routeGeneral: "nv:some/model", ...o });
const ok = (m: string) => Promise.resolve(`answer from ${m}`);
const sub = (type: string, result: string) => ({ type, status: "done", result });

// ---- 1. provider down ----
test("D6.1 claudeDown spots capped/logged-out/5xx, ignores chatter and busy turns", () => {
  assert.ok(claudeDown(["x", "You've hit your limit, resets 3pm"]));
  assert.ok(claudeDown(["Not logged in · Please run /login"]));
  assert.ok(claudeDown(["API Error: 503 service unavailable"]));
  assert.equal(claudeDown(["I explained that you've hit your limit means rate limiting"]), "");
  assert.equal(claudeDown(["You've hit your limit"], true), "", "mid-turn: wait for the turn end");
  assert.ok(claudeDown(["529 overloaded. Retrying in 8s · attempt 5/10"], true), "long retries count even mid-turn");
});

test("D6.1 chatOrder: Opus, then local, then NVIDIA; free mode drops Opus", () => {
  assert.deepEqual(chatOrder(S()), ["claude-opus-5-5", "local:qwen", "nv:some/model"]);
  assert.deepEqual(chatOrder(S({ freeOnly: true })), ["local:qwen", "nv:some/model"]);
});

test("D6.1 askChat falls through a capped Claude and an unreachable Ollama to NVIDIA, and says so", async () => {
  const claude = () => Promise.resolve("You've hit your limit");
  const external = (_s: Settings, m: string) => m.startsWith("local:") ? Promise.reject(new Error("ECONNREFUSED 11434")) : ok(m);
  const r = await askChat(S(), "hi", claude, { external });
  assert.equal(r.model, "nv:some/model");
  assert.match(r.note, /claude-opus-5-5 failed.*local:qwen failed/);
});

test("D6.1 askChat throws one joined error when every provider is down", async () => {
  await assert.rejects(askChat(S(), "hi", () => Promise.reject(new Error("Not logged in")), { external: () => Promise.reject(new Error("HTTP 503")) }), /claude-opus-5-5 failed.*nv:some\/model failed/);
});

test("D6.1 NVIDIA 5xx and Ollama down are transient; 401/404 are config errors", () => {
  assert.equal(classifyError("NVIDIA 502 bad gateway"), "transient");
  assert.equal(classifyError("connect ECONNREFUSED 127.0.0.1:11434"), "transient");
  assert.equal(classifyError("NVIDIA 429 slow down"), "rate-limit");
  assert.equal(classifyError("NVIDIA 401 unauthorized"), "auth");
  assert.equal(classifyError("NVIDIA model x is not enabled"), "bad-model");
});

test("D6.1 askTier: transient error uses the free fallback once; auth error does not; paid fallback refused", async () => {
  const s = S({ routeLight: "nv:a/b", routeFallback: "local:qwen" });
  const flaky = (_s: Settings, m: string) => m === "nv:a/b" ? Promise.reject(new Error("NVIDIA 503")) : ok(m);
  const r = await askTier(s, "light", "p", () => ok("c"), { external: flaky });
  assert.equal(r.model, "local:qwen");
  await assert.rejects(askTier(s, "light", "p", () => ok("c"), { external: () => Promise.reject(new Error("NVIDIA 401 unauthorized")) }), /no fallback/);
  await assert.rejects(askTier(S({ routeLight: "nv:a/b", routeFallback: "claude-opus-5-5" }), "light", "p", () => ok("c"), { external: () => Promise.reject(new Error("NVIDIA 503")) }), /refused/);
});

// ---- 2. process killed mid-task ----
test("D6.2 restart: a saved running chat mission is interrupted; capped, done and non-chat are not", () => {
  for (const status of ["running", "starting", "needs-you"]) assert.ok(interruptedByRestart({ chat: true, status }));
  assert.ok(!interruptedByRestart({ chat: true, status: "done" }));
  assert.ok(!interruptedByRestart({ chat: true, status: "running", capped: true }));
  assert.ok(!interruptedByRestart({ status: "running" }), "non-chat missions are not auto-reset (gap G2)");
});

test("D6.2 restart: running sub-agents are closed with a reason; finished ones untouched", () => {
  const cards = [{ status: "running" }, { status: "done", result: "ok" }] as { status: string; endedAt?: number; result?: string }[];
  assert.equal(endStaleSubs(cards, 5), 1);
  assert.equal(cards[0].status, "done");
  assert.match(cards[0].result!, /restarted/);
  assert.equal(cards[1].result, "ok");
});

test("D6.2 an orphaned console is stale only after the grace period, and the user is offered Continue", () => {
  const a = orphanCheck({ status: "running", running: false, hooked: false, trustPrompt: false, now: 1000 });
  assert.equal(a.stale, false);
  assert.equal(orphanCheck({ status: "running", running: false, hooked: false, trustPrompt: false, now: 1000 + GRACE_MS, since: a.since }).stale, true);
  assert.equal(missionView({ has: true, status: "ready", running: false }).actions[0], "continue");
});

test("D6.2 a worker saved before the cap gets a fresh clock, not an instant kill", () => {
  const now = 10 * HOUR_MS;
  assert.equal(overLimit(undefined, now), false);
  assert.equal(startOrNow(undefined, now), now);
  assert.equal(startOrNow(NaN, now), now);
});

// ---- 3. 4-hour session limit ----
test("D6.3 clock: assess at 3h, handoff at 3h15, stop at 3h45; messages only when quiet, stop never waits", () => {
  assert.equal(clockStep(3 * HOUR_MS, 0, 0, true).action, "assess");
  assert.equal(clockStep(3 * HOUR_MS, 0, 0, false).action, "none", "busy: wait");
  assert.equal(clockStep(3.25 * HOUR_MS, 0, 1, true).action, "handoff");
  assert.equal(clockStep(3.5 * HOUR_MS, 0, 1, false).action, "handoff-missed");
  assert.equal(clockStep(3.5 * HOUR_MS, 0, 2, false).action, "none", "handoff already sent");
  assert.deepEqual(clockStep(STOP_MS, 0, 0, false), { step: 4, action: "stop" });
  assert.equal(clockStep(STOP_MS + HOUR_MS, 0, 4, true).action, "none", "stop fires once");
  assert.ok(pastLimit(STOP_MS, 0) && !pastLimit(STOP_MS - 1, 0));
});

test("D6.3 legacy stopped session migrates to capped; a healthy migrated one is left alone", () => {
  assert.deepEqual(migrateClock({ startedAt: 7, clock: 3, status: "stopped" }), { sessionAt: 7, clock: 4, capped: true });
  assert.equal(migrateClock({ startedAt: 7, sessionAt: 9, clock: 1, status: "running" }), undefined);
});

test("D6.3 a capped mission offers Continue only", () => {
  const v = missionView({ has: true, capped: true, status: "stopped" });
  assert.match(v.text, /4-hour limit/);
  assert.deepEqual(v.actions, ["continue"]);
});

// ---- 4. verification fails ----
test("D6.4 tester fail or reviewer SPEC fail gives verdict failed, labelled failed", () => {
  const a = [sub("coder", "x"), sub("tester", "fail\ntest broke: login"), sub("reviewer", "SPEC: pass QUALITY: pass")];
  assert.equal(completionVerdict(gatherEvidence({ subs: a })), "failed");
  const b = [sub("coder", "x"), sub("tester", "pass"), sub("reviewer", "SPEC: fail")];
  const v = completionVerdict(gatherEvidence({ subs: b }));
  assert.equal(v, "failed");
  assert.equal(verdictLabel(v), "failed");
});

test("D6.4 G5 fixed: a bare 'fail' line followed by a line starting with a digit is a failure", () => {
  assert.equal(completionVerdict(gatherEvidence({ subs: [sub("coder", "x"), sub("tester", "fail\n1 test broke")] })), "failed");
});

test("D6.4 a fix then a passing rerun clears the failure (latest tester wins)", () => {
  const subs = [sub("coder", "x"), sub("tester", "fail"), sub("coder", "fixed"), sub("tester", "pass"), sub("reviewer", "SPEC: pass")];
  assert.equal(completionVerdict(gatherEvidence({ subs })), "verified");
});

test("D6.4 no tester evidence is unverified; node summary counts are not verdicts", () => {
  assert.equal(completionVerdict(gatherEvidence({ subs: [sub("coder", "x")] })), "unverified");
  assert.equal(completionVerdict(gatherEvidence({ subs: [sub("tester", "pass\npass 160\nfail 0")], codeChanged: false })), "verified");
});

test("D6.4 a failed task is terminal in the state model; a failed-verdict mission still has status done (gap G4)", () => {
  assert.ok(canTransition("verifying", "failed") && canTransition("verifying", "running"));
  assert.ok(!canTransition("failed", "running"));
  assert.equal(fromMissionStatus("done"), "completed");
});

test("wave4: sidebar note shows unread always, read ones for an hour only", async () => {
  const { showNote } = await import("../src/liveness.ts");
  const now = 10 * HOUR_MS;
  assert.equal(showNote({ read: false, at: 0 }, now), true);
  assert.equal(showNote({ read: true, at: now - 1000 }, now), true);
  assert.equal(showNote({ read: true, at: now - HOUR_MS - 1 }, now), false);
});

test("NVIDIA outage and retirement are classified", () => {
  assert.equal(classifyError(`NVIDIA 400: {"detail":"Function id '9fd8': DEGRADED function cannot be invoked"}`), "transient");
  assert.equal(classifyError("NVIDIA 410: The model 'openai/gpt-oss-20b' has reached its end of life"), "bad-model");
});
