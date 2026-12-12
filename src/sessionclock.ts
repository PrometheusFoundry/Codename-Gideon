// The orchestrator's hard 4-hour session limit, by wall clock. Pure, so node tests can import it.
export const HOUR_MS = 3600000;
export const ASSESS_MS = 3 * HOUR_MS, HANDOFF_MS = 3.25 * HOUR_MS, MISSED_MS = 3.5 * HOUR_MS, STOP_MS = 3.75 * HOUR_MS;
export type ClockAction = "none" | "assess" | "handoff" | "handoff-missed" | "stop";
/** step: 0 nothing yet, 1 assess sent, 2 handoff sent, 3 handoff-missed told, 4 stopped. Messages go in only when the console is quiet; the stop never waits. */
export function clockStep(nowMs: number, startedAtMs: number, step: number, quiet: boolean): { step: number; action: ClockAction } {
  const t = nowMs - startedAtMs;
  if (step < 4 && t >= STOP_MS) return { step: 4, action: "stop" };
  if (step < 3 && t >= MISSED_MS) return step < 2 ? { step: 3, action: "handoff-missed" } : { step, action: "none" };
  if (step < 2 && t >= HANDOFF_MS && quiet) return { step: 2, action: "handoff" };
  if (step < 1 && t >= ASSESS_MS && t < HANDOFF_MS && quiet) return { step: 1, action: "assess" };
  return { step, action: "none" };
}
/** True once the session has run its 4 hours (3h45 stop point), whatever the console is doing. */
export const pastLimit = (nowMs: number, sessionAtMs: number) => nowMs - sessionAtMs >= STOP_MS;
/** Saved missions from before the hard cap: give them a session start, and read the old step 3 ("stopped") as capped (new step 4). */
export function migrateClock(c: { startedAt: number; sessionAt?: number; clock?: number; status: string; capped?: boolean }): { sessionAt: number; clock?: number; capped?: boolean } | undefined {
  if (c.sessionAt !== undefined) return undefined;
  return { sessionAt: c.startedAt, ...(c.clock === 3 && c.status === "stopped" ? { clock: 4, capped: true } : {}) };
}
/** Builders and workers: over the 4-hour cap since they started. A missing start never counts as over (see startOrNow). */
export const overLimit = (startedAtMs: number | undefined, nowMs: number) => startedAtMs !== undefined && pastLimit(nowMs, startedAtMs);
/** Runs saved before the cap have no start: begin their clock now, so they are not killed on load. */
export const startOrNow = (startedAtMs: number | undefined, nowMs: number) => Number.isFinite(startedAtMs) ? startedAtMs! : nowMs;

const hm = (ms: number) => { const m = Math.max(0, Math.floor(ms / 60000)); return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`; };
const tk = (n: number) => n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(Math.round(n));

/** One line of real limits for a new task, so the orchestrator plans against them. Parts with an unknown, zero or disabled value are left out; "" when none remain. */
export function limitsLine(o: { elapsedMs?: number; sessionCapMs?: number; taskCap?: number; dailyLimit?: number; dailyUsed?: number }): string {
  const parts: string[] = [];
  if (o.sessionCapMs && o.sessionCapMs > 0 && o.elapsedMs !== undefined && o.elapsedMs >= 0) parts.push(`session clock ${hm(o.elapsedMs)} of ${hm(o.sessionCapMs)}`);
  if (o.taskCap && o.taskCap > 0) parts.push(`this task's token cap ${tk(o.taskCap)}`);
  if (o.dailyLimit && o.dailyLimit > 0 && o.dailyUsed !== undefined && o.dailyUsed >= 0) parts.push(`daily budget ${tk(Math.max(0, o.dailyLimit - o.dailyUsed))} of ${tk(o.dailyLimit)} left`);
  return parts.length ? `[Gideon: ${parts.join("; ")}]` : "";
}
