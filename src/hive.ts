import { shortModel, type Card, type ExecState } from "./agile.ts";
import { PERSONAS, personaFor, personaModel } from "./personas.ts";

// Workflow page model: a honeycomb of agents per project, and an auto-generated node flow (Langflow style).
// Pure functions over Agile cards so the page shows exactly what the Agile board knows, nothing invented.

export type CellState = "waiting" | "running" | "failed" | "queued" | "done" | "idle";
export interface Cell { key: string /* persona id */; name: string; title: string; role: "hub" | "seat"; model: string; state: CellState; task: string; jobs: number; cardId?: string; at: number; q: number; r: number }
export interface Hive { project: string; cells: Cell[]; active: number; waiting: number }
export interface FlowNode { id: string; layer: number; kind: "task" | "router" | "agent" | "verify" | "outcome"; label: string; sub: string; state: CellState; cardId?: string; who?: string /* persona id */; x: number; y: number }
export interface Flow { nodes: FlowNode[]; edges: { from: string; to: string; live: boolean }[]; width: number; height: number }

export const RECENT = 2 * 3600000;
const RANK: Record<CellState, number> = { waiting: 5, running: 4, failed: 3, queued: 2, done: 1, idle: 0 };
const EXEC: Record<ExecState, CellState> = { running: "running", queued: "queued", waiting: "waiting", completed: "done", failed: "failed", cancelled: "done", exited: "done" };
const STAGE: Record<string, CellState> = { done: "done", running: "running", waiting: "queued", pending: "idle", failed: "failed" };
const STAGE_NAME: Record<string, string> = { spec: "Spec", builder: "Builder", security: "Security", ux: "UX", ui: "UI", code: "Code review", approver: "Approver" };
export const isLive = (s: CellState) => s === "running" || s === "waiting" || s === "queued";

/** Axial hex coordinates in a spiral: centre, then ring 1 (6 cells), ring 2 (12), ... Stable, so an agent keeps its seat. */
export function spiral(n: number): [number, number][] {
  const out: [number, number][] = [[0, 0]], dir: [number, number][] = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  for (let k = 1; out.length < n; k++) {
    let q = -k, r = k;
    for (let s = 0; s < 6; s++) for (let j = 0; j < k; j++) { out.push([q, r]); q += dir[s][0]; r += dir[s][1]; }
  }
  return out.slice(0, n);
}
/** Pointy-top hex centre in pixels for axial (q, r) and circumradius `size`. */
export const hexXY = (q: number, r: number, size: number) => ({ x: size * Math.sqrt(3) * (q + r / 2), y: size * 1.5 * r });

/** Cards that matter to the hive: everything live, plus anything finished in the last 2 hours. Backlog and log rows are left out. */
export const hiveCards = (cards: Card[], now: number) => cards.filter((c) => c.exec && c.source !== "Log" && c.col !== "backlog" && (c.col !== "done" || now - c.at < RECENT));

export function deriveHives(cards: Card[], projects: string[], roster: Record<string, { model: string }>, now: number): Hive[] {
  const live = hiveCards(cards, now), names = [...new Set([...projects, ...live.map((c) => c.project)].filter(Boolean))];
  const hives = names.map((project) => {
    // Every project seats the same eighteen personas, GIDEON in the centre, so each agent keeps its place across hives.
    const order: Cell[] = PERSONAS.map((p, i) => ({ key: p.id, name: p.name, title: p.title, role: i ? "seat" : "hub", model: personaModel(p, roster), state: "idle", task: "", jobs: 0, at: 0, q: 0, r: 0 }));
    const by = new Map(order.map((c) => [c.key, c])), seat = (name: string) => by.get(personaFor(name).id)!;
    const put = (c: Cell, state: CellState, task: string, model: string, card: Card, at: number) => {
      if (state !== "idle") c.jobs++;
      if (RANK[state] > RANK[c.state] || (RANK[state] === RANK[c.state] && at > c.at)) { c.state = state; c.task = task; c.cardId = card.id; c.at = at; if (model) c.model = model; }
    };
    for (const c of live.filter((x) => x.project === project)) {
      const e = c.exec!, st = EXEC[e.state];
      if (e.kind === "mission" || (e.kind === "sent" && e.agent === "GIDEON")) {
        put(by.get("gideon")!, st, c.title, e.model, c, c.at);
        for (const s of e.subs) put(seat(s.type), s.status === "running" && st !== "done" ? "running" : "done", s.description || c.title, s.model, c, s.endedAt ?? s.startedAt ?? c.at);
      } else if (e.kind === "pipeline") {
        for (const s of e.stages) put(seat(STAGE_NAME[s.key] ?? s.label), STAGE[s.state] ?? "idle", `${STAGE_NAME[s.key] ?? s.label}: ${c.title}`, s.model, c, c.at);
      } else put(seat(e.agent || c.agent), st, c.title, e.model || c.model, c, c.at);
    }
    const hub = order[0], rest = order.slice(1);
    spiral(order.length).forEach(([q, r], i) => { order[i].q = q; order[i].r = r; });
    // The hub mirrors its busiest agent when GIDEON itself is idle (Claude threads, consoles, pipelines run without a Mission).
    const top = rest.filter((c) => isLive(c.state)).sort((a, b) => RANK[b.state] - RANK[a.state])[0];
    if (top && RANK[top.state] > RANK[hub.state]) hub.state = top.state;
    return { project, cells: order, active: rest.filter((c) => isLive(c.state)).length || (isLive(hub.state) ? 1 : 0), waiting: rest.filter((c) => c.state === "waiting").length || (hub.state === "waiting" ? 1 : 0) };
  });
  return hives.sort((a, b) => b.waiting - a.waiting || b.active - a.active || a.project.localeCompare(b.project));
}

