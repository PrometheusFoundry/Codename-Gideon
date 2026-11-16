// Canonical task state model: one vocabulary for orchestrator workers, Mission, and the pipeline. Pure (no DOM/tauri).

export const TASK_STATES = ["received", "backlog", "triaged", "review", "blocked", "deferred", "analyzing", "planning", "awaiting_approval", "queued", "delegating", "running", "verifying", "completed", "failed", "cancelled", "paused"] as const;
export type TaskState = (typeof TASK_STATES)[number];
export const TERMINAL: readonly TaskState[] = ["completed", "failed", "cancelled"];
export const isTerminal = (s: TaskState) => TERMINAL.includes(s);

const T: Record<TaskState, TaskState[]> = {
  received: ["analyzing", "backlog", "cancelled", "failed"],
  backlog: ["triaged", "deferred", "cancelled"],
  triaged: ["planning", "deferred", "cancelled"],
  deferred: ["backlog", "cancelled"],
  review: ["verifying", "running", "failed"],
  blocked: ["running", "queued", "cancelled", "failed"],
  analyzing: ["planning", "running", "failed", "cancelled", "paused"],
  planning: ["awaiting_approval", "queued", "failed", "cancelled", "paused"],
  awaiting_approval: ["queued", "planning", "cancelled", "paused", "failed"],
  queued: ["delegating", "running", "cancelled", "paused", "failed"],
  delegating: ["running", "queued", "failed", "cancelled", "paused"],
  running: ["verifying", "completed", "review", "blocked", "awaiting_approval", "failed", "cancelled", "paused"],
  verifying: ["completed", "running", "failed", "cancelled", "paused"],
  paused: ["analyzing", "planning", "awaiting_approval", "queued", "delegating", "running", "verifying", "cancelled", "failed"],
  completed: [], failed: [], cancelled: [],
};
export const TRANSITIONS: Readonly<Record<TaskState, readonly TaskState[]>> = T;
export const canTransition = (from: TaskState, to: TaskState) => T[from].includes(to);

/** Master Orchestration v2.0 dashboard phase, derived from a TaskState. */
export type Phase = "READY" | "IN_PROGRESS" | "BLOCKED" | "REVIEW" | "VERIFICATION" | "COMPLETED" | "FAILED" | "AWAITING_APPROVAL" | "BACKLOG" | "DEFERRED" | "CANCELLED";
const PHASE: Record<TaskState, Phase> = { received: "BACKLOG", backlog: "BACKLOG", triaged: "READY", analyzing: "READY", planning: "READY", queued: "READY", delegating: "IN_PROGRESS", running: "IN_PROGRESS",
  awaiting_approval: "AWAITING_APPROVAL", review: "REVIEW", verifying: "VERIFICATION", completed: "COMPLETED", failed: "FAILED", cancelled: "CANCELLED", paused: "BLOCKED", blocked: "BLOCKED", deferred: "DEFERRED" };
export const phaseOf = (s: TaskState): Phase => PHASE[s];

// ---------- mappings from the existing enums ----------
export const WSTATES = ["waiting", "starting", "working", "needs-you", "blocked", "verifying", "verified", "failed", "merged", "discarded", "paused"] as const;
export const MISSION_STATUSES = ["starting", "running", "needs-you", "done", "stopped", "ready"] as const;
export const PIPELINE_STAGES = ["spec", "building", "reviewing", "fixing", "approving", "approved", "merged", "human", "failed", "stopped"] as const;

/** orchestrator.ts WState. */
export function fromWState(w: (typeof WSTATES)[number]): TaskState {
  return ({ waiting: "queued", starting: "delegating", working: "running", "needs-you": "awaiting_approval", blocked: "paused", verifying: "verifying", verified: "completed", failed: "failed", merged: "completed", discarded: "cancelled", paused: "paused" } as const)[w];
}
/** mission.ts Card.status. */
export function fromMissionStatus(m: (typeof MISSION_STATUSES)[number]): TaskState {
  return ({ starting: "delegating", running: "running", "needs-you": "awaiting_approval", done: "completed", stopped: "cancelled", ready: "received" } as const)[m];
}
/** pipeline.ts Run.stage. */
export function fromPipelineStage(p: (typeof PIPELINE_STAGES)[number]): TaskState {
  return ({ spec: "planning", building: "running", reviewing: "verifying", fixing: "running", approving: "verifying", approved: "completed", merged: "completed", human: "awaiting_approval", failed: "failed", stopped: "cancelled" } as const)[p];
}

