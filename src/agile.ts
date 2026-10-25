// Pure derivation for the GIDEON agile board. No imports, erasable TS only. Everything shown is derived from a plain snapshot
// that command.ts builds from existing app data; the only new state is the small backlog.
export type Col = "backlog" | "progress" | "needs" | "review" | "done";
export const COLS: { id: Col; title: string }[] = [
  { id: "backlog", title: "Backlog" }, { id: "progress", title: "In progress" }, { id: "needs", title: "Needs you" },
  { id: "review", title: "In review" }, { id: "done", title: "Done" },
];
export type Source = "Backlog" | "Mission" | "Worker" | "Pipeline" | "Log";

export interface BacklogIn { id: string; title: string; notes: string; project: string; assignee: string; priority: string; status: "backlog" | "sent" | "done"; createdAt: number; sentAt?: number; missionNode?: string }
export interface SubIn { type: string; model: string; description: string; status: "running" | "done"; startedAt: number; endedAt?: number; tools: Record<string, number>; result?: string; tokens?: number }
export interface NodeIn { id: string; kind: "mission" | "console" | "worker"; title: string; project: string; status: "working" | "needs" | "idle" | "exited"; agent: string; model: string; at: number; workerState?: string;
  queued?: boolean; startedAt?: number; endedAt?: number; tokens?: number; subs?: SubIn[]; tools?: Record<string, number>; result?: string; stoppable?: boolean; description?: string }
export interface PipeIn { id: string; title: string; project: string; stage: string; at: number; model?: string; models?: Record<string, string>; log?: { at: number; text: string }[];
  verdicts?: Record<string, string>; approver?: string; startedAt?: number }
export interface OutcomeIn { at: number; kind: string; role: string; model: string; verdict: string; tokens?: number; mission?: string; note?: string; project: string }
export interface Input { now: number; sessionStart?: number; backlog: BacklogIn[]; nodes: NodeIn[]; pipelines: PipeIn[]; outcomes: OutcomeIn[] }

export interface Card {
  id: string; col: Col; source: Source; title: string; agent: string; model: string; project: string; at: number;
  fail?: boolean; nodeId?: string; backlogId?: string; priority?: string; notes?: string; draggable: boolean; detail?: string;
  exec?: Exec; owner?: string; sent?: boolean;
}

const PIPE_COL: Record<string, Col> = { spec: "progress", building: "progress", fixing: "progress", reviewing: "review", approving: "review", human: "needs", approved: "needs", merged: "done", failed: "done", stopped: "done" };
const PIPE_LABEL: Record<string, string> = { spec: "Writing the spec", building: "Building", fixing: "Fixing review findings", reviewing: "Reviews running", approving: "Approver running", human: "Needs human review", approved: "Approved, ready to merge", merged: "Merged", failed: "Failed", stopped: "Stopped" };
export const isFail = (v: string) => /fail|changes|reject|block|error|stopped/i.test(v);
export const isPass = (v: string) => /pass|approve|ok|merged|success|done/i.test(v) && !isFail(v);

/** Parse gideon-outcomes.jsonl text. Blank, invalid or non-object lines are skipped; never throws. */
export function parseOutcomes(text: string, project: string): OutcomeIn[] {
  const out: OutcomeIn[] = [];
  for (const line of String(text ?? "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line);
      if (!r || typeof r !== "object" || Array.isArray(r)) continue;
      const at = typeof r.ts === "string" ? Date.parse(r.ts) : NaN;
      if (!Number.isFinite(at)) continue;
      const s = (v: unknown) => (typeof v === "string" ? v : "");
      out.push({ at, kind: s(r.kind), role: s(r.role), model: s(r.model), verdict: s(r.verdict), mission: s(r.mission) || undefined, note: s(r.note) || undefined, project,
        tokens: typeof r.tokens === "number" && Number.isFinite(r.tokens) && r.tokens >= 0 ? r.tokens : undefined });
    } catch { /* tolerate a bad line */ }
  }
  return out;
}

