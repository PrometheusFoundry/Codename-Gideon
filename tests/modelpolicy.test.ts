import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_POLICY, auditDispatch, decide, describeRouting, dispatchDecision, routingStatsHtml, estimateCost, policyTable, providerError, readPolicy, routingRow, routingStats, safeguardSignal, type Situation } from "../src/modelpolicy.ts";
import { CLAUDE_DEFAULTS, CLAUDE_ESCALATION, claudeFamily, isEscalationModel, pinModel } from "../src/models.ts";
import { buildRow } from "../src/outcomes.ts";

const S = (o: Partial<Situation> = {}): Situation => ({ task: "t1", agent: "forge", assigned: "claude-sonnet-5-5", failures: 0, spentUsd: 0, escalationsUsed: 0, ...o });
const ON = { ...DEFAULT_POLICY, allowOpus56: true, allowSonnet56: true };

test("defaults are 5.5 and 5.6 is off", () => {
  assert.equal(DEFAULT_POLICY.opusDefault, "claude-opus-5-5");
  assert.equal(DEFAULT_POLICY.sonnetDefault, "claude-sonnet-5-5");
  assert.equal(DEFAULT_POLICY.allowOpus56, false);
  assert.equal(DEFAULT_POLICY.allowSonnet56, false);
  assert.equal(readPolicy({}).allowOpus56, false);
  assert.equal(readPolicy(undefined).opusDefault, "claude-opus-5-5");
});
test("aliases pin to 5.5, never to 5.6", () => {
  assert.equal(pinModel("opus"), "claude-opus-5-5");
  assert.equal(pinModel("Sonnet"), "claude-sonnet-5-5");
  assert.equal(pinModel("haiku"), "claude-haiku-5-5");
  assert.equal(pinModel("claude-opus-5-6"), "claude-opus-5-6");
  assert.equal(pinModel("nv:qwen/qwen4-35b-a3b"), "nv:qwen/qwen4-35b-a3b");
  assert.equal(pinModel("opusplan"), "opusplan");
  assert.equal(pinModel("opus[1m]"), "claude-opus-5-5[1m]");
  assert.equal(pinModel("Sonnet[1M]"), "claude-sonnet-5-5[1M]");
  assert.equal(isEscalationModel("claude-opus-5-6[1m]"), true);
  assert.equal(isEscalationModel("claude-opus-5-5[1m]"), false);
  assert.equal(auditDispatch({ model: "claude-sonnet-5-6[1m]" }).warnings.includes("unapproved-5-6"), true);
});
test("readPolicy rejects a wrong family and bad numbers", () => {
  const p = readPolicy({ claudeOpus: "claude-sonnet-5-5", claudeSonnet: "nonsense", escThreshold: "abc", escMaxAttempts: "99", escBudgetUsd: "-4", allowOpus56: true });
  assert.equal(p.opusDefault, "claude-opus-5-5");
  assert.equal(p.sonnetDefault, "claude-sonnet-5-5");
  assert.equal(p.threshold, 2);
  assert.equal(p.maxAttempts, 5);
  assert.equal(p.budgetUsd, 0);
  assert.equal(p.allowOpus56, true);
});
test("first attempt stays on the assigned model", () => {
  const d = decide(S());
  assert.equal(d.model, "claude-sonnet-5-5");
  assert.equal(d.escalated, false);
});
test("alias assignment resolves to the 5.5 id", () => assert.equal(decide(S({ assigned: "sonnet" })).model, "claude-sonnet-5-5"));
test("a failure caused by instructions or context retries on the same model", () => {
  for (const cause of ["instructions", "context", "tooling"] as const) {
    const d = decide(S({ failures: 2, cause }), ON);
    assert.equal(d.model, "claude-sonnet-5-5");
    assert.equal(d.step, "retry");
  }
});
test("many failures with a non-capability cause are surfaced, not escalated", () => {
  const d = decide(S({ failures: 4, cause: "context" }), ON);
  assert.equal(d.model, "claude-sonnet-5-5");
  assert.equal(d.denied, "not-a-capability-limit");
  assert.equal(d.surface, true);
});
test("Sonnet 5.5 escalates to Opus 5.5 first, never straight to 5.6", () => {
  const d = decide(S({ failures: 2, cause: "capability" }), ON);
  assert.equal(d.model, "claude-opus-5-5");
  assert.equal(d.step, "step-up");
  assert.equal(d.escalated, true);
});
test("unknown cause needs the threshold before anything moves", () => {
  assert.equal(decide(S({ failures: 1 })).escalated, false);
  assert.equal(decide(S({ failures: 2 })).model, "claude-opus-5-5");
});
test("Opus 5.5 to 5.6 needs the switch, the threshold, attempts and budget", () => {
  const base = S({ assigned: "claude-opus-5-5", failures: 2, cause: "capability", escalationsUsed: 1 });
  assert.equal(decide(base, DEFAULT_POLICY).model, "claude-opus-5-5");
  assert.equal(decide(base, DEFAULT_POLICY).denied, "escalation-disabled");
  assert.equal(decide({ ...base, failures: 1, cause: "capability" }, ON).model, "claude-opus-5-5");
  assert.equal(decide(base, ON).model, "claude-opus-5-6");
  assert.equal(decide(base, ON).step, "escalate-5.6");
  assert.equal(decide({ ...base, escalationsUsed: 2 }, ON).denied, "max-attempts");
  assert.equal(decide({ ...base, spentUsd: 5 }, ON).denied, "budget");
  assert.equal(decide({ ...base, spentUsd: 5 }, ON).model, "claude-opus-5-5");
});
test("Sonnet 5.6 only for visual or spatial work and only when switched on", () => {
  const vis = S({ need: ["visual"], failures: 0 });
  assert.equal(decide(vis, ON).model, "claude-sonnet-5-6");
  assert.equal(decide(vis, { ...ON, allowSonnet56: false }).model, "claude-sonnet-5-5");
  assert.equal(decide(vis, DEFAULT_POLICY).escalated, false);
});
test("a difficult architecture task on Sonnet goes to Opus 5.5, not 5.6", () => {
  const d = decide(S({ need: ["architecture"] }), ON);
  assert.equal(d.model, "claude-opus-5-5");
});
test("an escalation model is never promoted or used as a fallback", () => {
  const d = decide(S({ assigned: "claude-opus-5-6", failures: 9 }), ON);
  assert.equal(d.model, "claude-opus-5-6");
  assert.equal(d.escalated, false);
});
test("a safeguard hit records and stays put, with no retry on another model", () => {
  const d = decide(S({ safeguard: true, failures: 5, cause: "capability" }), ON);
  assert.equal(d.model, "claude-sonnet-5-5");
  assert.equal(d.escalated, false);
  assert.equal(d.denied, "safeguard");
  assert.equal(d.surface, true);
  assert.equal(decide(S({ assigned: "claude-opus-5-5", safeguard: true, failures: 5 }), ON).model, "claude-opus-5-5");
});
test("non-Claude models are left alone", () => assert.equal(decide(S({ assigned: "nv:qwen/qwen4-35b-a3b", failures: 5 }), ON).model, "nv:qwen/qwen4-35b-a3b"));
test("Haiku steps up to Sonnet 5.5", () => assert.equal(decide(S({ assigned: "haiku", failures: 2, cause: "capability" }), ON).model, "claude-sonnet-5-5"));
test("the next unrelated task starts from its own assignment again", () => {
  decide(S({ task: "a", failures: 3, cause: "capability" }), ON);
  assert.equal(decide(S({ task: "b" }), ON).model, "claude-sonnet-5-5");
});
test("safeguard signals: refusal, redirect and policy text, but not plain talk", () => {
  assert.equal(safeguardSignal({ stopReason: "refusal" }).kind, "refusal");
  assert.equal(safeguardSignal({ text: "This request was redirected to Opus 5.5." }).kind, "redirect");
  assert.equal(safeguardSignal({ text: "Our safeguards restrict this kind of research." }).kind, "policy");
  assert.equal(safeguardSignal({ text: "I added a safeguard against null input and wrote a policy file." }).hit, false);
  assert.equal(safeguardSignal({ text: "Implemented the cryptography helper tests." }).hit, false);
  assert.equal(safeguardSignal(undefined).hit, false);
});
test("provider errors are availability, not safeguards", () => {
  assert.equal(providerError({ status: 404, error: "model: claude-opus-5-6" }), "model-unavailable");
  assert.equal(providerError({ status: 429 }), "rate-limited");
  assert.equal(providerError({ status: 529, error: "overloaded" }), "rate-limited");
  assert.equal(providerError({ status: 503 }), "provider-down");
  assert.equal(providerError({ status: 200 }), undefined);
  assert.equal(safeguardSignal({ status: 404, error: "not found" }).hit, false);
});
test("dispatch audit: aliases pinned, 5.6 needs the switch and a stated reason", () => {
  assert.deepEqual(auditDispatch({ model: "sonnet" }).warnings, ["alias-pinned"]);
  assert.equal(auditDispatch({ model: "sonnet" }).model, "claude-sonnet-5-5");
  assert.deepEqual(auditDispatch({ model: "claude-sonnet-5-5" }).warnings, []);
  const a = auditDispatch({ model: "claude-opus-5-6", description: "redo the merge" });
  assert.deepEqual(a.warnings, ["unapproved-5-6", "5-6-no-reason"]);
  const b = auditDispatch({ model: "claude-opus-5-6", description: "ESCALATE: Opus 5.5 failed twice on the lock bug" }, ON);
  assert.deepEqual(b.warnings, []);
  assert.equal(b.escalation, true);
  assert.match(b.reason ?? "", /Opus 5.5 failed twice/);
  assert.deepEqual(auditDispatch({ model: "claude-sonnet-5-6-20270101", description: "ESCALATE: chart check" }, { ...ON, allowSonnet56: false }).warnings, ["unapproved-5-6"]);
});
test("model ids live in the registry", () => {
  assert.equal(claudeFamily("claude-opus-5-5"), "opus");
  assert.equal(claudeFamily("nv:claude-opus"), undefined);
  assert.equal(isEscalationModel(CLAUDE_ESCALATION.opus), true);
  assert.equal(isEscalationModel(CLAUDE_DEFAULTS.opus), false);
  assert.equal(isEscalationModel("claude-opus-5-6-20270101"), true);
  assert.equal(isEscalationModel("claude-opus-5-60"), false);
  assert.equal(isEscalationModel("CLAUDE-OPUS-5-6"), true);
});
test("cost estimate uses the registry prices", () => {
  assert.equal(estimateCost("claude-sonnet-5-5", 1e6, 1e6), 12);
  assert.equal(estimateCost("claude-opus-5-5", 1e6, 0), 4);
  assert.equal(estimateCost("claude-nope-1", 1, 1), undefined);
});
test("policy table shows 5.6 as off until switched on", () => {
  const off = policyTable(DEFAULT_POLICY), on = policyTable({ ...DEFAULT_POLICY, allowOpus56: true });
  assert.equal(off.find((r) => r.id === "claude-opus-5-6")!.usable, "off");
  assert.equal(on.find((r) => r.id === "claude-opus-5-6")!.usable, "escalation only");
  assert.equal(on.find((r) => r.id === "claude-sonnet-5-6")!.usable, "off");
  assert.equal(off.find((r) => r.id === "claude-opus-5-5")!.usable, "default");
});
test("a routing row carries every promised field and passes the outcomes log", () => {
  const d = decide(S({ failures: 2, cause: "capability" }), ON);
  const row = routingRow(d, { task: "t1", agent: "forge", retries: 2, provider: "200 ok", outcome: "pending", tokens: 1200, cost: 0.05 });
  const built = buildRow(row, new Date("2027-01-02T00:00:00Z"));
  assert.ok(built.ok, built.ok ? "" : built.error);
  const j = JSON.parse((built as { line: string }).line);
  for (const k of ["task", "role", "initial", "model", "reasons", "retries", "note", "verdict", "tokens", "cost", "ts"]) assert.ok(k in j, k);
  assert.equal(j.kind, "routing");
  assert.equal(j.initial, "claude-sonnet-5-5");
  assert.equal(j.model, "claude-opus-5-5");
});
test("routing stats over a set of tasks", () => {
  const rows = [
    { kind: "routing", task: "a", model: "claude-sonnet-5-5", initial: "claude-sonnet-5-5", verdict: "success", cost: 0.1, reasons: ["first attempt"] },
    { kind: "routing", task: "b", model: "claude-sonnet-5-5", initial: "claude-sonnet-5-5", verdict: "pending", cost: 0.1 },
    { kind: "routing", task: "b", model: "claude-opus-5-5", initial: "claude-sonnet-5-5", verdict: "success", cost: 0.4, reasons: ["capability limit"] },
    { kind: "routing", task: "c", model: "claude-opus-5-5", initial: "claude-opus-5-5", verdict: "pending", cost: 0.3 },
    { kind: "routing", task: "c", model: "claude-opus-5-6", initial: "claude-opus-5-5", verdict: "success", cost: 0.9, reasons: ["capability limit"] },
    { kind: "routing", task: "d", model: "claude-sonnet-5-5", initial: "claude-sonnet-5-5", verdict: "failed", warnings: ["safeguard"] },
    { kind: "routing", task: "e", model: "claude-opus-5-5", initial: "claude-opus-5-5", verdict: "failed", warnings: ["model-unavailable"] },
    { kind: "dispatch", task: "z", model: "claude-opus-5-6" },
  ];
  const s = routingStats(rows);
  assert.equal(s.tasks, 5);
  assert.equal(s.on55Pct, 80);
  assert.equal(s.escalatedPct, 40);
  assert.equal(s.escalatedTo56, 1);
  assert.equal(s.escalationSuccessPct, 100);
  assert.equal(s.safeguardEvents, 1);
  assert.equal(s.providerErrors, 1);
  assert.deepEqual(s.topReasons[0], { reason: "capability limit", count: 2 });
  assert.ok(Math.abs(s.cost56 - 1.2) < 1e-9);
  assert.ok(Math.abs(s.cost55 - 0.6) < 1e-9);
  assert.equal(s.byModel["claude-opus-5-6"].tasks, 1);
  assert.equal(routingStats([]).tasks, 0);
});

