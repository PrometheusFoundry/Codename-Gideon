// Is a mission's orchestrator still there? Pure, no imports, so node tests can run it.
// After an app restart the master console shows its old scrollback, but no Claude runs in it: only a Claude Code hook
// seen in this app session (SessionStart or working) proves one is there.
export const GRACE_MS = 90_000; // claude --resume with a long transcript can take a while; the trust prompt pauses the clock

/** `since`: when the console was first seen without a running, hooked Claude (undefined while healthy). */
export function orphanCheck(p: { status: string; running: boolean; hooked: boolean; trustPrompt: boolean; now: number; since?: number }) {
  if (!["starting", "running", "needs-you"].includes(p.status) || (p.running && p.hooked) || (p.running && p.trustPrompt)) return { stale: false, since: undefined };
  const since = p.since ?? p.now;
  return { stale: p.now - since >= GRACE_MS, since };
}
