// `gideon memory …`: the only way agents reach durable memory. Agents can propose, correct, read and list; only the user
// approves rules, retracts or resolves conflicts (Phase 2 UI). I/O comes in as arguments, so node tests can run it.
import { cleanPatterns } from "./patterns.ts";
import { decide, notePath, parse, serialize, validateProposal, newMemoryId, type Memory } from "./memory.ts";

export interface MemoryIo {
  list(root: string): Promise<string[]>;      // .md files under root, relative, "/" separated; [] when root is missing, throws on other errors
  read(path: string): Promise<string>;        // "" when missing; throws on any other error
  write(path: string, text: string): Promise<void>;
}
export interface MemoryCaller { vault: string; project: string; by: string; session?: string; model?: string }

export const MEMORY_HELP = `Durable memory (Obsidian vault, Gideon/Memory). Facts and lessons only: task progress goes in the task note.
  memory propose --type fact|decision|lesson|pattern|preference|instruction --subject <key> [--kind test|code|doc|web|agent] [--ref <evidence>] [--global] [--confidence high|medium|low] [--task ID] <claim...>
  memory correct <id> --kind test|code|doc --ref <evidence> <claim>   a corrected claim for that memory (stronger evidence replaces it, otherwise the user chooses)
  memory get <subject|id>        the current memory for a subject (or one note by id), with its status and sources
  memory list [--all]            this project's and global memories (default: hides superseded and retracted)
  memory conflicts               memories waiting for the user to choose between two claims
--kind user is the user's own word and cannot be claimed by an agent; --global memories stay "proposed" until the user approves them.
Evidence: --kind test with --ref "<command> <result>" or --kind code with --ref path:line makes a memory verified; without evidence it is inferred.
Preferences and instructions stay "proposed" until the user approves them. Never put secrets in a claim or ref.`;

const MEM_ROOT = "Gideon/Memory", EVENTS = "Gideon/.memory/events.jsonl", README = "Gideon/Memory/README.md";
let lock: Promise<unknown> = Promise.resolve();
/** One memory write at a time, so two consoles proposing together cannot both read the same old state. */
const serial = <T>(f: () => Promise<T>): Promise<T> => { const p = lock.then(f, f); lock = p.catch(() => {}); return p; };

const MAX_NOTES = 2000;
async function loadAll(io: MemoryIo, vault: string): Promise<{ notes: Memory[]; truncated: boolean; unreadable: number }> {
  const files = await io.list(`${vault}/${MEM_ROOT}`); // [] when the folder does not exist yet; any other error stops the command
  const notes: Memory[] = [];
  let unreadable = 0;
  for (const f of files.slice(0, MAX_NOTES)) {
    if (f === "README.md" || f === "index.md") continue;
    const m = parse(await io.read(`${vault}/${MEM_ROOT}/${f}`));
    if (m) notes.push(m); else unreadable++;
  }
  return { notes, truncated: files.length >= MAX_NOTES, unreadable };
}
const lastHash = (log: string) => { const l = log.trim().split("\n").filter(Boolean).at(-1); try { return l ? String(JSON.parse(l).hash ?? "") : ""; } catch { return ""; } };
const inScope = (m: Memory, project: string) => m.scope === "global" || m.scope === `project:${project}`;
const line = (m: Memory) => `${m.id}  ${m.status.padEnd(10)} ${m.type.padEnd(11)} ${m.subject}: ${m.claim.replace(/\s+/g, " ").slice(0, 140)}`;

/** Written once, when the first memory is proposed, so a person browsing the vault knows what the statuses mean. */
export const MEMORY_README = `# Gideon memory

Agents propose durable facts, decisions and lessons here with \`gideon memory propose\`; Gideon decides what is written. Edit notes only through Gideon, because it reads only the frontmatter it writes.

| Status | Meaning |
|---|---|
| verified | Backed by a test result, a code line, a document, or the user's approval. |
| inferred | An agent or web source says so; check before relying on it. |
| proposed | A rule, preference or global memory waiting for the user's approval. Never served as a rule. |
| conflicted | Two claims disagree; both are kept until the user picks one. |
| superseded | Replaced by stronger evidence. Kept for history. |
| retracted | Withdrawn by the user. Kept for history. |

Every change is one row in \`Gideon/.memory/events.jsonl\`, chained by hash so accidental edits and truncation show up.
`;

