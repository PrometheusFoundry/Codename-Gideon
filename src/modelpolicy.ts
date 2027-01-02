// Claude model routing policy: which Claude model a task runs on, when it may move up, and what gets recorded.
// Pure: no I/O, no settings access. Erasable TypeScript only. Defaults and ids come from models.ts, never from here.
//
// Policy (Mubeen, 2027-01-01): Opus 5.5 and Sonnet 5.5 are the production models. Opus 5.6 and Sonnet 5.6 are an explicit,
// evidence-based escalation, switched on in Settings, limited by attempts and budget, and never a default or a fallback.
// Anthropic's safeguards are respected: a refusal or redirect is recorded and shown for review. It never triggers a retry on another model.
import { CLAUDE_DEFAULTS, CLAUDE_ESCALATION, CLAUDE_ROLES, MODELS, PRICES, claudeFamily, isEscalationModel, pinModel } from "./models.ts";

export interface RoutingPolicy {
  opusDefault: string; sonnetDefault: string;
  allowOpus56: boolean; allowSonnet56: boolean;
  threshold: number;    // failed attempts (after fixing instructions/context) before capability is treated as the limit
  maxAttempts: number;  // escalations allowed per task, of any step
  budgetUsd: number;    // estimated spend on one task above which no escalation is allowed (0 = no escalation at all)
}
export const DEFAULT_POLICY: RoutingPolicy = { opusDefault: CLAUDE_DEFAULTS.opus, sonnetDefault: CLAUDE_DEFAULTS.sonnet, allowOpus56: false, allowSonnet56: false, threshold: 2, maxAttempts: 2, budgetUsd: 2 };

