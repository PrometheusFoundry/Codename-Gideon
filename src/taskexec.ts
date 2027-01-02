// GIC phase 1: one analysable TaskExecution per task, joined from rows Gideon already writes to gideon-outcomes.jsonl.
// Pure: no I/O, no DOM, no tauri. Shadow only: nothing here routes, retries or changes anything.
// A field the log does not carry stays undefined ("unknown"); it is never guessed or filled with zero.
import { isFail, type OutcomeIn } from "./agile.ts";
import { classifyTask, type Kind } from "./classify.ts";
import { personaFor } from "./personas.ts";

export type Category = { kind: Kind; size: "small" | "medium" | "large"; risk: "low" | "high"; source: "summary" };
export type TaskExecution = {
  id: string; project: string; task: string; at: number;        // at: when the task ended (its verdict row), else its last row
  judged: boolean; verdict?: string; verified?: boolean;          // verified only when judged
  secs?: number; tokens?: number;
  costUsd?: number; unpricedRuns: number;                          // cost sums priced runs only; unpricedRuns says how many had no price
  runs: number; failedRuns: number; retries?: number;              // retries: highest value any row reported, undefined when none did
  reviewRounds?: number; escalations: number; approvals: number;   // approvals: rows of kind "approval" for the same mission (human touches)
  agents: string[]; models: string[];                              // persona ids, sorted
  gea: boolean; warnings: string[];
  category?: Category;                                             // best effort from the mission summary; the log holds no task text
};

const key = (r: OutcomeIn) => `${r.project}|${r.task ?? r.mission ?? "?" + r.at}`;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const max = (xs: (number | undefined)[]) => { const v = xs.filter((x): x is number => x !== undefined); return v.length ? Math.max(...v) : undefined; };

/** One record per task, newest first. Rows with no task or mission id are grouped alone, never merged with another task. */
export function buildTaskExecutions(rows: OutcomeIn[]): TaskExecution[] {
  const by = new Map<string, OutcomeIn[]>();
  for (const r of rows) {
    if (!r.task && !r.mission) continue;
    if (!["run", "dispatch", "mission", "review", "approval"].includes(r.kind)) continue;
    (by.get(key(r)) ?? by.set(key(r), []).get(key(r))!).push(r);
  }
  const out: TaskExecution[] = [];
  for (const [id, list] of by) {
    const rs = [...list].sort((a, b) => a.at - b.at);
    const m = [...rs].reverse().find((r) => r.kind === "mission");
    const runs = rs.filter((r) => r.kind === "run"), priced = runs.filter((r) => r.cost !== undefined);
    const tok = runs.filter((r) => r.tokens !== undefined);
    const verdict = m?.verdict || undefined;
    const c = m?.note ? classifyTask(m.note) : undefined;
    out.push({
      id, project: rs[0].project, task: (rs[0].task ?? rs[0].mission) as string, at: (m ?? rs[rs.length - 1]).at,
      judged: !!m && !!verdict, verdict, verified: m && verdict ? verdict === "verified" : undefined,
      secs: m?.secs, tokens: m?.tokens ?? (tok.length ? sum(tok.map((r) => r.tokens ?? 0)) : undefined),
      costUsd: priced.length ? sum(priced.map((r) => r.cost ?? 0)) : undefined, unpricedRuns: runs.length - priced.length,
      runs: runs.length, failedRuns: runs.filter((r) => isFail(r.verdict) || /discard/i.test(r.verdict)).length,
      retries: max(rs.map((r) => r.retries)), reviewRounds: max(rs.map((r) => r.review_rounds)),
      escalations: rs.filter((r) => r.kind === "dispatch" && r.escalation).length, approvals: rs.filter((r) => r.kind === "approval").length,
      agents: [...new Set(runs.map((r) => personaFor(r.role).id))].sort(), models: [...new Set(runs.map((r) => r.model).filter(Boolean))].sort(),
      gea: !!m?.gea, warnings: [...new Set(rs.flatMap((r) => r.warnings ?? []))],
      category: c ? { kind: c.kind, size: c.size, risk: c.risk, source: "summary" } : undefined,
    });
  }
  return out.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
}