// ----- agent execution state (separate from the task column) -----
export type ExecState = "running" | "queued" | "waiting" | "completed" | "failed" | "cancelled" | "exited";
export const EXEC_LABEL: Record<ExecState, string> = { running: "Running", queued: "Queued", waiting: "Waiting for input", completed: "Completed", failed: "Failed", cancelled: "Cancelled", exited: "Exited" };
export interface Stage { key: string; label: string; model: string; state: "done" | "running" | "waiting" | "pending" | "failed"; verdict?: string }
export interface Exec {
  agent: string; model: string; models: string[]; state: ExecState; activity: string; startedAt?: number; endedAt?: number; agents: string[]; running: number; done: number;
  progress?: { pct: number; label: string }; subs: SubIn[]; stages: Stage[]; stoppable: boolean; tokens?: number; kind: "mission" | "worker" | "console" | "pipeline" | "sent";
}

/** Short display name for a model id: no vendor prefix, no claude- prefix, no MoE size suffix. */
export const shortModel = (id: string) => String(id ?? "").replace(/^(nv|local):/, "").replace(/^[^/]+\//, "").replace(/^claude-/, "").replace(/-\d+b-a\d+b$/i, "");
const trunc = (t: string, n: number) => { t = String(t ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
export function toolSummary(tools?: Record<string, number>) {
  const e = Object.entries(tools ?? {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]), total = e.reduce((n, [, v]) => n + v, 0);
  return total ? `${total} tool call${total === 1 ? "" : "s"} · ${e.slice(0, 3).map(([k, v]) => `${k} ${v}`).join(", ")}` : "No tool calls yet";
}
const uniq = (l: string[]) => [...new Set(l.filter(Boolean))];
const PIPE_STATE: Record<string, ExecState> = { spec: "running", building: "running", fixing: "running", reviewing: "running", approving: "running", human: "waiting", approved: "waiting", merged: "completed", failed: "failed", stopped: "cancelled" };
const PIPE_IDX: Record<string, number> = { spec: 0, building: 1, fixing: 1, reviewing: 2, approving: 3, human: 3, approved: 4, merged: 5 };
const PIPE_STEPS = ["Spec", "Build", "Review", "Approve", "Merge"];
/** Progress through the fixed pipeline sequence; unknown for failed or stopped runs. */
export function pipeProgress(stage: string) {
  const i = PIPE_IDX[stage];
  return i === undefined ? undefined : { pct: Math.round((i / PIPE_STEPS.length) * 100), label: i >= PIPE_STEPS.length ? "Merged" : `${PIPE_LABEL[stage] ?? stage} (step ${Math.min(i + 1, PIPE_STEPS.length)} of ${PIPE_STEPS.length})` };
}
const STAGES: [string, string, string][] = [["spec", "Spec writer", "Spec"], ["builder", "Builder", "Builder"], ["security", "Security review", "Security"], ["ux", "UX review", "UX"], ["ui", "UI design review", "UI"], ["code", "Code review", "Code"], ["approver", "Approver", "Approver"]];
export function pipeStages(p: PipeIn): Stage[] {
  const pos = (k: string) => (k === "spec" ? 0 : k === "builder" ? 1 : k === "approver" ? 3 : 2), cur = PIPE_IDX[p.stage] === undefined ? -1 : Math.min(PIPE_IDX[p.stage], 3), done = p.stage === "merged" || p.stage === "approved";
  return STAGES.map(([key, label]) => {
    const v = p.verdicts?.[key] ?? (key === "approver" ? p.approver : undefined), i = pos(key);
    let state: Stage["state"] = cur < 0 ? (v ? "done" : "pending") : done || i < cur ? "done" : i > cur ? "waiting" : "running";
    if (key === "approver" && p.stage === "human") state = "waiting";
    if (state === "running" && (p.stage === "failed" || p.stage === "stopped")) state = "failed";
    return { key, label, model: p.models?.[key] ?? "", state, verdict: v };
  });
}
export function execForPipe(p: PipeIn): Exec {
  const stages = pipeStages(p), state = PIPE_STATE[p.stage] ?? "running", last = p.log?.length ? p.log[p.log.length - 1].text : "";
  const live = stages.filter((s) => s.state !== "pending" && s.state !== "waiting");
  const startedAt = p.startedAt ?? p.log?.[0]?.at;
  return { kind: "pipeline", agent: "Review pipeline", model: p.models?.builder ?? p.model ?? "", models: uniq(stages.map((s) => s.model)), state, activity: last ? trunc(last, 80) : (PIPE_LABEL[p.stage] ?? p.stage),
    startedAt, endedAt: state === "running" || state === "waiting" ? undefined : p.at || undefined, agents: live.map((s) => STAGES.find((x) => x[0] === s.key)![2]), running: stages.filter((s) => s.state === "running").length, done: stages.filter((s) => s.state === "done").length,
    progress: pipeProgress(p.stage) ? { ...pipeProgress(p.stage)! } : undefined, subs: [], stages, stoppable: false };
}
export function nodeState(n: NodeIn): ExecState {
  if (n.kind === "mission") return n.status === "needs" ? "waiting" : n.status === "exited" ? "cancelled" : n.status === "working" ? (n.queued ? "queued" : "running") : "completed";
  if (n.workerState === "done") return "completed";
  if (n.workerState === "asked" || n.status === "needs") return "waiting";
  return n.status === "working" ? "running" : n.status === "exited" ? "exited" : "completed";
}
export function execForNode(n: NodeIn): Exec {
  const state = nodeState(n), subs = n.subs ?? [];
  let activity = "";
  if (n.kind === "mission") activity = state === "waiting" ? "Permission prompt waiting" : state === "queued" ? "Starting" : state === "running" ? (subs.find((s) => s.status === "running")?.description ? trunc(subs.find((s) => s.status === "running")!.description, 80) : "Orchestrating") : "";
  else if (n.kind === "worker") activity = toolSummary(n.tools);
  else activity = state === "running" ? "Working in its terminal" : state === "waiting" ? "Waiting for you in its terminal" : state === "exited" ? "Process exited" : "";
  return { kind: n.kind, agent: n.agent, model: n.model, models: uniq([n.model, ...subs.map((s) => s.model)]), state, activity, startedAt: n.startedAt, endedAt: n.endedAt, agents: uniq(subs.map((s) => s.type)),
    running: subs.filter((s) => s.status === "running").length, done: subs.filter((s) => s.status === "done").length, subs, stages: [], stoppable: !!n.stoppable, tokens: n.tokens };
}
export const elapsed = (e: Exec | undefined, now: number) => (e?.startedAt ? fmtAge((e.endedAt ?? now) - e.startedAt) : "--:--");
/** "Agents: N running · N waiting · N failed" (+ queued when > 0). */
export function agentSummary(cards: Card[]) {
  const c = (s: ExecState) => cards.filter((x) => x.exec?.state === s).length;
  return `Agents: ${c("running")} running · ${c("waiting")} waiting · ${c("failed")} failed` + (c("queued") ? ` · ${c("queued")} queued` : "") + (c("exited") ? ` · ${c("exited")} exited` : "");
}

export function deriveBoard(inp: Input): { id: Col; title: string; cards: Card[] }[] {
  const cards: Card[] = [];
  const nodeById = new Map(inp.nodes.map((n) => [n.id, n]));
  const hidden = new Set<string>(); // mission nodes already represented by a sent backlog card
  for (const b of inp.backlog) {
    const mn = b.missionNode ? nodeById.get(b.missionNode) : undefined;
    let col: Col = b.status === "backlog" ? "backlog" : b.status === "done" ? "done" : "progress";
    if (b.status === "sent" && b.missionNode) hidden.add(b.missionNode);
    if (b.status === "sent" && mn && b.sentAt !== undefined) {
      if (mn.status === "needs") col = "needs";
      else if (mn.status === "idle" && mn.at > b.sentAt) col = "done";
    }
    let exec: Exec | undefined;
    if (b.status === "sent") {
      if (mn) { exec = execForNode(mn); exec.startedAt = b.sentAt; exec.endedAt = exec.state === "completed" ? mn.at : undefined; }
      else exec = { kind: "sent", agent: b.assignee && b.assignee !== "auto" ? b.assignee : "GIDEON", model: "", models: [], state: "queued", activity: "Sent; no Mission node found", startedAt: b.sentAt, agents: [], running: 0, done: 0, subs: [], stages: [], stoppable: false };
    }
    cards.push({ id: "b:" + b.id, col, source: "Backlog", title: b.title, agent: b.assignee || "auto", model: mn?.model ?? "", project: b.project, at: b.sentAt ?? b.createdAt,
      backlogId: b.id, nodeId: b.missionNode, priority: b.priority, notes: b.notes, draggable: col === "backlog" || col === "done" || col === "progress", exec, owner: b.status === "backlog" ? "You" : undefined, sent: b.sentAt !== undefined });
  }
  for (const n of inp.nodes) {
    if (hidden.has(n.id)) continue;
    let col: Col | undefined, fail = false;
    if (n.kind === "worker") {
      if (n.workerState === "done") col = "done"; else if (n.workerState === "asked") col = "needs";
      else if (n.status === "exited") col = "done"; else if (n.status === "needs") col = "needs"; else if (n.status === "working") col = "progress";
    } else if (n.status === "working") col = "progress";
    else if (n.status === "needs") col = "needs";
    else if (n.status === "exited") col = "done";
    if (!col) continue;
    cards.push({ id: "n:" + n.id, col, source: n.kind === "mission" ? "Mission" : "Worker", title: n.title, agent: n.agent, model: n.model, project: n.project, at: n.at, fail, nodeId: n.id, draggable: false, exec: execForNode(n) });
  }
  for (const p of inp.pipelines) {
    const col = PIPE_COL[p.stage];
    if (!col) continue;
    cards.push({ id: "p:" + p.id, col, source: "Pipeline", title: p.title, agent: "Pipeline", model: p.model ?? "", project: p.project, at: p.at, fail: p.stage === "failed" || p.stage === "stopped", nodeId: p.id, detail: PIPE_LABEL[p.stage], draggable: false, exec: execForPipe(p) });
  }
  const logs = [...inp.outcomes].sort((a, b) => b.at - a.at).slice(0, 40);
  logs.forEach((o, i) => cards.push({ id: `l:${i}:${o.at}`, col: "done", source: "Log", title: o.note || [o.kind, o.role].filter(Boolean).join(" · ") || "Outcome", agent: o.role || o.kind, model: o.model, project: o.project, at: o.at,
    fail: isFail(o.verdict), detail: o.verdict || undefined, draggable: false }));
  const prio = (c: Card) => (c.priority ?? "P2");
  return COLS.map((c) => ({ ...c, cards: cards.filter((x) => x.col === c.id).sort((a, b) => c.id === "backlog" ? prio(a).localeCompare(prio(b)) || a.at - b.at : b.at - a.at) }));
}

export function metrics(inp: Input, cols = deriveBoard(inp)) {
  const get = (c: Col) => cols.find((x) => x.id === c)!.cards;
  const reviews = inp.outcomes.filter((o) => o.kind === "review" || o.kind === "approver").filter((o) => isPass(o.verdict) || isFail(o.verdict));
  const tok = inp.outcomes.filter((o) => typeof o.tokens === "number");
  const s = inp.sessionStart;
  return {
    wip: get("progress").length + get("review").length,
    needs: get("needs").length,
    doneInSession: s ? get("done").filter((c) => c.at >= s && !c.fail).length : null as number | null,
    reviewPass: reviews.length ? `${Math.round((reviews.filter((o) => isPass(o.verdict)).length / reviews.length) * 100)}% (${reviews.length})` : "No reviews yet",
    tokens: tok.length ? tok.reduce((a, o) => a + (o.tokens ?? 0), 0) : null as number | null,
  };
}

/** Elapsed time as HH:MM (24 h, zero padded); days beyond 99 h collapse to "Nd". */
export function fmtAge(ms: number) {
  if (!Number.isFinite(ms) || ms < 0) return "--:--";
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60);
  if (h > 99) return `${Math.floor(h / 24)}d`;
  return `${String(h).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
