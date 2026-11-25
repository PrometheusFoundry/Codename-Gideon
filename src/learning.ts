// Phase 5: controlled learning. PURE: no fs, no Tauri, no DOM. Nothing here writes anything; the caller persists `state`
// and renders notes, and only an explicit approver string turns a proposal into a memory Proposal. Erasable TS only.
import { SECRETS } from "./outcomes.ts";
import { hasSecret, mdSafe, normalizeClaim, redactMore, type Memory, type Proposal as MemProposal } from "./memory.ts";

export const MIN_SIGNALS = 3, MIN_TASKS = 2, MIN_SESSIONS = 2, MAX_OPEN = 5, RETIRE_TASKS = 2, MAX_TEXT = 300, LEARN_EVERY = 5;

export type Signal = { id: string; kind: "correction" | "failure" | "self-assessment"; key: string; text: string; task: string; session: string; at: string; ref: string };
export type Evidence = { task: string; session: string; ref: string };
export type LProposal = { id: string; kind: "raise" | "retire"; status: "open" | "approved" | "rejected"; created: string; key: string; rule: string; evidence: Evidence[]; target?: string };
export type LearningState = {
  signals: Signal[];
  suppressed: Record<string, number>; // key -> evidence count when rejected
  proposals: LProposal[];
  applied: Record<string, { applied: number; violated: { task: string; session: string; at: string }[] }>; // by approved rule id
  missions?: number; // finished missions since the state began; the learning pass runs every LEARN_EVERY
};
export const emptyState = (): LearningState => ({ signals: [], suppressed: {}, proposals: [], applied: {} });

