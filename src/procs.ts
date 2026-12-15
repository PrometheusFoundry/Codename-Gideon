// Processes page (the "task manager"): one row per live agent process, built from board state and the live console map.
// Pure: no DOM and no Tauri, so tests/procs.test.ts can run it under Node.

export type ProcKind = "console" | "GIDEON" | "worker" | "sub-agent";
export type ProcStatus = "working" | "needs" | "idle" | "stopped";
export interface Proc {
  id: string; name: string; project: string; kind: ProcKind; model: string; status: ProcStatus;
  started: number /* Date.now() when it began; 0 = unknown */; last: number /* Date.now() of its last activity; 0 = unknown */;
  go: string /* node to open */; stop?: string /* console to kill; none for a sub-agent, which lives inside its mission */;
}
export interface ProcBoard { cwd: string; nodes: { id: string; kind: string; title: string; data?: any }[] }
/** The live console map of main.ts; `last` is a performance.now() stamp, `started` a Date.now() stamp. */
export type ProcLive = Map<string, { status: string; last: number; running: boolean; started?: number }>;

const RANK: Record<ProcStatus, number> = { needs: 0, working: 1, idle: 2, stopped: 3 };

export function buildProcs(boards: ProcBoard[], live: ProcLive, project: (cwd: string) => string, now: number, perfNow: number): Proc[] {
  const out: Proc[] = [];
  const masters = new Set(boards.flatMap((b) => b.nodes).map((n) => (n.kind === "mission" && n.data?.current ? n.data.current.masterId : undefined)).filter(Boolean));
  const liveBoards = new Set(boards.filter((b) => b.nodes.some((m) => m.kind === "mission" && ["starting", "running", "needs-you"].includes(m.data?.current?.status))));
  for (const b of boards) for (const n of b.nodes) {
    const p = project(b.cwd), L = live.get(n.id);
    // A sub-agent counts as working only while a mission on its board is live: a killed mission leaves its cards "working" for ever.
    const missionLive = liveBoards.has(b);
    if (n.kind === "mission" && n.data?.current) {
      const c = n.data.current, s = c.status as string;
      out.push({ id: n.id, name: String(c.task || c.summary || n.title).slice(0, 120), project: p, kind: "GIDEON", model: String(c.model ?? ""),
        status: s === "needs-you" ? "needs" : s === "starting" || s === "running" ? "working" : "stopped", started: c.startedAt ?? 0,
        last: Math.max(c.endedAt ?? 0, c.sentAt ?? 0, c.startedAt ?? 0), go: n.id, stop: s === "done" || s === "stopped" ? undefined : c.masterId });
    } else if (n.kind === "subagent" && n.data) {
      const s = n.data;
      out.push({ id: n.id, name: String(s.description || "(no brief)").slice(0, 120), project: p, kind: "sub-agent", model: String(s.model ?? ""),
        status: s.status === "done" || !missionLive ? "stopped" : "working", started: s.startedAt ?? 0, last: s.endedAt ?? s.startedAt ?? 0, go: n.id });
    } else if (n.kind === "console" && L && (L.running || L.status === "exited") && !masters.has(n.id)) {
      const status: ProcStatus = L.status === "exited" ? "stopped" : L.status === "working" ? "working" : L.status === "needs" ? "needs" : "idle";
      out.push({ id: n.id, name: n.title, project: p, kind: n.data?.worker ? "worker" : "console", model: "", status,
        started: L.started ?? 0, last: L.last > 0 ? now - (perfNow - L.last) : 0, go: n.id, stop: L.running ? n.id : undefined });
    }
  }
  return out.sort((a, b) => RANK[a.status] - RANK[b.status] || b.last - a.last);
}

/** "running" hides stopped and finished rows; "all" keeps them. */
export const filterProcs = (l: Proc[], f: "running" | "all") => (f === "all" ? l : l.filter((x) => x.status !== "stopped"));
export const runningCount = (l: Proc[]) => filterProcs(l, "running").length;
