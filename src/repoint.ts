// Points a project at another folder. Gideon keys a project by its folder path, so every place that holds the path moves with it.
import type { Saved } from "./types";

const same = (a: string, b: string) => a.replace(/\\/g, "/").toLowerCase() === b.replace(/\\/g, "/").toLowerCase();

/** Moves boards, consoles, automations, names, archive state and per-project chats, Langflow links and Code tab picks from `from` to `to`. Files are not touched. */
export function repointProject(s: Saved, from: string, to: string) {
  for (const b of s.boards) if (same(b.cwd, from)) {
    b.cwd = to;
    for (const n of b.nodes) if (n.cwd && same(n.cwd, from)) n.cwd = to;
  }
  const move = <T>(m?: Record<string, T>) => { if (!m) return; for (const k of Object.keys(m)) if (same(k, from)) { m[to] = m[k]; delete m[k]; } };
  move(s.projectNames); move(s.ui?.chats); move(s.ui?.langflow); move(s.ui?.code);
  for (const a of s.automations ?? []) if (a.cwd && same(a.cwd, from)) a.cwd = to;
  if (s.archived) s.archived = s.archived.map((c) => (same(c, from) ? to : c));
}
