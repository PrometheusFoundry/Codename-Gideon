// GIC phase 2: agent performance by task type, from TaskExecution records (src/taskexec.ts). Pure, advice only, shadow.
// Quality first: agents are ranked by verified rate, never by speed or volume. A cell with fewer than MIN_TASKS judged tasks says "not enough data".
// A task verdict belongs to the whole task, so every agent that worked on it shares it (same rule as qualityStats in agentstats.ts).
import { MIN_TASKS } from "./agentstats.ts";
import type { TaskExecution } from "./taskexec.ts";

export type Cell = {
  agent: string; kind: string; tasks: number; judged: number; verified: number; verifiedRate?: number; enough: boolean;
  avgSecs?: number; avgRetries?: number; reworkRate?: number /* judged tasks with a failed run */; costPerVerified?: number; unpriced: number;
};
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);

/** One cell per agent and task type (kind "all" covers every type). Tasks with no category count only under "all". */
export function agentCells(execs: TaskExecution[]): Cell[] {
  const by = new Map<string, TaskExecution[]>();
  const put = (k: string, t: TaskExecution) => (by.get(k) ?? by.set(k, []).get(k)!).push(t);
  for (const t of execs) for (const a of t.agents) { put(`${a}|all`, t); if (t.category) put(`${a}|${t.category.kind}`, t); }
  return [...by.entries()].map(([k, ts]) => {
    const [agent, kind] = k.split("|"), judged = ts.filter((t) => t.judged), verified = judged.filter((t) => t.verified).length;
    const vt = judged.filter((t) => t.verified), priced = vt.filter((t) => t.costUsd !== undefined);
    return { agent, kind, tasks: ts.length, judged: judged.length, verified, verifiedRate: judged.length ? verified / judged.length : undefined, enough: judged.length >= MIN_TASKS,
      avgSecs: avg(judged.flatMap((t) => (t.secs === undefined ? [] : [t.secs]))), avgRetries: avg(judged.flatMap((t) => (t.retries === undefined ? [] : [t.retries]))),
      reworkRate: judged.length ? judged.filter((t) => t.failedRuns > 0).length / judged.length : undefined,
      costPerVerified: priced.length && priced.length === vt.length && verified ? priced.reduce((a, t) => a + (t.costUsd ?? 0), 0) / verified : undefined, unpriced: judged.length - judged.filter((t) => t.costUsd !== undefined).length };
  }).sort((a, b) => a.agent.localeCompare(b.agent) || a.kind.localeCompare(b.kind));
}

export type Advice = { kind: string; ranked: { agent: string; verifiedRate: number; judged: number }[]; note: string };
/** Which agents have done best on this task type. Advice only: GIDEON decides. Says "not enough data" rather than guessing. */
export function recommendAgents(cells: Cell[], kind: string): Advice {
  const ranked = cells.filter((c) => c.kind === kind && c.enough && c.verifiedRate !== undefined).sort((a, b) => b.verifiedRate! - a.verifiedRate! || b.judged - a.judged || a.agent.localeCompare(b.agent))
    .map((c) => ({ agent: c.agent, verifiedRate: c.verifiedRate!, judged: c.judged }));
  return { kind, ranked, note: ranked.length ? `Based on ${ranked.reduce((n, r) => n + r.judged, 0)} judged tasks; advice only.` : `Not enough data for "${kind}" yet (needs ${MIN_TASKS} judged tasks per agent).` };
}
