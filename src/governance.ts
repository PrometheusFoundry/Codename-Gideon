// Agent governance: deterministic limits and checks on top of agentcontracts.ts. Pure: no I/O, no model call, no clock (callers pass numbers in).
// Ideas from Agent Union (Apache-2.0, studied as a reference; no code or text copied): working limits frozen per run, work orders that state a goal and a
// definition of done, a structured "I cannot safely continue" report, and a resume record so a stopped task restarts where it ended.
// Rules kept: GIDEON is the only orchestrator and the only one who decides. An agent can REPORT a blocker; it can never widen its own tier, skip an approval
// or reset its own budget. Nothing here starts anything, and one task at a time stays the mission rule.
import { CONTRACT } from "./agentcontracts.ts";
import { allows, asTier, type Action, type Tier } from "./scope.ts";

export interface Limits {
  contextWarnPct: number; contextStopPct: number;   // share of the context window used
  maxMinutes: number; maxTurns: number;             // length of one run
  maxConsecutiveFailures: number;                   // the same tool failing in a row is a loop
  maxSelfReviewPasses: number;                      // "review and improve" passes
  maxDelegationDepth: number;                       // GIDEON -> agent -> sub-agent is depth 2
  maxRetries: number;
}
export const DEFAULT_LIMITS: Limits = { contextWarnPct: 70, contextStopPct: 85, maxMinutes: 240, maxTurns: 200, maxConsecutiveFailures: 3, maxSelfReviewPasses: 3, maxDelegationDepth: 2, maxRetries: 2 };
/** Per-agent tightening. An override may only lower a limit, never raise it above the default (the user raises defaults in settings). */
export const AGENT_LIMITS: Record<string, Partial<Limits>> = {
  oracle: { maxTurns: 80 }, sentinel: { maxConsecutiveFailures: 2 }, forge: { maxRetries: 2 }, critic: { maxSelfReviewPasses: 1 },
};
export function limitsFor(agent: string, base: Limits = DEFAULT_LIMITS): Limits {
  const o = AGENT_LIMITS[agent] ?? {}, out: Limits = { ...base };
  for (const k of Object.keys(o) as (keyof Limits)[]) out[k] = Math.min(base[k], o[k] as number);
  return out;
}

// ---- actions: a contract is a ceiling, approval is a separate key
const NEEDS_USER: Action[] = ["push", "destructive", "settings"];
export interface ActionCheck { allow: boolean; reason: string; needsApproval: boolean }
/** May `agent` do `action` now? `granted` is the tier GIDEON gave this task; `approvals` are actions the USER approved (never the agent). Unknown agent or action: refused. */
export function checkAction(agent: string, granted: unknown, action: Action, approvals: readonly Action[] = []): ActionCheck {
  const c = CONTRACT[agent];
  if (!c) return { allow: false, reason: `unknown agent "${String(agent).slice(0, 30)}"`, needsApproval: false };
  const tier: Tier = asTier(granted), ceiling = c.tier;
  const rank = { read: 0, write: 1, full: 2 };
  const eff: Tier = rank[tier] <= rank[ceiling] ? tier : ceiling; // the contract is a ceiling over whatever was granted
  if (!allows(eff, action)) return { allow: false, reason: `${agent} holds tier ${eff} (contract ceiling ${ceiling}); ${action} needs more`, needsApproval: false };
  if (NEEDS_USER.includes(action) && !approvals.includes(action)) return { allow: false, reason: `${action} needs the user's approval; an agent cannot give it`, needsApproval: true };
  return { allow: true, reason: "within contract and tier", needsApproval: false };
}
/** Nobody but the user changes permissions, budgets or approval rules. Always false for an agent id. */
export const mayChangeGovernance = (actor: string): boolean => actor === "user";

// ---- budget
export interface Usage { contextPct?: number; minutes?: number; turns?: number; consecutiveFailures?: number; selfReviewPasses?: number; depth?: number; retries?: number }
export interface BudgetCheck { status: "ok" | "warn" | "stop"; reasons: string[] }
/** Unknown usage counts as unknown, not as zero: a missing number never hides a breach, but it is reported. */
export function checkBudget(u: Usage, lim: Limits = DEFAULT_LIMITS): BudgetCheck {
  const stop: string[] = [], warn: string[] = [];
  const over = (v: number | undefined, max: number, label: string, soft?: number) => {
    if (v === undefined) return;
    if (!Number.isFinite(v) || v < 0) { stop.push(`${label} reading is invalid`); return; }
    if (v >= max) stop.push(`${label} ${v} reached the limit ${max}`); else if (soft !== undefined && v >= soft) warn.push(`${label} ${v} passed the warning ${soft}`);
  };
  over(u.contextPct, lim.contextStopPct, "context %", lim.contextWarnPct);
  over(u.minutes, lim.maxMinutes, "minutes", lim.maxMinutes * 0.8);
  over(u.turns, lim.maxTurns, "turns", lim.maxTurns * 0.8);
  over(u.consecutiveFailures, lim.maxConsecutiveFailures, "consecutive failures");
  over(u.selfReviewPasses, lim.maxSelfReviewPasses + 1, "self-review passes");
  over(u.depth, lim.maxDelegationDepth + 1, "delegation depth");
  over(u.retries, lim.maxRetries + 1, "retries");
  return { status: stop.length ? "stop" : warn.length ? "warn" : "ok", reasons: [...stop, ...warn] };
}