/** First dependency cycle in `deps` (id -> ids it depends on) as a closed path [a, b, a], or null. */
export function findCycle(deps: Record<string, string[]>): string[] | null {
  const state: Record<string, 1 | 2> = {}; const path: string[] = [];
  const visit = (n: string): string[] | null => {
    if (state[n] === 2) return null;
    if (state[n] === 1) return [...path.slice(path.indexOf(n)), n];
    state[n] = 1; path.push(n);
    for (const d of deps[n] ?? []) { const c = visit(d); if (c) return c; }
    path.pop(); state[n] = 2; return null;
  };
  for (const n of Object.keys(deps)) { const c = visit(n); if (c) return c; }
  return null;
}

// ---------- orchestrator/pipeline helpers (pure, so they can be tested without tauri) ----------
type Node2 = { id: string; depends_on: string[] };
/** Makes worker ids unique (-2, -3 suffixes; a depends_on on a duplicated id points at its first holder), drops unknown/self
 * dependencies, then drops one edge of every dependency cycle (the last edge of the closed path) until none is left, so a
 * plan can never wait on itself. Returns the dropped cycle edges as "a->b". Mutates `ws`. */
export function fixGraph(ws: Node2[]): string[] {
  const seen = new Set<string>(), first = new Map<string, string>(), ren: string[] = [];
  for (const w of ws) {
    const orig = w.id;
    let id = orig, k = 2;
    while (seen.has(id)) id = `${orig}-${k++}`;
    seen.add(id);
    if (!first.has(orig)) first.set(orig, id);
    ren.push(id); w.id = id;
  }
  for (const w of ws) w.depends_on = [...new Set(w.depends_on.map((x) => first.get(x) ?? x))].filter((x) => seen.has(x) && x !== w.id);
  const dropped: string[] = [];
  for (;;) {
    const c = findCycle(Object.fromEntries(ws.map((w) => [w.id, w.depends_on])));
    if (!c) return dropped;
    const a = c[c.length - 2], b = c[c.length - 1], w = ws.find((x) => x.id === a)!;
    w.depends_on = w.depends_on.filter((x) => x !== b);
    dropped.push(`${a}->${b}`);
  }
}
/** What a waiting worker should do given its dependencies' states; a failed/blocked/discarded dependency wins over "not done yet". */
export function depGate(states: (string | undefined)[]): "ready" | "blocked" | "wait" {
  if (states.some((s) => s === "failed" || s === "blocked" || s === "discarded")) return "blocked";
  return states.every((s) => s === "verified" || s === "merged") ? "ready" : "wait";
}
/** The next model rung up, or undefined at the top or for a model that is not on the ladder (never a downgrade). */
export const nextRung = (ladder: readonly string[], model: string) => { const i = ladder.indexOf(model); return i < 0 ? undefined : ladder[i + 1]; };
/** Clips a diff for a text-only reviewer; a clipped diff carries a marker and must not count as a pass. */
export function clipDiff(diff: string, max: number): { text: string; truncated: boolean } {
  if (diff.length <= max) return { text: diff, truncated: false };
  return { text: `${diff.slice(0, max)}\n[diff truncated: ${diff.length - max} bytes omitted]`, truncated: true };
}
/** True when a clipped diff would go to a text-only (local/NVIDIA) reviewer: no model should be called; a human reviews it. */
export const diffNeedsHuman = (truncated: boolean, models: string[], isLocal: (m: string) => boolean) => truncated && models.some(isLocal);