export const NODE_W = 116, NODE_H = 54; // compact: nine layers fit a 1440px window without sideways scrolling
const GAP_X = 12, GAP_Y = 14, PAD = 8;

/** Auto-built flow for one project, in the Master Orchestration v2.0 request-to-task order (Part 6): task → GIDEON → TRANSCRIBER → SAFO → DISPATCH
 * → specialists → verify → SCRIBE → outcome. Rebuilt on every refresh from live state; a step that has not run stays idle, nothing is invented. */
export function deriveFlow(h: Hive, cards: Card[], now: number): Flow {
  const live = hiveCards(cards, now).filter((c) => c.project === h.project);
  const hub = h.cells.find((c) => c.role === "hub")!, nodes: FlowNode[] = [];
  const add = (n: Omit<FlowNode, "x" | "y">) => { nodes.push({ ...n, x: 0, y: 0 }); return n.id; };
  const tasks = [...live].sort((a, b) => RANK[EXEC[b.exec!.state]] - RANK[EXEC[a.exec!.state]] || b.at - a.at).slice(0, 4);
  if (tasks.length) tasks.forEach((c, i) => add({ id: "t" + i, layer: 0, kind: "task", label: c.title, sub: c.source === "Claude" ? "Claude thread" : c.source, state: EXEC[c.exec!.state], cardId: c.id }));
  else add({ id: "t0", layer: 0, kind: "task", label: "No active task", sub: "Run one from Overview", state: "idle" });
  add({ id: "router", layer: 1, kind: "router", label: "GIDEON", sub: `Orchestrator · ${shortModel(hub.model)}`, state: hub.state, cardId: hub.cardId, who: "gideon" });
  const step = (key: string, layer: number, what: string) => { const c = h.cells.find((x) => x.key === key)!; add({ id: key, layer, kind: "agent", label: c.name, sub: c.task || what, state: c.state, cardId: c.cardId, who: key }); };
  step("transcriber", 2, "Structures requirements"); step("safo", 3, "Registers the task"); step("dispatch", 4, "Picks agent and model");
  const verifyKeys = new Set(["sentinel", "critic", "aegis"]), stepKeys = new Set(["transcriber", "safo", "dispatch", "scribe"]);
  const workers = h.cells.filter((c) => c.role !== "hub" && !verifyKeys.has(c.key) && !stepKeys.has(c.key));
  const busy = workers.filter((c) => c.state !== "idle").sort((a, b) => RANK[b.state] - RANK[a.state] || b.at - a.at).slice(0, 6);
  for (const c of busy.length ? busy : workers.filter((c) => ["atlas", "forge", "oracle"].includes(c.key)))
    add({ id: "a:" + c.key, layer: 5, kind: "agent", label: c.name, sub: `${c.task ? c.task : c.title}${c.model ? " · " + shortModel(c.model) : ""}`, state: c.state, cardId: c.cardId, who: c.key });
  const checks = h.cells.filter((c) => verifyKeys.has(c.key)), ck = checks.filter((c) => c.state !== "idle").sort((a, b) => RANK[b.state] - RANK[a.state]);
  const vs: CellState = ck[0]?.state ?? "idle";
  add({ id: "verify", layer: 6, kind: "verify", label: "Verify", sub: (ck.length ? ck : checks).map((c) => c.name).join(" · "), state: vs, cardId: ck[0]?.cardId, who: (ck[0] ?? checks.find((c) => c.key === "critic"))?.key });
  const anyWait = live.some((c) => c.exec!.state === "waiting"), anyFail = live.some((c) => c.fail), anyDone = live.some((c) => c.col === "done");
  const os: CellState = anyWait ? "waiting" : anyFail ? "failed" : anyDone ? "done" : "idle";
  step("scribe", 7, "Writes back to Obsidian");
  add({ id: "out", layer: 8, kind: "outcome", label: anyWait ? "Needs you" : anyFail ? "Failed" : anyDone ? "Delivered" : "Outcome", sub: anyDone ? `${live.filter((c) => c.col === "done").length} finished in 2 h` : "Nothing delivered yet", state: os });

  const layers = Array.from({ length: 9 }, (_, l) => nodes.filter((n) => n.layer === l)), tallest = Math.max(...layers.map((l) => l.length));
  const height = PAD * 2 + tallest * NODE_H + (tallest - 1) * GAP_Y;
  layers.forEach((l, li) => { const h0 = l.length * NODE_H + (l.length - 1) * GAP_Y; l.forEach((n, i) => { n.x = PAD + li * (NODE_W + GAP_X); n.y = (height - h0) / 2 + i * (NODE_H + GAP_Y); }); });
  const edges: Flow["edges"] = [];
  // GIDEON often delegates straight to a specialist, so the path lights through idle steps; only each node's own state says what really ran.
  const reach = Math.max(-1, ...nodes.filter((n) => isLive(n.state)).map((n) => n.layer));
  for (let l = 0; l < layers.length - 1; l++) for (const a of layers[l]) for (const b of layers[l + 1]) edges.push({ from: a.id, to: b.id, live: l < reach });
  return { nodes, edges, width: PAD * 2 + layers.length * NODE_W + (layers.length - 1) * GAP_X, height };
}

