// GIC phase 3: model performance by task type, from TaskExecution records. Pure, advice only, shadow.
// A task that used several models credits each of them with the task verdict, so a cell shows how tasks that USED the model ended, not what the model alone did.
// Policy stays in modelpolicy.ts: an escalation model (Opus 5.6, Sonnet 5.6) is never recommended here, only shown.
import { MIN_TASKS } from "./agentstats.ts";
import { isEscalationModel } from "./models.ts";
import type { TaskExecution } from "./taskexec.ts";

export type ModelCell = {
  model: string; kind: string; tasks: number; judged: number; verified: number; verifiedRate?: number; enough: boolean;
  avgSecs?: number; costPerVerified?: number; unpriced: number; escalation: boolean; shared: number /* judged tasks that used more than one model */;
};
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);

export function modelCells(execs: TaskExecution[]): ModelCell[] {
  const by = new Map<string, TaskExecution[]>();
  const put = (k: string, t: TaskExecution) => (by.get(k) ?? by.set(k, []).get(k)!).push(t);
  for (const t of execs) for (const m of t.models) { put(`${m}\u0000all`, t); if (t.category) put(`${m}\u0000${t.category.kind}`, t); }
  return [...by.entries()].map(([k, ts]) => {
    const [model, kind] = k.split("\u0000"), judged = ts.filter((t) => t.judged), vt = judged.filter((t) => t.verified), priced = vt.filter((t) => t.costUsd !== undefined);
    return { model, kind, tasks: ts.length, judged: judged.length, verified: vt.length, verifiedRate: judged.length ? vt.length / judged.length : undefined, enough: judged.length >= MIN_TASKS,
      avgSecs: avg(judged.flatMap((t) => (t.secs === undefined ? [] : [t.secs]))), costPerVerified: vt.length && priced.length === vt.length ? priced.reduce((a, t) => a + (t.costUsd ?? 0), 0) / vt.length : undefined,
      unpriced: judged.length - judged.filter((t) => t.costUsd !== undefined).length, escalation: isEscalationModel(model), shared: judged.filter((t) => t.models.length > 1).length };
  }).sort((a, b) => a.model.localeCompare(b.model) || a.kind.localeCompare(b.kind));
}

export type ModelAdvice = { kind: string; ranked: { model: string; verifiedRate: number; judged: number; costPerVerified?: number }[]; note: string };
/** Models ranked for a task type by verified rate, then cheaper cost per verified task. Escalation models are left out. Advice only. */
export function recommendModels(cells: ModelCell[], kind: string): ModelAdvice {
  const ranked = cells.filter((c) => c.kind === kind && c.enough && !c.escalation && c.verifiedRate !== undefined)
    .sort((a, b) => b.verifiedRate! - a.verifiedRate! || (a.costPerVerified ?? Infinity) - (b.costPerVerified ?? Infinity) || a.model.localeCompare(b.model))
    .map((c) => ({ model: c.model, verifiedRate: c.verifiedRate!, judged: c.judged, costPerVerified: c.costPerVerified }));
  return { kind, ranked, note: ranked.length ? "Advice only. Tasks that used several models credit each of them." : `Not enough data for "${kind}" yet (needs ${MIN_TASKS} judged tasks per model).` };
}
