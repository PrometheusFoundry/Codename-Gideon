// Gideon's Claude consoles also show in the Claude app: Remote Control lists them at claude.ai/code and on the phone.
// The CLI records each live session in ~/.claude/sessions/<pid>.json, with the id its claude.ai page is built from.

/** The desktop app's resume link: it adds the CLI session to its sidebar and switches its window to it. */
export const claudeAppLink = (sessionId: unknown) =>
  typeof sessionId === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(sessionId) ? `claude://resume?session=${sessionId}` : undefined;

/** Adds Remote Control to an interactive Claude command. A headless `claude -p` has nothing to follow. */
export function withRemoteControl(cmd: string, name: string): string {
  if (!/^claude(\s|$)/.test(cmd) || /\s(-p|--print)(\s|$)/.test(cmd)) return cmd;
  const safe = name.replace(/[^\w .-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Gideon";
  return `${cmd} --remote-control "${safe}"`;
}

/** The session's page in the Claude app, from the text of the session records. Records older than `since` are a previous run's. */
export function threadUrl(records: string[], sessionId: string, since: number): string | undefined {
  let best: { at: number; id: string } | undefined;
  for (const text of records) {
    let r: any;
    try { r = JSON.parse(text); } catch { continue; } // a record being rewritten: the next look gets it
    if (r?.sessionId !== sessionId || !/^session_\w+$/.test(r.bridgeSessionId ?? "")) continue;
    const at = Number(r.startedAt) || 0;
    if (at >= since && (!best || at > best.at)) best = { at, id: r.bridgeSessionId };
  }
  return best && `https://claude.ai/code/${best.id}`;
}