/** The flow as a Langflow JSON file (notes laid out like the graph). It imports as a visual map; it is not a runnable Langflow pipeline. */
export function toLangflow(project: string, f: Flow, now: number) {
  const dot: Record<CellState, string> = { waiting: "amber", running: "emerald", failed: "rose", queued: "blue", done: "neutral", idle: "neutral" };
  const next = (id: string) => f.edges.filter((e) => e.from === id).map((e) => f.nodes.find((n) => n.id === e.to)!.label);
  const nodes = f.nodes.map((n) => ({
    id: `note-${n.id.replace(/[^a-z0-9]/gi, "-")}`, type: "noteNode", position: { x: n.x * 1.6, y: n.y * 2.2 }, width: 260, height: 120,
    data: { id: `note-${n.id.replace(/[^a-z0-9]/gi, "-")}`, type: "note", node: { display_name: "", template: { backgroundColor: dot[n.state] },
      description: `### ${n.label}\n${n.sub}\n\nState: ${n.state}${next(n.id).length ? `\n\nNext: ${[...new Set(next(n.id))].join(", ")}` : ""}` } },
  }));
  return { name: `Gideon · ${project}`, description: `Auto-generated by Gideon on ${new Date(now).toISOString()} from the live Agile state.`, is_component: false, data: { nodes, edges: [], viewport: { x: 0, y: 0, zoom: 0.8 } } };
}

export interface CrewMember { id: string; state: CellState; task: string; model: string; project: string; cardId?: string; jobs: number; at: number; record?: { health: string; runs: number; failed: number }; tasks: { project: string; task: string; state: CellState; cardId?: string }[] }
/** One entry per persona across the given hives (or one project): its most urgent state, that job's task, model and card, and every live job. */
export function crewView(hives: Hive[], only = "", record: Record<string, { health: string; runs: number; failed: number }> = {}): Record<string, CrewMember> {
  const out: Record<string, CrewMember> = {};
  for (const h of hives) {
    if (only && h.project !== only) continue;
    for (const c of h.cells) {
      const m = (out[c.key] ??= { id: c.key, state: "idle", task: "", model: c.model, project: "", jobs: 0, at: 0, tasks: [] });
      m.jobs += c.jobs;
      if (c.state !== "idle") m.tasks.push({ project: h.project, task: c.task, state: c.state, cardId: c.cardId });
      if (RANK[c.state] > RANK[m.state] || (RANK[c.state] === RANK[m.state] && c.at > m.at)) Object.assign(m, { state: c.state, task: c.task, model: c.model || m.model, project: c.state === "idle" ? "" : h.project, cardId: c.cardId, at: c.at });
    }
  }
  for (const m of Object.values(out)) { m.record = record[m.id]; m.tasks.sort((a, b) => RANK[b.state] - RANK[a.state]); }
  return out;
}
