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

/** Claude Code's first-run folder question is on screen and Gideon won't answer it: the session clock waits, and the user hears about it once. */
export function trustWait(p: { screen: string; running: boolean; autoTrust?: boolean; notified?: boolean; worked?: boolean }) {
  const waiting = p.running && !p.autoTrust && !p.worked && /Yes, I trust this folder/.test(p.screen); // after work started those words are output (a grep of this code), and must not stop the clock
  return { waiting, notify: waiting && !p.notified };
}

/** A fresh chat session nobody has given work yet: its 4-hour clock has nothing to count. */
export function sessionUnused(p: { chat?: boolean; status: string; sends?: number; fresh: number }) {
  return !!p.chat && p.status === "ready" && !p.sends && !p.fresh;
}

/** What the project page says about GIDEON, and which buttons go with it. */
export function missionView(p: { has: boolean; status?: string; capped?: boolean; trustWaiting?: boolean; running?: boolean; task?: string }) {
  type A = "start" | "continue" | "console" | "trust";
  const v = (tone: "ok" | "run" | "wait" | "dim", text: string, actions: A[]) => ({ tone, text, actions });
  if (!p.has) return v("dim", "GIDEON is not started", ["start"]);
  if (p.capped) return v("wait", "GIDEON stopped at the 4-hour limit", ["continue"]);
  if (p.trustWaiting) return v("wait", "GIDEON is waiting for you to trust this folder", ["trust", "console"]);
  if (p.status === "stopped" || p.status === "done") return v("dim", "GIDEON is stopped", ["continue"]);
  if (!p.running) return v("dim", "GIDEON's console has exited", ["continue"]);
  if (p.status === "needs-you") return v("wait", "GIDEON needs you in its console", ["console"]);
  if (p.status === "running" || p.status === "starting") return v("run", "GIDEON is working" + (p.task ? `: ${p.task.length > 80 ? p.task.slice(0, 80) + "…" : p.task}` : ""), ["console"]);
  return v("ok", "GIDEON is ready", ["console"]);
}

/** A one-line answer ends with the marker and has no report after it: the paragraph just above the marker. */
export function answerBefore(lines: string[], at: number) {
  let i = at - 1, out: string[] = [];
  while (i >= 0 && !lines[i].trim()) i--;
  while (i >= 0 && lines[i].trim()) out.unshift(lines[i--].trim());
  return out.join(" ");
}

/** Output before the first hook marks a console "working" too, and a trust prompt is such output: only a hooked console can be doing work. */
export const countsAsWork = (busy: boolean, hooked: boolean) => busy && hooked;

/** Checked once, when the app starts: a standing session saved mid-task, whose console died with the app. */
export const interruptedByRestart = (c: { chat?: boolean; status: string; capped?: boolean }) => !!c.chat && !c.capped && (c.status === "running" || c.status === "starting" || c.status === "needs-you");

/** Sub-agents saved as running died with the app: mark them done so cards stop saying "Running" and a turn end is not held back. Returns how many changed. */
export function endStaleSubs(cards: { status: string; endedAt?: number; result?: string }[], now = Date.now()) {
  let n = 0;
  for (const s of cards) if (s.status === "running") { Object.assign(s, { status: "done", endedAt: now, result: s.result || "Stopped: Gideon restarted before this sub-agent finished." }); n++; }
  return n;
}

/** The sidebar's last-notification line: unread ones always show; a read one only for an hour, so an old "Session limit reached" does not linger. */
export const showNote = (x: { read: boolean; at: number }, now: number) => !x.read || now - x.at < 3600000;
