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