test("a pending task takes its verdict from the mission row", () => {
  const rows = [
    { kind: "routing", task: "m1", model: "claude-opus-5-5", initial: "claude-opus-5-5", verdict: "pending" },
    { kind: "routing", task: "m1", model: "claude-opus-5-6", initial: "claude-opus-5-5", verdict: "pending" },
    { kind: "mission", task: "m1", model: "claude-opus-5-5", verdict: "verified" },
    { kind: "routing", task: "m2", model: "claude-opus-5-6", initial: "claude-opus-5-5", verdict: "pending" },
    { kind: "mission", task: "m2", model: "claude-opus-5-5", verdict: "failed" },
  ];
  assert.equal(routingStats(rows).escalationSuccessPct, 50);
});
test("dispatch decision: assigned, stepped up, and escalated", () => {
  const same = dispatchDecision("sonnet", auditDispatch({ model: "claude-sonnet-5-5" }), DEFAULT_POLICY);
  assert.equal(same.step, "none");
  assert.equal(same.initial, "claude-sonnet-5-5");
  const up = dispatchDecision("sonnet", auditDispatch({ model: "opus", description: "deep review" }), DEFAULT_POLICY);
  assert.equal(up.step, "step-up");
  assert.equal(up.model, "claude-opus-5-5");
  const esc = dispatchDecision("sonnet", auditDispatch({ model: "claude-opus-5-6", description: "ESCALATE: two failed rounds" }, ON), ON);
  assert.equal(esc.step, "escalate-5.6");
  assert.equal(esc.surface, false);
  const bad = dispatchDecision("sonnet", auditDispatch({ model: "claude-opus-5-6" }, DEFAULT_POLICY), DEFAULT_POLICY);
  assert.equal(bad.denied, "unapproved-5-6");
  assert.equal(bad.surface, true);
});
test("activity line and dashboard html", () => {
  const line = describeRouting({ role: "FORGE", initial: "claude-sonnet-5-5", model: "claude-opus-5-5", reasons: ["capability limit"], retries: 2, verdict: "pending", cost: 0.05, tokens: 900 });
  assert.match(line.text, /FORGE: sonnet-5-5 → opus-5-5 · capability limit · retries 2 · pending · 900 tokens · \$0\.050/);
  assert.equal(line.tone, "info");
  assert.equal(describeRouting({ role: "X", model: "claude-opus-5-6", warnings: ["unapproved-5-6"] }).tone, "error");
  assert.match(routingStatsHtml(routingStats([]), (v) => v), /No model assignments/);
  const html = routingStatsHtml(routingStats([{ kind: "routing", task: "a", model: "claude-sonnet-5-5", initial: "claude-sonnet-5-5", verdict: "success", cost: 0.2 }]), (v) => v.replace(/</g, "&lt;"));
  assert.match(html, /Done on 5\.5/);
  assert.match(html, /100%/);
});