// ---- work orders
export interface WorkOrderCheck { ok: boolean; missing: string[] }
const SECTIONS: [string, RegExp][] = [["Goal", /^\s*(#{1,6}\s*|[-*]\s+|\*\*)?(goal|objective)\b/im], ["Done when", /^\s*(#{1,6}\s*|[-*]\s+|\*\*)?(done when|definition of done|acceptance criteria)\b/im]];
/** A brief for a work agent must state a goal and a way to tell it is done. Read-only helpers (oracle, dispatch) are exempt. */
export function checkWorkOrder(agent: string, brief: string): WorkOrderCheck {
  const c = CONTRACT[agent];
  if (!c || /^(oracle|dispatch|atlas|critic)$/.test(agent)) return { ok: true, missing: [] }; // read-only helpers take questions, not work orders
  const missing = SECTIONS.filter(([, rx]) => !rx.test(String(brief ?? ""))).map(([n]) => n);
  return { ok: !missing.length, missing };
}

// ---- structured blocker: "I cannot safely or correctly continue", with a reason and evidence
export const BLOCKER_CODES = ["CONTRADICTION", "NO_CRITERIA", "UNSAFE", "MISSING_CONTEXT", "LOOP", "OVER_BUDGET", "NEEDS_APPROVAL", "STALE_STATE", "OTHER"] as const;
export type BlockerCode = (typeof BLOCKER_CODES)[number];
export interface Blocker { code: BlockerCode; reason: string; evidence: string[]; weak: boolean }
const oneLine = (s: string, n: number) => s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
/** Read `@@BLOCKED CODE: reason | evidence: a; b`. Unknown code becomes OTHER; no evidence marks the report weak (GIDEON asks for it, it does not ignore the block). Never throws. */
export function parseBlocker(line: string): Blocker | undefined {
  const m = /^\s*@@BLOCKED\b[:\s-]*([A-Z_]{3,20})?\s*[:\-]?\s*(.*)$/.exec(String(line ?? "").split("\n")[0]);
  if (!m) return undefined;
  const code = (BLOCKER_CODES as readonly string[]).includes(m[1] ?? "") ? (m[1] as BlockerCode) : "OTHER";
  const rest = (m[1] && code === "OTHER" ? `${m[1]} ${m[2]}` : m[2]) ?? "";
  const [reason, ev] = rest.split(/\|\s*evidence\s*:/i);
  const evidence = (ev ?? "").split(/;/).map((e) => oneLine(e, 160)).filter(Boolean).slice(0, 5);
  return { code, reason: oneLine(reason ?? "", 240), evidence, weak: !evidence.length };
}
export type Next = { route: "ask-user" | "reorganize" | "resume-after-handoff" | "stop-and-report" | "ask-for-evidence"; why: string };
/** What GIDEON should consider next. Advice, not a decision: the orchestrator decides. */
export function nextStep(b: Blocker): Next {
  if (b.weak) return { route: "ask-for-evidence", why: "a blocker without evidence cannot be judged" };
  switch (b.code) {
    case "CONTRADICTION": case "UNSAFE": case "NEEDS_APPROVAL": return { route: "ask-user", why: `${b.code} is the user's call` };
    case "NO_CRITERIA": case "MISSING_CONTEXT": case "STALE_STATE": return { route: "reorganize", why: "rewrite the brief, then send it again" };
    case "OVER_BUDGET": return { route: "resume-after-handoff", why: "write the resume record and continue in a fresh run" };
    case "LOOP": return { route: "stop-and-report", why: "the same failure repeated; a retry will repeat it" };
    default: return { route: "ask-user", why: "unclassified blocker" };
  }
}

// ---- resume record: a stopped task restarts where it ended
export interface ResumeRecord { task: string; agent: string; step: string; done: string[]; next: string[]; files: string[]; reason: string; at: string }
export function resumeRecord(r: ResumeRecord): string {
  const L = (xs: string[], n: number) => xs.slice(0, n).map((x) => `- ${oneLine(x, 200)}`);
  return ["# Resume", `- Task: ${oneLine(r.task, 160)}`, `- Agent: ${oneLine(r.agent, 30)}`, `- Stopped at: ${oneLine(r.step, 160)}`, `- Why: ${oneLine(r.reason, 200)}`, `- When: ${oneLine(r.at, 40)}`,
    "## Done", ...L(r.done, 20), "## Next", ...L(r.next, 20), "## Files touched", ...L(r.files, 40)].join("\n");
}
export function parseResume(md: string): ResumeRecord | undefined {
  const t = String(md ?? "");
  if (!/^# Resume\b/.test(t)) return undefined;
  const field = (k: string) => new RegExp(`^- ${k}: (.*)$`, "m").exec(t)?.[1]?.trim();
  const list = (h: string) => { const i = t.indexOf(`## ${h}`); if (i < 0) return []; const rest = t.slice(i + h.length + 3), j = rest.indexOf("\n## "); return (j < 0 ? rest : rest.slice(0, j)).split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2)); };
  const task = field("Task"), agent = field("Agent"), step = field("Stopped at");
  if (!task || !agent || !step) return undefined;
  return { task, agent, step, reason: field("Why") ?? "", at: field("When") ?? "", done: list("Done"), next: list("Next"), files: list("Files touched") };
}