// ---- intake ----
/** Zero-width and bidi controls are stripped so the text shown is the text stored. */
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
export const clean = (s: string) => redactMore(SECRETS.reduce((t, re) => t.replace(re, "[redacted]"), String(s))).replace(INVISIBLE, "").replace(/[\x00-\x1f\x7f]/g, " ").replace(/\s+/g, " ").trim();
// A rule needs substance: "never/always/don't" plus a phrase of 3+ words, or "stop" + a gerund. "stop the dev server" is a command.
const DIRECTIVE = /^(?:(don'?t|do not|never|always)\s+(?=\S+(?:\s+\S+){2,}\s*$)|(stop)\s+(?=\w+ing\b))(.+)/i;
const INSTEAD = /^(use\s+.+\s+instead of\s+.+)/i;
const TOLD = /^i (?:already )?told you(?: to| not to| that)?[,:]?\s*(.+)/i;

/** Regex intake for a user chat message. Ambiguous hits are for a later light-model check (never called here). */
export function detectCorrection(text: string): { rule: string; confidence: "high" | "ambiguous" } | null {
  if (typeof text !== "string" || hasSecret(text)) return null;
  let t = text.replace(/\s+/g, " ").trim();
  const noPrefix = /^no[,.!]?\s+/i.test(t);
  t = t.replace(/^no[,.!]?\s+/i, "").replace(/^please\s+/i, "");
  const tell = TOLD.exec(t);
  if (tell) return { rule: normRule(tell[1]), confidence: "high" };
  const d = DIRECTIVE.exec(t);
  if (d) return { rule: normRule(t), confidence: "high" };
  const ins = INSTEAD.exec(t);
  if (ins) return { rule: normRule(ins[1]), confidence: "high" };
  if (noPrefix && t.length > 3) return { rule: normRule(t), confidence: "ambiguous" };
  return null;
}
/** The rule itself, without the chat around it: the first sentence, minus a trailing aside (", I said this before")
 *  and filler ("please", "thanks", "again"), so small wording changes group as one rule. */
function normRule(s: string): string {
  const core = s.split(/[.!?;]+(?:\s|$)|\s+-\s+|,\s*(?=(?:i|i'm|i've|you|we|please|again|thanks|thank you|ok|okay|remember|like)\b)/i)[0];
  return normalizeClaim(core).replace(/^(don'?t|do not)\b/, "never").replace(/(?:[\s,]+(?:please|thanks|thank you|again|ok|okay))+[.!?]*$/, "").replace(/[.!?,]+$/, "").slice(0, MAX_TEXT);
}

type OutcomeRow = Record<string, unknown>;
/** Failure signals from outcome rows: review with blocking findings, a non-zero gate, or a "fail"/"rejected" verdict.
 * Kind = each `reasons` entry, else "gate-failed" / "blocking-findings". Task = mission; session defaults to the row's day. */
export function failureSignals(outcomes: OutcomeRow[], newId: () => string = counter("sig-f")): Signal[] {
  const out: Signal[] = [];
  for (const o of outcomes ?? []) {
    if (!o || typeof o !== "object" || (o.kind !== "review" && o.kind !== "mission")) continue;
    const f = o.findings as { blocking?: number } | undefined;
    const failed = (f?.blocking ?? 0) > 0 || (typeof o.gate_exit === "number" && o.gate_exit !== 0) || /^(fail|reject|block)/i.test(String(o.verdict ?? ""));
    if (!failed) continue;
    const reasons = Array.isArray(o.reasons) && o.reasons.length ? (o.reasons as unknown[]).map(String) : [typeof o.gate_exit === "number" && o.gate_exit !== 0 ? "gate-failed" : "blocking-findings"];
    const at = String(o.ts ?? ""), task = clean(String(o.mission ?? "")) || "unknown";
    const session = String(o.session ?? at.slice(0, 10)) || "unknown";
    for (const r of reasons) {
      const text = clean(r).slice(0, MAX_TEXT);
      if (text && !hasSecret(r)) out.push({ id: newId(), kind: "failure", key: normalizeClaim(text), text, task, session, at, ref: `outcomes:${at}:${clean(String(o.role ?? ""))}` });
    }
  }
  return out;
}

// ---- polarity / conflict ----
const NEG = /^(never|stop|avoid|do not|don'?t)\s+/, POS = /^(always|must|use|ensure)\s+/;
export function polarity(rule: string): { sign: 1 | -1 | 0; subject: string } {
  const r = normalizeClaim(rule).replace(/^(you |we )?(should |must )?/, "");
  if (NEG.test(r)) return { sign: -1, subject: r.replace(NEG, "") };
  if (POS.test(r)) return { sign: 1, subject: r.replace(POS, "") };
  return { sign: 0, subject: r };
}
/** Approved rule the candidate contradicts (same subject, opposite polarity), if any. */
export function conflictsWith(rule: string, approved: Memory[]): Memory | undefined {
  const c = polarity(rule);
  if (!c.sign) return undefined;
  return approved.find((m) => m.type === "instruction" && m.status === "verified" && (() => { const a = polarity(m.claim); return a.sign === -c.sign && a.subject === c.subject; })());
}

// ---- the pass ----
const counter = (p: string) => { let n = 0; return () => `${p}-${++n}`; };
const evidenceOf = (sigs: Signal[]): Evidence[] => {
  const seen = new Set<string>(), ev: Evidence[] = [];
  for (const s of sigs) { const k = s.task + "\u0000" + s.session; if (!seen.has(k)) { seen.add(k); ev.push({ task: s.task, session: s.session, ref: s.ref }); } }
  return ev;
};
export const qualifies = (ev: Evidence[]) => ev.length >= MIN_SIGNALS && new Set(ev.map((e) => e.task)).size >= MIN_TASKS && new Set(ev.map((e) => e.session)).size >= MIN_SESSIONS;
export type Candidate = { key: string; rule: string; evidence: Evidence[]; conflict?: string };

export function learningPass(state: LearningState, newSignals: Signal[], approvedRules: Memory[], now: string, newId: () => string = counter("prop-" + now.slice(0, 10).replace(/-/g, "") + "-" + state.proposals.length)) {
  const s: LearningState = JSON.parse(JSON.stringify(state));
  const known = new Set(s.signals.map((x) => x.id));
  let refused = 0;
  for (const g of newSignals) {
    if (known.has(g.id)) continue;
    if (hasSecret(g.text) || hasSecret(g.key) || hasSecret(g.ref)) { refused++; continue; }
    known.add(g.id); s.signals.push(g);
  }
  const groups = new Map<string, Signal[]>();
  for (const g of s.signals) if (g.kind !== "self-assessment" || g.key) (groups.get(g.key) ?? groups.set(g.key, []).get(g.key)!).push(g);
  const raise: LProposal[] = [], flagged: Candidate[] = [], deferred: Candidate[] = [], retire: LProposal[] = [];
  let open = s.proposals.filter((p) => p.status === "open").length;

  for (const [key, sigs] of groups) {
    const ev = evidenceOf(sigs);
    const existing = s.proposals.find((p) => p.kind === "raise" && p.key === key && p.status !== "rejected");
    if (existing) { if (existing.status === "open") existing.evidence = ev; continue; }
    if (!qualifies(ev)) continue;
    if (key in s.suppressed && ev.length < 2 * s.suppressed[key]) continue;
    const rule = sigs[0].kind === "failure" ? `Avoid recurring failure: ${sigs[0].text}` : sigs[0].text;
    const cand: Candidate = { key, rule, evidence: ev };
    const clash = conflictsWith(rule, approvedRules);
    if (clash) { flagged.push({ ...cand, conflict: clash.id }); continue; }
    if (open >= MAX_OPEN) { deferred.push(cand); continue; }
    const p: LProposal = { id: newId(), kind: "raise", status: "open", created: now, key, rule, evidence: ev };
    s.proposals.push(p); raise.push(p); open++;
  }
  // retire: an approved rule violated in 2+ distinct tasks
  for (const [ruleId, t] of Object.entries(s.applied)) {
    const ev = t.violated.map((v) => ({ task: v.task, session: v.session, ref: `violation:${v.at}` }));
    if (new Set(ev.map((e) => e.task)).size < RETIRE_TASKS) continue;
    if (s.proposals.some((p) => p.kind === "retire" && p.target === ruleId && p.status !== "rejected")) continue;
    if (open >= MAX_OPEN) continue;
    const rule = approvedRules.find((m) => m.id === ruleId)?.claim ?? ruleId;
    const p: LProposal = { id: newId(), kind: "retire", status: "open", created: now, key: "retire:" + ruleId, rule, evidence: ev, target: ruleId };
    s.proposals.push(p); retire.push(p); open++;
  }
  return { raise, flagged, deferred, retire, refused, state: s };
}

// ---- state transitions (pure) ----
export function recordApplied(state: LearningState, ruleId: string): LearningState {
  const s: LearningState = JSON.parse(JSON.stringify(state)); (s.applied[ruleId] ??= { applied: 0, violated: [] }).applied++; return s;
}
export function recordViolation(state: LearningState, ruleId: string, task: string, session: string, at: string): LearningState {
  const s: LearningState = JSON.parse(JSON.stringify(state)); (s.applied[ruleId] ??= { applied: 0, violated: [] }).violated.push({ task, session, at }); return s;
}
export function setStatus(state: LearningState, id: string, status: "approved" | "rejected"): LearningState {
  const s: LearningState = JSON.parse(JSON.stringify(state));
  const p = s.proposals.find((x) => x.id === id);
  if (p && p.status === "open") { p.status = status; if (status === "rejected") s.suppressed[p.key] = p.evidence.length; }
  return s;
}

// ---- rendering and approval ----
const line = (s: string, max = MAX_TEXT) => mdSafe(clean(s).slice(0, max));
type Res<T> = { ok: true; value: T } | { ok: false; error: string };

/** Markdown note for Gideon/Proposals/<id>.md. Refuses when any text holds a secret. */
export function renderProposal(p: LProposal): Res<string> {
  const texts = [p.id, p.rule, p.key, p.target ?? "", ...p.evidence.flatMap((e) => [e.task, e.session, e.ref])];
  if (texts.some((t) => hasSecret(t))) return { ok: false, error: "proposal text looks like it holds a secret; refused" };
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/i.test(p.id)) return { ok: false, error: "bad proposal id" };
  const ev = p.evidence.map((e) => `- task: ${line(e.task, 100)}, session: ${line(e.session, 100)}, ref: ${line(e.ref, 200)}`).join("\n");
  return { ok: true, value: [
    "---", `id: ${p.id}`, `kind: ${p.kind}`, `status: ${p.status}`, `created: ${p.created}`, `evidence: ${p.evidence.length}`, "---", "",
    `# Proposal ${p.id}`, "",
    p.kind === "retire" ? `## Proposed change: retire rule ${line(p.target ?? "", 60)}` : "## Proposed change: new instruction memory", "",
    `> ${line(p.rule)}`, "", "## Evidence", ev, "",
  ].join("\n") };
}

/** The memory Proposal that approval would write. Needs an explicit approver; writes nothing. Retire proposals use retract() instead. */
export function proposalToMemory(p: LProposal, approvedBy: string): Res<MemProposal> {
  const by = typeof approvedBy === "string" ? approvedBy.trim() : "";
  if (!by) return { ok: false, error: "an explicit approver is required" };
  if (p.kind !== "raise") return { ok: false, error: "retire proposals retract the rule; use retract()" };
  if (hasSecret(p.rule)) return { ok: false, error: "rule looks like it holds a secret" };
  const subject = "rule." + (p.key.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "x");
  return { ok: true, value: { type: "instruction", scope: "global", subject, claim: clean(p.rule), source: { kind: "user", ref: `proposal:${p.id}` }, confidence: "high", approved_by: by.slice(0, 100) } };
}
