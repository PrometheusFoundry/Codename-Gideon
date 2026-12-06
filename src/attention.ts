// Attention order for the console switcher, after Orca's smart sort (stablyai/orca, MIT):
// needs you first, then anything with unread news, then working, then idle, then the rest.
// Within a rank, the most recent status change wins.

export interface AttnEntry { status: string; unread: number; changed: number }

const RANK: Record<string, number> = { needs: 0, working: 2, idle: 3, exited: 4, stopped: 5 };

export function attentionRank(e: AttnEntry): number {
  if (e.status === "needs") return 0;
  if (e.unread > 0) return 1;
  return RANK[e.status] ?? 5;
}

export const byAttention = (a: AttnEntry, b: AttnEntry) => attentionRank(a) - attentionRank(b) || b.changed - a.changed;

// Crew strip on an orchestrator (Orca's crew panel): each worker falls in one group.
// A finished task that failed is a failure, not a quiet finish; a question is "needs you".
export type CrewGroup = "needs" | "working" | "idle" | "failed";
export function crewGroup(status: string, workerState?: string): CrewGroup {
  if (workerState === "failed" || (status === "exited" && workerState !== "done")) return "failed";
  if (status === "needs" || workerState === "asked") return "needs";
  if (status === "working") return "working";
  return "idle";
}

// Unified "Needs you" inbox. Pure model; the UI feeds it items and keeps the dismissed map.
export type InboxKind = "approval" | "question" | "blocked" | "stalled" | "failed" | "budget";
export interface InboxItem {
  id: string; kind: InboxKind; source: { id: string; label: string };
  title: string; detail: string; at: number; actions?: { id: string; label: string }[];
}

// Needs-you kinds first, then the rest.
const KIND_RANK: Record<InboxKind, number> = { approval: 0, question: 1, blocked: 2, failed: 3, stalled: 4, budget: 5 };

/** Dedupe by id (newest wins), hide items dismissed at or after their last change, sort needs-you first then newest. */
export function buildInbox(items: InboxItem[], dismissed: Record<string, number> = {}): InboxItem[] {
  const byId = new Map<string, InboxItem>();
  for (const i of items) { const o = byId.get(i.id); if (!o || i.at > o.at) byId.set(i.id, i); }
  return [...byId.values()]
    .filter((i) => !(i.id in dismissed) || i.at > dismissed[i.id])
    .sort((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind] || b.at - a.at);
}

/** A console's or worker's state as an inbox kind, or undefined when it needs nothing from you. */
export function inboxKind(group: CrewGroup, workerState?: string): InboxKind | undefined {
  return group === "failed" ? "failed" : group === "needs" ? (workerState === "asked" ? "question" : "approval") : undefined;
}
