// Shared "is this agent stuck?" decisions. Pure, no imports, so node tests can run them.

/** A Claude Code permission prompt is on screen: the user's to answer; Gideon never types into it. */
export const isAsking = (screen: string) => /Do you want to (proceed|make this edit|create|overwrite)|requires approval/.test(screen);

export const MAX_SETTLE_TRIES = 6; // about 6 s of re-checks, once a second

/** A turn ended and no @@DONE/@@BLOCKED report is on screen. busy: a hook says a new turn is running.
 *  ready: hooked and quiet, so the final message has been drawn. */
export function noReportVerdict(p: { busy: boolean; ready: boolean; tries: number }): "ignore" | "retry" | "alert" {
  if (p.busy) return "ignore";
  return p.ready || p.tries >= MAX_SETTLE_TRIES ? "alert" : "retry";
}

// Loop guard: a worker that is busy but repeating itself (same tool call, or an A-B-A-B ping-pong).
export const LOOP_WARN = 3, LOOP_NUDGE = 5, LOOP_ALERT = 8; // identical calls in a row
export const PINGPONG_NUDGE = 8, PINGPONG_ALERT = 12;        // calls in an A-B-A-B tail

/** Tool-call lines as Claude Code draws them (`● Bash(npm test)`), normalised so cosmetic changes still match. */
export const stepSignatures = (lines: string[]) => lines.flatMap((l) => {
  const m = /^[\s│┃|]*[●⏺]\s*([A-Z]\w*)\((.*)\)?\s*$/.exec(l);
  return m ? [`${m[1]}(${(a => m[1] === "Bash" ? a.replace(/\d+/g, "#") : a)(m[2].replace(/\s+/g, " ")).slice(0, 80)}`] : []; // digits collapse only in shell commands, not file paths
});

/** Verdict on the tail of the signature history, oldest first. */
export function loopVerdict(sigs: string[]): "ok" | "warn" | "nudge" | "alert" {
  const n = sigs.length;
  if (!n) return "ok";
  let same = 1;
  while (same < n && sigs[n - 1 - same] === sigs[n - 1]) same++;
  let pp = 0; // length of the alternating tail; needs two distinct signatures
  if (n >= 2 && sigs[n - 1] !== sigs[n - 2]) { pp = 2; while (pp < n && sigs[n - 1 - pp] === sigs[n - 1 - (pp % 2)]) pp++; }
  if (same >= LOOP_ALERT || pp >= PINGPONG_ALERT) return "alert";
  if (same >= LOOP_NUDGE || pp >= PINGPONG_NUDGE) return "nudge";
  return same >= LOOP_WARN ? "warn" : "ok";
}

export const NUDGE_TEXT = "You seem to be repeating the same steps. Report progress, the blocker, or verification evidence, then change approach.";

export const QUIET_MS = 10 * 60_000; // a running sub-agent with no tool call for this long is flagged, never stopped
/** A running sub-agent that has made no tool call for QUIET_MS and was not flagged yet. lastAt falls back to startedAt. */
export const quietSub = (s: { status: string; startedAt: number; lastAt?: number; stalled?: boolean }, now: number, limit = QUIET_MS) =>
  s.status === "running" && !s.stalled && now - (s.lastAt ?? s.startedAt) >= limit;
