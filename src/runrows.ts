// One outcomes-log row for a finished sub-agent run. Pure: no I/O. The caller appends it.
// verdict: the agent's own result where the app can read one (tester pass/fail, reviewer SPEC pass/fail), else "done".
// cost: an ESTIMATE in USD from the agent's own transcript tokens and the price table (usage.ts). Left out when a model has no listed price.
// Cache writes are priced as 5-minute writes because the transcript scan does not split them.
import { gatherEvidence } from "./evidence.ts";
import { costOf } from "./usage.ts";
import { personaFor } from "./personas.ts";

type Tok = { input: number; output: number; cache_read?: number; cache_write?: number };
export type RunCard = { type: string; model: string; status: string; /* "done" or anything else = stopped before it finished */ result?: string; startedAt: number; endedAt?: number; tokens?: number };

export function runCost(byModel: Record<string, Tok> | undefined): number | undefined {
  if (!byModel || !Object.keys(byModel).length) return undefined;
  let sum = 0;
  for (const [model, t] of Object.entries(byModel)) {
    const c = costOf({ at: 0, model, input: t.input ?? 0, output: t.output ?? 0, cacheRead: t.cache_read ?? 0, cacheWrite5m: t.cache_write ?? 0, cacheWrite1h: 0 });
    if (c === undefined) return undefined; // never guess a price
    sum += c;
  }
  return Math.round(sum * 1e6) / 1e6;
}

export function ownVerdict(type: string, result?: string): string {
  const e = gatherEvidence({ subs: [{ type, status: "done", result }] });
  const v = type === "tester" ? e.tests : type === "reviewer" ? e.review : "none";
  return v === "none" ? "done" : v;
}

export function runRow(card: RunCard, mission: string, task: string, byModel?: Record<string, Tok>, now = Date.now()): Record<string, unknown> {
  const cost = runCost(byModel), end = card.endedAt ?? now, secs = Math.max(0, Math.round((end - card.startedAt) / 1000));
  return { kind: "run", mission, task, role: card.type || "unknown", persona: personaFor(card.type || "").name, model: card.model || "unknown", verdict: card.status === "done" ? ownVerdict(card.type, card.result) : "stopped", // a run that never finished counts as a failed run
    secs, ...(cost !== undefined ? { cost } : {}), ...(typeof card.tokens === "number" && card.tokens >= 0 ? { tokens: card.tokens } : {}) };
}