export async function memoryCommand(io: MemoryIo, who: MemoryCaller, pos: string[], flags: Record<string, string>, now = new Date(), rand = Math.random): Promise<string> {
  if (!who.vault) throw new Error("No Obsidian vault is set (Settings). Memory lives in the vault.");
  const [verb, ...rest] = pos;
  /** propose and correct share one path: validate, read everything, let memory.ts decide, write notes then one event row. */
  const propose = (fields: { type: unknown; scope: string; subject: unknown }, claim: string) => serial(async () => {
    if (flags.kind === "user") throw new Error(`Refused: --kind user is for the user's own approvals, not agent proposals. Use doc, code or test with a --ref.\n${MEMORY_HELP}`);
    const v = validateProposal({
      ...fields, claim, confidence: flags.confidence || undefined,
      source: { kind: flags.kind || "agent", ref: flags.ref ?? "", agent: who.by, model: who.model, task: flags.task || undefined, session: who.session },
    });
    if (!v.ok) throw new Error(`Refused: ${v.error}\n${MEMORY_HELP}`);
    // A read error (not a missing file) stops the write, so a failed read can never truncate the log or hide a note.
    const log = await io.read(`${who.vault}/${EVENTS}`);
    const all = await loadAll(io, who.vault);
    if (all.truncated) throw new Error(`Refused: memory holds ${MAX_NOTES}+ notes. Ask the user to retract or archive old ones first.`);
    // A note Gideon cannot parse is invisible to the gate, so an agent could write around a rule the user approved: stop instead.
    if (all.unreadable) throw new Error(`Refused: ${all.unreadable} note(s) under Gideon/Memory could not be read (edited outside Gideon). Ask the user to fix or remove them; \`gideon memory list\` counts them.`);
    const r = decide(v.value, all.notes, now.toISOString(), () => newMemoryId(now, rand), lastHash(log), who.by);
    if (r.writes.length && !(await io.read(`${who.vault}/${README}`))) await io.write(`${who.vault}/${README}`, MEMORY_README);
    for (const m of r.writes) await io.write(`${who.vault}/${notePath(m)}`, serialize(m));
    if (r.writes.length || r.action === "reject") await io.write(`${who.vault}/${EVENTS}`, log + (log && !log.endsWith("\n") ? "\n" : "") + JSON.stringify(r.event) + "\n");
    return r.message;
  });
  const unread = (n: number) => (n ? `\n(${n} note${n > 1 ? "s" : ""} under Gideon/Memory could not be read; they were edited outside Gideon.)` : "");
  switch (verb) {
    case "propose":
      return propose({ type: flags.type, scope: flags.global ? "global" : `project:${who.project}`, subject: flags.subject }, rest.join(" "));
    case "correct": {
      // An agent's correction is a new claim for the same subject: weaker or equal evidence opens a conflict for the user, stronger evidence supersedes.
      const [id, ...words] = rest;
      if (!id || !words.length) throw new Error("Use: gideon memory correct <id> --kind test|code|doc --ref <evidence> <corrected claim>");
      const old = (await loadAll(io, who.vault)).notes.find((m) => m.id === id && inScope(m, who.project));
      if (!old) return `No memory with id "${id}" in this project.`;
      return propose({ type: old.type, scope: old.scope, subject: old.subject }, words.join(" "));
    }
    case "get": {
      const key = rest[0] ?? "";
      if (!key) throw new Error("Use: gideon memory get <subject|id>");
      const all = (await loadAll(io, who.vault)).notes.filter((m) => inScope(m, who.project) && (m.id === key || m.subject === key));
      if (!all.length) return `No memory for "${key}".`;
      return all.map((m) => [line(m), ...m.sources.map((s) => `    source ${s.kind}: ${s.ref || "(none)"}${s.agent ? ` by ${s.agent}` : ""} ${s.at}`),
        ...(m.superseded_by ? [`    superseded by ${m.superseded_by}`] : []), ...(m.conflicts_with.length ? [`    conflicts with ${m.conflicts_with.join(", ")}`] : [])].join("\n")).join("\n");
    }
    case "list": {
      const loaded = await loadAll(io, who.vault);
      const all = loaded.notes.filter((m) => inScope(m, who.project) && (flags.all || (m.status !== "superseded" && m.status !== "retracted")));
      return (all.length ? all.sort((a, b) => a.subject.localeCompare(b.subject)).map(line).join("\n") : "No memories yet.") + unread(loaded.unreadable);
    }
    case "conflicts": {
      const all = (await loadAll(io, who.vault)).notes.filter((m) => inScope(m, who.project) && m.status === "conflicted");
      return all.length ? `${all.length} memories wait for the user to choose:\n${all.map(line).join("\n")}` : "No conflicts.";
    }
    default:
      return MEMORY_HELP;
  }
}

/**
 * Phase 1 migration: each clean entry of a project's Patterns.md becomes a `pattern` memory from an agent. Pure; the
 * script scripts/migrate-patterns.mjs does the file I/O. Subjects come from the entry title, so a rerun merges instead of duplicating.
 */
export function patternProposals(text: string, project: string): { subject: string; claim: string; title: string }[] {
  const out: { subject: string; claim: string; title: string }[] = [];
  for (const chunk of cleanPatterns(text).text.split(/^(?=## )/m).filter((c) => c.startsWith("## "))) {
    const [head, ...body] = chunk.trim().split("\n");
    const title = head.replace(/^##\s*/, "").trim();
    const slug = title.replace(/^\d{4}-\d{2}-\d{2}\s*/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "entry";
    const claim = `${title}: ${body.join(" ")}`.replace(/\s+/g, " ").trim().slice(0, 2000);
    const v = validateProposal({ type: "pattern", scope: `project:${project}`, subject: `pattern.${slug}`, claim, source: { kind: "agent", ref: "", agent: "migrate-patterns" } });
    if (v.ok) out.push({ subject: v.value.subject, claim: v.value.claim, title }); // an entry that still trips the secret check is skipped
  }
  return out;
}
