// Pattern notes ("Remember what worked") and their vault paths. Pure, so node tests can import it.
// Phase 0 of docs/research/second-brain-implementation-plan.md: each project gets its own vault folder, and only clean
// entries are mirrored there. Agents append to <repo>/.paddock/patterns.md; nothing here edits that file.
import { SECRETS } from "./outcomes.ts";

/** Brief fields an agent sometimes copies into an entry. They describe the agent's job, not a lesson. */
const BRIEF_FIELD = /^\s*[-*]?\s*(goal|files|do|constraints|ownership|done when|return|skill)\s*:/i;
/** An entry is "## <YYYY-MM-DD> <title>" plus at most this many non-empty lines (approach, agents and models, gotcha, and one spare). */
export const MAX_ENTRY_LINES = 4;
const MAX_ENTRY_CHARS = 1200;
const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|com[\d\u00b9\u00b2\u00b3]|lpt[\d\u00b9\u00b2\u00b3])(\..*)?$/i;

/**
 * A board name made safe as one Windows folder name: no path separators, no reserved characters or device names,
 * no leading or trailing dots or spaces. Falls back to "Unsorted", so a run log is never written above the vault's Gideon folder.
 */
export function projectFolder(name: unknown): string {
  const s = String(name ?? "").replace(/[\x00-\x1f\x7f<>:"/\\|?*\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "").slice(0, 60).replace(/[. ]+$/, "");
  return !s || /^\.+$/.test(s) || RESERVED.test(s) ? "Unsorted" : s;
}

/** Where a project's mirrored notes live in the vault, relative to the vault root. */
export const vaultProjectDir = (board: unknown) => `Gideon/Projects/${projectFolder(board)}`;

export type PatternResult = { text: string; kept: number; cleaned: number; dropped: number };

/**
 * Clean a patterns.md text for the vault. An entry with two or more different brief fields (Goal, Files, Do, Constraints,
 * Ownership, Done when, Return, Skill) had a brief pasted into it, so those lines are removed; a single "Do:" line is
 * treated as part of the lesson and kept. Secrets are redacted line by line. An entry that is still too long, or has no
 * lesson left, is dropped. Text before the first "## " heading is dropped too.
 */
export function cleanPatterns(text: string): PatternResult {
  const out: string[] = [];
  let kept = 0, cleaned = 0, dropped = 0;
  const redact = (l: string) => SECRETS.reduce((s, re) => s.replace(re, "[redacted]"), l);
  const chunks = String(text ?? "").replace(/\r\n?/g, "\n").split(/^(?=## )/m).filter((c) => c.startsWith("## "));
  for (const chunk of chunks) {
    const [head, ...rest] = chunk.split("\n");
    const lines = rest.map((l) => l.trimEnd()).filter((l) => l.trim());
    const keys = new Set(lines.map((l) => BRIEF_FIELD.exec(l)?.[1].toLowerCase()).filter(Boolean));
    const body = keys.size >= 2 ? lines.filter((l) => !BRIEF_FIELD.test(l)) : lines;
    if (body.length !== lines.length) cleaned++;
    const entry = [head.trim(), ...body].map(redact).join("\n");
    if (!body.length || body.length > MAX_ENTRY_LINES || entry.length > MAX_ENTRY_CHARS) { dropped++; continue; }
    kept++;
    out.push(entry);
  }
  return { text: out.length ? out.join("\n\n") + "\n" : "", kept, cleaned, dropped };
}
