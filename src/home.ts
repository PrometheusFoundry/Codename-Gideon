// Control-center home: one card per project, sorted so what needs you comes first. Pure model; main.ts feeds it and draws it.
import { crewGroup } from "./attention.ts";
import { budgetLevel, type BudgetLevel } from "./budget.ts";

export interface HomeConsole { status: string; workerState?: string }
export interface HomeNote { title: string; body: string; at: number }
export interface HomeProject { cwd: string; name: string; consoles: HomeConsole[]; notes: HomeNote[]; mission: { tone: string; text: string } | null; changed: number }
export interface HomeCard { cwd: string; name: string; needs: number; working: number; idle: number; failed: number; last: string[]; mission: { tone: string; text: string } | null; changed: number }

/** Counts per crew group; last = newest 3 notes as one line each. */
export function buildCard(p: HomeProject): HomeCard {
  const c = { needs: 0, working: 0, idle: 0, failed: 0 };
  for (const x of p.consoles) c[crewGroup(x.status, x.workerState)]++;
  const last = [...p.notes].sort((a, b) => b.at - a.at).slice(0, 3).map((n) => (n.title && n.body ? `${n.title}: ${n.body}` : n.title || n.body));
  return { cwd: p.cwd, name: p.name, ...c, last, mission: p.mission, changed: Math.max(p.changed, ...p.notes.map((n) => n.at), 0) };
}

const rank = (c: HomeCard) => (c.needs ? 0 : c.failed ? 1 : c.working ? 2 : 3);
/** Needs you, then failed, then working, then quiet; newest activity first within a rank, then by name. */
export const buildCards = (ps: HomeProject[]): HomeCard[] =>
  ps.map(buildCard).sort((a, b) => rank(a) - rank(b) || b.changed - a.changed || a.name.localeCompare(b.name));

/** Header strip text: tokens today against the limit (limit <= 0 means none set). */
export function budgetStrip(used: number, limit: number): { text: string; level: BudgetLevel; pct: number } {
  const fmt = (n: number) => n.toLocaleString("en-US");
  const level = budgetLevel(used, limit);
  return limit > 0
    ? { text: `${fmt(used)} of ${fmt(limit)} tokens today`, level, pct: Math.min(100, Math.round((used / limit) * 100)) }
    : { text: `${fmt(used)} tokens today, no limit`, level, pct: 0 };
}
