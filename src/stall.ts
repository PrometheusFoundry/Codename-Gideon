// Shared "is this agent stuck?" decisions. Pure, no imports, so node tests can run them.

/** A Claude Code permission prompt is on screen: the user's to answer; Gideon never types into it. */
export const isAsking = (screen: string) => /Do you want to proceed\?|requires approval/.test(screen);

export const MAX_SETTLE_TRIES = 6; // about 6 s of re-checks, once a second

/** A turn ended and no @@DONE/@@BLOCKED report is on screen. busy: a hook says a new turn is running.
 *  ready: hooked and quiet, so the final message has been drawn. */
export function noReportVerdict(p: { busy: boolean; ready: boolean; tries: number }): "ignore" | "retry" | "alert" {
  if (p.busy) return "ignore";
  return p.ready || p.tries >= MAX_SETTLE_TRIES ? "alert" : "retry";
}
