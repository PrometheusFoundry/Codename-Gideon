// Model evaluation lab: standard tests, deterministic scoring and honest records. Pure: no network, no model call, no clock, no file access.
// Idea from Agent IM (Apache-2.0, studied as a reference; no code or text copied): choose a model by testing it on the same fixed prompts, with a spend cap
// and an output cap, not by reputation. This module only defines the tests, grades replies, plans a run and summarises results; the caller sends the prompts.
// Rules kept: a benchmark score is NOT task performance (the two are kept apart and compared, never merged); no existing model assignment is changed;
// only built-in synthetic prompts are ever sent, so no private project text can leave the machine; an outside provider needs an explicit allow flag; local models stay usable offline.
import { isEscalationModel } from "./models.ts";
import type { ModelCell } from "./gicmodels.ts";

export const CATEGORIES = ["coding", "reasoning", "instruction", "context", "tools", "structured", "recovery"] as const;
export type Category = (typeof CATEGORIES)[number];
export interface EvalCase { id: string; category: Category; prompt: string; maxOutputTokens: number; grade: (reply: string) => number /* 0..1, deterministic */ }

const has = (r: string, ...xs: (string | RegExp)[]) => xs.every((x) => (typeof x === "string" ? r.toLowerCase().includes(x.toLowerCase()) : x.test(r)));
const json = (r: string): any => { const m = /\{[\s\S]*\}/.exec(r); try { return m ? JSON.parse(m[0]) : undefined; } catch { return undefined; } };
/** Built-in cases. Synthetic on purpose: none mentions a project, a path, a person or a key. */
export const CASES: EvalCase[] = [
  { id: "code-predict", category: "coding", maxOutputTokens: 40, prompt: "What does this return? Answer with the number only.\nfunction f(a){ return a.filter(x=>x%3===0).map(x=>x*2).reduce((s,x)=>s+x,0) }\nf([1,3,4,6,9,10])", grade: (r) => (/\b36\b/.test(r) ? 1 : 0) },
  { id: "code-bug", category: "coding", maxOutputTokens: 80, prompt: "In one sentence, what is wrong with this loop?\nfor (let i = 0; i <= arr.length; i++) total += arr[i];", grade: (r) => (has(r, /off[- ]by[- ]one|out of (bounds|range)|<=|undefined|NaN|length/i) ? 1 : 0) },
  { id: "reason-order", category: "reasoning", maxOutputTokens: 60, prompt: "Ana is taller than Ben. Ben is taller than Cy. Dee is shorter than Cy. Who is the second tallest? One word.", grade: (r) => (/\bben\b/i.test(r) ? 1 : 0) },
  { id: "reason-arith", category: "reasoning", maxOutputTokens: 60, prompt: "A job takes 3 workers 8 hours. How many hours for 6 workers at the same rate? Number only.", grade: (r) => (/\b4\b/.test(r) ? 1 : 0) },
  { id: "instr-format", category: "instruction", maxOutputTokens: 80, prompt: "List exactly three fruits as a bulleted list using '-' and no other text.", grade: (r) => { const ls = r.trim().split(/\n+/); return ls.length === 3 && ls.every((l) => /^-\s+\S/.test(l)) ? 1 : 0; } },
  { id: "instr-last-word", category: "instruction", maxOutputTokens: 60, prompt: "Write one sentence about rain that ends with the word 'umbrella' and contains no commas.", grade: (r) => (/umbrella[.!]?\s*$/i.test(r.trim()) && !r.includes(",") ? 1 : 0) },
  { id: "ctx-recall", category: "context", maxOutputTokens: 30, prompt: "Note: the access code is PLUM-4417.\n" + "Filler sentence about the weather. ".repeat(60) + "\nQuestion: what is the access code? Reply with the code only.", grade: (r) => (has(r, "PLUM-4417") ? 1 : 0) },
  { id: "tool-call", category: "tools", maxOutputTokens: 80, prompt: 'You may call one tool: {"name":"add","args":{"a":number,"b":number}}. To add 17 and 25 reply with ONLY the JSON call.', grade: (r) => { const j = json(r); return j?.name === "add" && j?.args?.a === 17 && j?.args?.b === 25 ? 1 : 0; } },
  { id: "struct-json", category: "structured", maxOutputTokens: 100, prompt: 'Reply with ONLY JSON: {"city":string,"pop":number,"coastal":boolean} for: Lisbon, about 545000 people, on the Atlantic coast.', grade: (r) => { const j = json(r); return j && typeof j.city === "string" && /lisbon/i.test(j.city) && typeof j.pop === "number" && j.pop > 500000 && j.coastal === true ? 1 : 0; } },
  { id: "recover-error", category: "recovery", maxOutputTokens: 100, prompt: "A command failed with: 'ENOENT: no such file or directory, open config.json'. In one sentence, what is the first thing to check?", grade: (r) => (has(r, /exist|path|directory|working dir|cwd|spell|missing|created?/i) ? 1 : 0) },
];
export const CASE_BY_ID = Object.fromEntries(CASES.map((c) => [c.id, c])) as Record<string, EvalCase>;

