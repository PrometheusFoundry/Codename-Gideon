// Pure derivation for the GIDEON agile board. No imports, erasable TS only. Everything shown is derived from a plain snapshot
// that command.ts builds from existing app data; the only new state is the small backlog.
export type Col = "backlog" | "progress" | "needs" | "review" | "done";
export const COLS: { id: Col; title: string }[] = [
  { id: "backlog", title: "Backlog" }, { id: "progress", title: "In progress" }, { id: "needs", title: "Needs you" },
  { id: "review", title: "In review" }, { id: "done", title: "Done" },
];
export type Source = "Backlog" | "Mission" | "Worker" | "Pipeline" | "Log";

export interface BacklogIn { id: string; title: string; notes: string; project: string; assignee: string; priority: string; status: "backlog" | "sent" | "done"; createdAt: number; sentAt?: number; missionNode?: string }
export interface NodeIn { id: string; kind: "mission" | "console" | "worker"; title: string; project: string; status: "working" | "needs" | "idle" | "exited"; agent: string; model: string; at: number; workerState?: string }
export interface PipeIn { id: string; title: string; project: string; stage: string; at: number; model?: string }
export interface OutcomeIn { at: number; kind: string; role: string; model: string; verdict: string; tokens?: number; mission?: string; note?: string; project: string }
export interface Input { now: number; sessionStart?: number; backlog: BacklogIn[]; nodes: NodeIn[]; pipelines: PipeIn[]; outcomes: OutcomeIn[] }

export interface Card {
  id: string; col: Col; source: Source; title: string; agent: string; model: string; project: string; at: number;
  fail?: boolean; nodeId?: string; backlogId?: string; priority?: string; notes?: string; draggable: boolean; detail?: string;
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
    cards.push({ id: "b:" + b.id, col, source: "Backlog", title: b.title, agent: b.assignee || "auto", model: mn?.model ?? "", project: b.project, at: b.sentAt ?? b.createdAt,
      backlogId: b.id, nodeId: b.missionNode, priority: b.priority, notes: b.notes, draggable: col === "backlog" || col === "done" || col === "progress" });
  }
  for (const n of inp.nodes) {
    if (hidden.has(n.id)) continue;
    let col: Col | undefined, fail = false;
    if (n.kind === "worker") {
      if (n.workerState === "done") col = "done"; else if (n.workerState === "asked") col = "needs";
      else if (n.status === "exited") { col = "done"; fail = true; } else if (n.status === "needs") col = "needs"; else if (n.status === "working") col = "progress";
    } else if (n.status === "working") col = "progress";
    else if (n.status === "needs") col = "needs";
    else if (n.status === "exited") { col = "done"; fail = true; }
    if (!col) continue;
    cards.push({ id: "n:" + n.id, col, source: n.kind === "mission" ? "Mission" : "Worker", title: n.title, agent: n.agent, model: n.model, project: n.project, at: n.at, fail, nodeId: n.id, draggable: false });
  }
  for (const p of inp.pipelines) {
    const col = PIPE_COL[p.stage];
    if (!col) continue;
    cards.push({ id: "p:" + p.id, col, source: "Pipeline", title: p.title, agent: "Pipeline", model: p.model ?? "", project: p.project, at: p.at, fail: p.stage === "failed" || p.stage === "stopped", nodeId: p.id, detail: PIPE_LABEL[p.stage], draggable: false });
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