const truthy = (v: unknown) => v === true || v === "true" || v === "on" || v === 1;
const num = (v: unknown, d: number, lo: number, hi: number) => { const n = typeof v === "string" && v.trim() === "" ? NaN : Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const claudeOf = (v: unknown, fam: "opus" | "sonnet", d: string) => { const s = pinModel(v); return claudeFamily(s) === fam && MODELS.some((m) => m.provider === "claude" && m.id === s) ? s : d; };

/** Settings (strings from the form, or missing) to a policy. Unknown or out-of-range values fall back to the default, never to 5.6. */
export function readPolicy(s: Record<string, unknown> | undefined): RoutingPolicy {
  const o = s ?? {};
  return {
    opusDefault: claudeOf(o.claudeOpus, "opus", DEFAULT_POLICY.opusDefault), sonnetDefault: claudeOf(o.claudeSonnet, "sonnet", DEFAULT_POLICY.sonnetDefault),
    allowOpus56: truthy(o.allowOpus56), allowSonnet56: truthy(o.allowSonnet56),
    threshold: Math.round(num(o.escThreshold, DEFAULT_POLICY.threshold, 1, 10)), maxAttempts: Math.round(num(o.escMaxAttempts, DEFAULT_POLICY.maxAttempts, 0, 5)), budgetUsd: num(o.escBudgetUsd, DEFAULT_POLICY.budgetUsd, 0, 10000),
  };
}

export type Cause = "instructions" | "context" | "tooling" | "capability" | "unknown";
export type Need = "visual" | "spatial" | "architecture" | "reasoning";
export interface Situation {
  task: string; agent: string; assigned: string;
  failures: number;        // attempts that failed verification on the current model
  cause?: Cause;           // diagnosed cause of the failures, when known
  need?: Need[];           // capabilities the task itself calls for
  safeguard?: boolean;     // the provider refused or redirected this request
  spentUsd: number;        // estimated spend on this task so far
  escalationsUsed: number; // escalations already made for this task
}
export type Step = "none" | "retry" | "step-up" | "escalate-5.6";
export interface Decision { initial: string; model: string; step: Step; escalated: boolean; reason: string; denied?: string; surface: boolean }

/** The Claude models a mission may use, resolved through the policy (aliases pinned). */
export const defaultFor = (fam: "opus" | "sonnet" | "haiku", p: RoutingPolicy = DEFAULT_POLICY) => (fam === "opus" ? p.opusDefault : fam === "sonnet" ? p.sonnetDefault : CLAUDE_DEFAULTS.haiku);

/** Decide the model for the next attempt. Walks the documented order: stay, fix and retry, step up to Opus 5.5, and only then 5.6. */
export function decide(sit: Situation, policy: RoutingPolicy = DEFAULT_POLICY): Decision {
  const initial = pinModel(sit.assigned, { opus: policy.opusDefault, sonnet: policy.sonnetDefault });
  const stay = (step: Step, reason: string, denied?: string, surface = false): Decision => ({ initial, model: initial, step, escalated: false, reason, denied, surface });
  if (sit.safeguard) return stay("none", "The provider refused or redirected this request. Recorded for review; no other model was tried.", "safeguard", true);
  const fam = claudeFamily(initial);
  if (!fam) return stay("none", "Not a Claude model: this policy does not change it.");
  if (isEscalationModel(initial)) return stay("none", "Already on an escalation model; it is not promoted further.");
  const need = sit.need ?? [], visual = need.includes("visual") || need.includes("spatial");
  if (sit.failures <= 0 && !need.length) return stay("none", "First attempt on the assigned model.");
  const cause = sit.cause ?? "unknown";
  if (cause !== "capability" && cause !== "unknown") {
    return sit.failures < policy.threshold * 2
      ? stay("retry", `Failure traced to ${cause}; retry on the same model with the ${cause} fixed.`)
      : stay("retry", `Failure traced to ${cause}, not to the model; a bigger model would not fix it.`, "not-a-capability-limit", true);
  }
  const capability = cause === "capability" || sit.failures >= policy.threshold || need.length > 0;
  if (!capability) return stay("retry", `Retry on the same model (${sit.failures} of ${policy.threshold} failures before capability is considered).`);

  const blocked = (): string | undefined => sit.escalationsUsed >= policy.maxAttempts ? "max-attempts" : sit.spentUsd >= policy.budgetUsd ? "budget" : undefined;
  const moved = (model: string, step: Step, reason: string): Decision => ({ initial, model, step, escalated: true, reason, surface: false });
  const b = blocked();

  if (fam === "sonnet" && visual) { // visual or spatial reasoning is where Sonnet 5.6 has a real advantage
    if (!policy.allowSonnet56) { if (sit.failures < policy.threshold) return stay("none", `Sonnet 5.6 would suit ${need.join("/")} reasoning, but Sonnet 5.6 escalation is off in Settings; staying on ${initial}.`, "escalation-disabled", true); }
    else if (b) return stay("none", `Sonnet 5.6 wanted for ${need.join("/")} reasoning, but the ${b === "budget" ? "escalation budget is spent" : "escalation attempts are used"}.`, b, true);
    else return moved(CLAUDE_ESCALATION.sonnet, "escalate-5.6", `Task needs ${need.filter((n) => n === "visual" || n === "spatial").join("/")} reasoning: Sonnet 5.6 has a capability advantage.`);
  }
  if (fam === "haiku") {
    if (b) return stay("none", "A bigger model is wanted, but escalation is blocked.", b, true);
    return moved(policy.sonnetDefault, "step-up", `Haiku failed ${sit.failures} time(s); moving to ${policy.sonnetDefault}.`);
  }
  if (fam === "sonnet") {
    if (b) return stay("none", "Opus 5.5 is wanted, but escalation is blocked.", b, true);
    return moved(policy.opusDefault, "step-up", `Capability limit on Sonnet (${need.length ? need.join("/") : `${sit.failures} failures`}); stepping up to ${policy.opusDefault} first.`);
  }
  // Opus default: 5.6 only after Opus 5.5 itself failed the threshold, and only when switched on.
  if (sit.failures < policy.threshold) return stay("retry", `Opus 5.5 is the top default; ${sit.failures} of ${policy.threshold} failures so far, so 5.6 is not considered yet.`);
  if (!policy.allowOpus56) return stay("none", "Opus 5.6 would be the next step, but Opus 5.6 escalation is off in Settings.", "escalation-disabled", true);
  if (b) return stay("none", "Opus 5.6 is wanted, but escalation is blocked.", b, true);
  return moved(CLAUDE_ESCALATION.opus, "escalate-5.6", `Opus 5.5 failed ${sit.failures} times after the cause was checked; Opus 5.6 is justified for ${need.length ? need.join("/") : "this reasoning problem"}.`);
}

// ----- safeguards -----
export interface ProviderReply { stopReason?: string; text?: string; status?: number; error?: string }
export interface SafeguardSignal { hit: boolean; kind?: "refusal" | "redirect" | "policy"; note?: string }
const REDIRECT = /(?:redirect(?:ed|ing)?|routed|handled|answered)\b[^.\n]{0,80}\b(?:opus|sonnet)[ -]?5[.-]5/i;
const POLICY = /\b(?:safeguards?|usage policy|acceptable use)\b[^.\n]{0,100}\b(?:restrict|block|declin|prevent|cannot|can't|unable)/i;
/** Spot a provider refusal or redirect. A signal is a reason to record and ask a person; it is never a reason to try another model. Plain text that only mentions these words is not flagged. */
export function safeguardSignal(r: ProviderReply | undefined): SafeguardSignal {
  if (!r) return { hit: false };
  if (String(r.stopReason ?? "").toLowerCase() === "refusal") return { hit: true, kind: "refusal", note: "stop reason: refusal" };
  const t = String(r.text ?? "").slice(0, 4000);
  if (REDIRECT.test(t)) return { hit: true, kind: "redirect", note: "the provider redirected the request to a 5.5 model" };
  if (POLICY.test(t)) return { hit: true, kind: "policy", note: "the provider cited its safeguards" };
  return { hit: false };
}
/** Errors that are availability problems, not safeguards: 404/400 model not found, 429, 5xx, overloaded. */
export function providerError(r: ProviderReply | undefined): string | undefined {
  if (!r) return undefined;
  const e = `${r.status ?? ""} ${r.error ?? ""}`.toLowerCase();
  if (/not[_ ]found|unknown model|no access|invalid model/.test(e) || r.status === 404) return "model-unavailable";
  if (r.status === 429 || /rate.?limit|overloaded/.test(e)) return "rate-limited";
  if ((r.status ?? 0) >= 500) return "provider-down";
  return r.error ? "provider-error" : undefined;
}

// ----- dispatch audit: what GIDEON asked a sub-agent to run on -----
export interface DispatchAudit { model: string; escalation: boolean; reason?: string; warnings: string[] }
const ESC_TAG = /\bESCALATE\s*:\s*([^\n]{3,200})/i;
/** The orchestrator passes `model` on each Agent call. A bare alias can resolve to 5.6, and a 5.6 id needs a switched-on family and a stated reason (`ESCALATE: <why>` at the start of the description). Warnings only: Claude Code does not let Gideon veto a call. */
export function auditDispatch(input: { model?: unknown; description?: unknown; prompt?: unknown }, policy: RoutingPolicy = DEFAULT_POLICY): DispatchAudit {
  const raw = typeof input.model === "string" ? input.model.trim() : "";
  const model = pinModel(raw, { opus: policy.opusDefault, sonnet: policy.sonnetDefault });
  const warnings: string[] = [];
  if (raw && model !== raw) warnings.push("alias-pinned");
  if (!isEscalationModel(model)) return { model, escalation: false, warnings };
  const fam = claudeFamily(model)!;
  const reason = ESC_TAG.exec(String(input.description ?? "") + "\n" + String(input.prompt ?? "").slice(0, 600))?.[1]?.trim();
  if (fam === "opus" ? !policy.allowOpus56 : !policy.allowSonnet56) warnings.push("unapproved-5-6");
  if (!reason) warnings.push("5-6-no-reason");
  return { model, escalation: true, reason, warnings };
}

const RANK: Record<string, number> = { haiku: 0, sonnet: 1, opus: 2 };
/** The Decision a dispatch amounts to: what the roster assigned, what GIDEON passed, and why. Used to log the Agent calls the orchestrator makes. */
export function dispatchDecision(assigned: unknown, a: DispatchAudit, policy: RoutingPolicy = DEFAULT_POLICY): Decision {
  const initial = pinModel(assigned || a.model, { opus: policy.opusDefault, sonnet: policy.sonnetDefault });
  const fi = claudeFamily(initial), fm = claudeFamily(a.model);
  const up = !a.escalation && fi && fm && RANK[fm] > RANK[fi];
  const step: Step = a.escalation ? "escalate-5.6" : up ? "step-up" : "none";
  const denied = a.warnings.includes("unapproved-5-6") ? "unapproved-5-6" : undefined;
  const reason = a.reason ?? (step === "none" ? "Dispatched on the assigned model." : `Dispatched on a larger model than the assigned one; no reason was stated.`);
  return { initial, model: a.model, step, escalated: step !== "none", reason, denied, surface: a.warnings.some((w) => w === "unapproved-5-6" || w === "5-6-no-reason") };
}

// ----- cost -----
/** API-equivalent estimate in USD from input and output tokens (cache is not split here). Undefined for an unpriced model. */
export function estimateCost(model: string, inputTokens: number, outputTokens: number): number | undefined {
  const p = Object.entries(PRICES).filter(([k]) => model.toLowerCase().startsWith(k)).sort((a, b) => b[0].length - a[0].length)[0]?.[1];
  return p ? (inputTokens * p.input + outputTokens * p.output) / 1e6 : undefined;
}

// ----- records -----
export interface RoutingMeta { task: string; agent: string; retries: number; provider?: string; outcome?: "success" | "failed" | "pending"; tokens?: number; cost?: number; warnings?: string[] }
/** One outcomes-log row (kind "routing") for a decision. Every field the policy promised: task, agent, initial and selected model, reason, retries, provider response, outcome, tokens, cost. The log adds the timestamp. */
export function routingRow(d: Decision, m: RoutingMeta): Record<string, unknown> {
  return {
    kind: "routing", role: m.agent || "unknown", model: d.model, initial: d.initial, task: m.task, retries: Math.max(0, Math.round(m.retries)),
    reasons: [d.reason], verdict: m.outcome ?? "pending",
    ...(d.denied || m.warnings?.length ? { warnings: [...new Set([...(d.denied ? [d.denied] : []), ...(m.warnings ?? [])])] } : {}), ...(m.provider ? { note: m.provider } : {}),
    ...(m.tokens !== undefined ? { tokens: m.tokens } : {}), ...(m.cost !== undefined ? { cost: m.cost } : {}),
  };
}

export interface RoutingIn { at?: number; retries?: number; kind?: string; task?: string; role?: string; model?: string; initial?: string; verdict?: string; cost?: number; tokens?: number; reasons?: string[]; warnings?: string[]; note?: string; ts?: string }
export interface RoutingStats {
  tasks: number; on55Pct: number; escalatedPct: number; escalatedTo56: number; escalationSuccessPct: number | undefined;
  avgCostPerTask: number | undefined; cost55: number; cost56: number; avgCost55: number | undefined; avgCost56: number | undefined;
  topReasons: { reason: string; count: number }[]; providerErrors: number; safeguardEvents: number; byModel: Record<string, { tasks: number; success: number; rate: number | undefined }>;
}
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
/** Statistics over outcomes rows. A task is its rows in order: the first is the assignment, the last is where it ended. */
export function routingStats(rows: RoutingIn[]): RoutingStats {
  const by = new Map<string, RoutingIn[]>(), ended = new Map<string, "success" | "failed">();
  for (const r of rows) if (r.kind === "mission" && r.task) ended.set(r.task, r.verdict === "verified" ? "success" : "failed"); // how the task ended, from the mission row
  for (const r of rows) if (r.kind === "routing") { const k = r.task || `row-${by.size}`; (by.get(k) ?? by.set(k, []).get(k)!).push(r); }
  const tasks = [...by.values()];
  let on55 = 0, esc = 0, to56 = 0, escOk = 0, escDone = 0, cost = 0, costed = 0, c55 = 0, n55 = 0, c56 = 0, n56 = 0, perr = 0, safe = 0;
  const reasons = new Map<string, number>(), models: RoutingStats["byModel"] = {};
  for (const rs of tasks) {
    const first = rs[0], last = { ...rs[rs.length - 1] };
    if (last.verdict !== "success" && last.verdict !== "failed" && last.task && ended.has(last.task)) last.verdict = ended.get(last.task); // a pending last row takes the mission's verdict
    const used56 = rs.some((r) => isEscalationModel(r.model)), moved = rs.some((r) => r.initial && r.model && r.initial !== r.model) || used56;
    if (!used56) on55++;
    if (moved) esc++;
    if (used56) { to56++; if (last.verdict === "success" || last.verdict === "failed") { escDone++; if (last.verdict === "success") escOk++; } }
    const tc = rs.reduce((a, r) => a + (r.cost ?? 0), 0);
    if (rs.some((r) => r.cost !== undefined)) { cost += tc; costed++; if (used56) { c56 += tc; n56++; } else { c55 += tc; n55++; } }
    for (const r of rs) {
      if (r.model && r.initial && r.initial !== r.model) for (const why of r.reasons ?? []) reasons.set(why, (reasons.get(why) ?? 0) + 1);
      if (r.warnings?.some((w) => w === "safeguard")) safe++;
      if (r.warnings?.some((w) => ["model-unavailable", "rate-limited", "provider-down", "provider-error"].includes(w))) perr++;
    }
    for (const id of new Set(rs.map((r) => r.model || first.model || "unknown"))) { // each model that worked on the task shares its outcome
      const m = (models[id] ??= { tasks: 0, success: 0, rate: undefined });
      m.tasks++; if (last.verdict === "success") m.success++;
    }
  }
  for (const m of Object.values(models)) m.rate = m.tasks ? Math.round((m.success / m.tasks) * 1000) / 10 : undefined;
  return {
    tasks: tasks.length, on55Pct: pct(on55, tasks.length), escalatedPct: pct(esc, tasks.length), escalatedTo56: to56, escalationSuccessPct: escDone ? pct(escOk, escDone) : undefined,
    avgCostPerTask: costed ? cost / costed : undefined, cost55: c55, cost56: c56, avgCost55: n55 ? c55 / n55 : undefined, avgCost56: n56 ? c56 / n56 : undefined,
    topReasons: [...reasons].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count).slice(0, 5), providerErrors: perr, safeguardEvents: safe, byModel: models,
  };
}

/** Dashboard block: the routing statistics as cards and short lists. Pure; the page passes `esc`. */
export function routingStatsHtml(st: RoutingStats, esc: (v: string) => string): string {
  if (!st.tasks) return `<p class="mut">No model assignments in the outcomes log yet. They appear when GIDEON dispatches sub-agents.</p>`;
  const usd = (v: number | undefined) => (v === undefined ? "unknown" : `$${v >= 1 ? v.toFixed(2) : v.toFixed(3)}`);
  const card = (label: string, value: string, note: string) => `<div class="gdScoreCard"><small class="mut">${label}</small><b>${value}</b><small class="mut">${note}</small></div>`;
  const cards = `<div class="gdScoreCards">`
    + card("Done on 5.5", `${st.on55Pct}%`, `${st.tasks} task${st.tasks === 1 ? "" : "s"} logged`)
    + card("Escalated", `${st.escalatedPct}%`, `${st.escalatedTo56} of them to 5.6`)
    + card("Escalation success", st.escalationSuccessPct === undefined ? "–" : `${st.escalationSuccessPct}%`, "5.6 tasks that ended verified")
    + card("Avg cost per task", usd(st.avgCostPerTask), `5.5 ${usd(st.avgCost55)} · 5.6 ${usd(st.avgCost56)}`) + `</div>`;
  const why = st.topReasons.length ? st.topReasons.map((r) => `<li>${esc(r.reason)} <small class="mut">×${r.count}</small></li>`).join("") : `<li class="mut">none yet</li>`;
  const models = Object.entries(st.byModel).map(([id, m]) => `<li><code>${esc(id)}</code> ${m.tasks} task${m.tasks === 1 ? "" : "s"}, ${m.rate === undefined ? "–" : m.rate + "%"} verified</li>`).join("");
  return cards + `<div class="gdTable"><p><b>Most frequent escalation reasons</b></p><ul>${why}</ul><p><b>Success by model</b></p><ul>${models}</ul>`
    + `<p>Provider errors: <b>${st.providerErrors}</b> · Safeguard events (recorded for review, never retried on another model): <b>${st.safeguardEvents}</b></p></div>`;
}

/** One plain line for the Activity & Logs Routing tab: agent, initial and selected model, why, retries, outcome, tokens, cost. */
export function describeRouting(r: RoutingIn): { text: string; tone: "info" | "warn" | "error" } {
  const short = (m?: string) => (m ?? "?").replace(/^claude-/, "");
  const moved = r.initial && r.model && r.initial !== r.model;
  const w = r.warnings ?? [];
  const bits = [`${r.role || "agent"}: ${moved ? `${short(r.initial)} → ${short(r.model)}` : short(r.model)}`];
  if (r.reasons?.[0]) bits.push(r.reasons[0]);
  if (r.retries) bits.push(`retries ${r.retries}`);
  if (w.length) bits.push(`flags: ${w.join(", ")}`);
  bits.push(r.verdict || "pending");
  if (r.tokens !== undefined) bits.push(`${r.tokens} tokens`);
  if (r.cost !== undefined) bits.push(`$${r.cost.toFixed(r.cost >= 1 ? 2 : 3)}`);
  return { text: bits.join(" · "), tone: w.some((x) => x === "safeguard" || x === "unapproved-5-6" || x === "5-6-no-reason") ? "error" : w.length || isEscalationModel(r.model) ? "warn" : "info" };
}

/** Rows for the Settings status list: each Claude model the policy knows, its role, and whether a switch lets it be used automatically. */
export function policyTable(policy: RoutingPolicy): { id: string; role: string; default: boolean; usable: "default" | "escalation only" | "off" }[] {
  return Object.keys(CLAUDE_ROLES).map((id) => {
    const r = CLAUDE_ROLES[id], esc = isEscalationModel(id), fam = claudeFamily(id);
    const on = esc ? (fam === "opus" ? policy.allowOpus56 : policy.allowSonnet56) : true;
    return { id, role: r.role, default: r.default, usable: !on ? "off" : esc ? "escalation only" : "default" };
  });
}