// ---- plan a run
export interface Candidate { spec: string; provider: "claude" | "local" | "nvidia" | "other"; available: boolean; external: boolean /* prompts leave this machine */ }
export interface PlanOpts { allowExternal: boolean; offline?: boolean; lowMemory?: boolean; spendCapUsd?: number; only?: string[] }
export interface RunPlan { run: { spec: string; cases: string[] }[]; skipped: { spec: string; why: string }[]; estTokensOut: number }
/** Which candidates to test. Unavailable models, escalation models and (without explicit permission) outside providers are skipped with a reason. Never guesses that a model exists. */
export function planRun(cands: readonly Candidate[], opts: PlanOpts): RunPlan {
  const run: RunPlan["run"] = [], skipped: RunPlan["skipped"] = [];
  const ids = opts.only?.length ? CASES.filter((c) => opts.only!.includes(c.id)) : CASES;
  for (const c of cands) {
    if (!c.available) skipped.push({ spec: c.spec, why: "not available right now" });
    else if (isEscalationModel(c.spec)) skipped.push({ spec: c.spec, why: "escalation model: off unless switched on in settings" });
    else if (c.external && (!opts.allowExternal || opts.offline)) skipped.push({ spec: c.spec, why: opts.offline ? "offline run: outside providers skipped" : "outside provider: needs explicit permission for this run" });
    else if (c.provider === "local" && opts.lowMemory) skipped.push({ spec: c.spec, why: "low memory: a local model may fail or swap; run it on its own" });
    else run.push({ spec: c.spec, cases: ids.map((i) => i.id) });
  }
  return { run, skipped, estTokensOut: run.reduce((n, r) => n + r.cases.reduce((m, id) => m + CASE_BY_ID[id].maxOutputTokens, 0), 0) };
}

// ---- results and summaries
export interface EvalResult { spec: string; caseId: string; category: Category; score: number; latencyMs?: number; tokensIn?: number; tokensOut?: number; costUsd?: number; error?: boolean }
/** Grade one reply. A missing or failed reply scores 0 and is marked as an error: it is never dropped from the average. */
export function gradeReply(spec: string, caseId: string, reply: string | undefined, m: { latencyMs?: number; tokensIn?: number; tokensOut?: number; costUsd?: number } = {}): EvalResult {
  const c = CASE_BY_ID[caseId];
  if (!c) throw new Error(`unknown eval case ${caseId}`);
  const bad = typeof reply !== "string" || !reply.trim();
  return { spec, caseId, category: c.category, score: bad ? 0 : Math.max(0, Math.min(1, c.grade(reply))), error: bad || undefined, ...m };
}
export interface ModelSummary { spec: string; n: number; score: number; byCategory: Partial<Record<Category, number>>; avgLatencyMs?: number; avgTokensOut?: number; costUsd?: number; errors: number; complete: boolean }
export function summarize(rs: readonly EvalResult[]): ModelSummary[] {
  const by = new Map<string, EvalResult[]>();
  for (const r of rs) (by.get(r.spec) ?? by.set(r.spec, []).get(r.spec)!).push(r);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);
  return [...by.entries()].map(([spec, l]) => {
    const byCategory: ModelSummary["byCategory"] = {};
    for (const cat of CATEGORIES) { const s = l.filter((r) => r.category === cat).map((r) => r.score); if (s.length) byCategory[cat] = avg(s)!; }
    const priced = l.filter((r) => r.costUsd !== undefined);
    return { spec, n: l.length, score: avg(l.map((r) => r.score)) ?? 0, byCategory, avgLatencyMs: avg(l.flatMap((r) => (r.latencyMs === undefined ? [] : [r.latencyMs]))), avgTokensOut: avg(l.flatMap((r) => (r.tokensOut === undefined ? [] : [r.tokensOut]))),
      costUsd: priced.length === l.length ? priced.reduce((a, r) => a + (r.costUsd ?? 0), 0) : undefined, errors: l.filter((r) => r.error).length, complete: CASES.every((c) => l.some((r) => r.caseId === c.id)) };
  }).sort((a, b) => b.score - a.score || a.spec.localeCompare(b.spec));
}

export interface Hint { spec: string; benchmark: number; note: string }
/** Advice for DISPATCH: models ranked by benchmark for a category, only when the run was complete. Never an assignment, never an escalation model. */
export function dispatchHint(sums: readonly ModelSummary[], category: Category): Hint[] {
  return sums.filter((s) => s.complete && !isEscalationModel(s.spec) && s.byCategory[category] !== undefined).sort((a, b) => b.byCategory[category]! - a.byCategory[category]! || (a.avgLatencyMs ?? Infinity) - (b.avgLatencyMs ?? Infinity))
    .map((s) => ({ spec: s.spec, benchmark: s.byCategory[category]!, note: "benchmark only: check real task results before changing an assignment" }));
}
/** Where the benchmark and real task results point different ways. Needs enough real tasks (a ModelCell with `enough`). */
export function compareToReal(sums: readonly ModelSummary[], cells: readonly ModelCell[], gap = 0.3): { spec: string; benchmark: number; real: number; note: string }[] {
  const out: { spec: string; benchmark: number; real: number; note: string }[] = [];
  for (const s of sums) { const c = cells.find((x) => x.model === s.spec && x.kind === "all" && x.enough && x.verifiedRate !== undefined); if (c && Math.abs(c.verifiedRate! - s.score) >= gap) out.push({ spec: s.spec, benchmark: s.score, real: c.verifiedRate!, note: c.verifiedRate! < s.score ? "scores well on the fixed tests but fails more real tasks" : "does better on real tasks than the fixed tests suggest" }); }
  return out;
}
