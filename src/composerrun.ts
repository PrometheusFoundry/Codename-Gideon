// What happens when the user presses Run in the composer. GIDEON stays the only orchestrator: this builds the plan, writes the audit rows once, and says whether
// the mission may start. It starts nothing itself; the caller (command.ts) hands a started request to GIDEON's existing mission path.
// Pure apart from the injected `append` (appendRun in the app, a fake in tests).
import { buildPlan, modelFailed, type Plan, type PlanContext } from "./missionplan.ts";
import type { MissionRequest, ModelItem } from "./mentions.ts";

export interface AuditRow { kind: "event"; task: string; id: string; type: string; payload: Record<string, unknown> }
export interface RunGateDeps {
  append(row: AuditRow): Promise<void>;
  newId(): string;
  /** Called after the rows are written; it must throw when they did not reach the log. The app reads the log back, because the native append only warns. */
  verify?(rows: AuditRow[]): Promise<void>;
}
export interface RunResult { runId: string; plan: Plan; started: boolean }

export function createRunGate(deps: RunGateDeps) {
  const written = new Set<string>();
  let busy = false;
  const write = async (rows: AuditRow[]) => {
    const fresh = rows.filter((r) => !written.has(r.id));
    for (const r of fresh) { written.add(r.id); await deps.append(r); }
    if (fresh.length) await deps.verify?.(fresh);
  };
  return {
    /** The Run button. One press at a time. The plan is built again here with the run id, so every audit row names this run; the preview itself writes nothing.
     *  A blocked plan starts nothing and still records the refusals. */
    async press(req: MissionRequest, ctx: Omit<PlanContext, "task">): Promise<RunResult | null> {
      if (busy) return null;
      busy = true;
      try {
        const runId = deps.newId();
        const plan = buildPlan(req, { ...ctx, task: runId });
        await write(plan.events);
        return { runId, plan, started: plan.canRun };
      } finally { busy = false; }
    },
    /** The mission refused the task after Run (still starting, waiting for you, daily cap). Recorded so the trail shows the Run did not deliver. */
    async undelivered(runId: string, reason: string) { await write([{ kind: "event", task: runId, id: `ovr-${runId}-mission.not_delivered`, type: "mission.not_delivered", payload: { reason: reason.slice(0, 200) } }]); },
    /** A requested model failed while its task ran. The task pauses and the choices go to the user; nothing is switched. */
    async modelFailed(runId: string, agent: string, spec: string, reason: string, models: ModelItem[], needsTools = true) {
      const f = modelFailed(runId, agent, spec, reason, models, needsTools);
      await write([f.event]);
      return f;
    },
  };
}

/** True when a model the orchestrator passed ("sonnet", "claude-sonnet-5-6") is the one the user asked for. A family alias counts as that family. */
export function modelMatches(wanted: string, got: string): boolean {
  const w = wanted.toLowerCase(), g = got.toLowerCase();
  return w === g || (/^[a-z]+$/.test(g) && w.startsWith(`claude-${g}-`));
}

export interface AssignmentBrief {
  /** Text appended to the task GIDEON receives. A request, not an order: GIDEON still plans and delegates. */
  block: string;
  /** Roster key (the subagent_type GIDEON passes) to the model the user asked for. Only real overrides; defaults are not pinned. */
  models: Record<string, string>;
  /** Set by the mission when it takes the task. Until then nothing was delivered and the composer keeps the text. */
  delivered?: boolean;
}

/** What GIDEON is told about the user's typed assignments, built from a plan that can run. Null when nothing was assigned. */
export function assignmentBrief(plan: Plan, contracts: Record<string, { roster: string[] }>): AssignmentBrief | null {
  const rows = plan.rows.filter((r) => r.included);
  if (!rows.length && !plan.missionModel) return null;
  const models: Record<string, string> = {};
  const lines = rows.map((r) => {
    const keys = contracts[r.agent]?.roster ?? [];
    const via = keys.length ? ` (subagent_type ${keys.join(" or ")})` : "";
    // a non-Claude spec cannot be passed as an Agent model, so only claude-* ids are pinned
    if (r.modelSource === "override") { if (r.model.startsWith("claude-")) for (const k of keys) models[k] = r.model; return `- ${r.name}${via}: run on ${r.model} for this task only; the user asked for it.`; }
    return `- ${r.name}${via}: ${r.source === "explicit" ? "the user asked for this agent" : "the user accepted this suggestion"}; its saved model stays.`;
  });
  if (plan.missionModel) {
    models["*"] = plan.missionModel;
    lines.push(`- Every sub-agent you start for this task: run it on ${plan.missionModel}; the user asked for it. Delegate the work, do not make the edit yourself: your own model is not changed. If the Agent call only takes a family name, pass that family and report the version that ran.`);
  }
  return {
    models,
    block: ["User assignments, checked by the composer before Run (you still decide the plan and the order):", ...lines,
      "A named model is for that task only; do not change any saved default. If a named model fails, stop that task and tell the user; do not swap in another model."].join("\n"),
  };
}
