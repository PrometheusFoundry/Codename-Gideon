// Memory gate: agents only PROPOSE, this module decides what is written. Pure: no I/O, callers pass memories in and get notes + an event row out.
import { SECRETS } from "./outcomes.ts";
import { projectFolder } from "./patterns.ts";

export type MemType = "fact" | "decision" | "preference" | "instruction" | "lesson" | "pattern";
export type MemStatus = "proposed" | "verified" | "inferred" | "conflicted" | "superseded" | "retracted";
export type SourceKind = "user" | "test" | "code" | "doc" | "web" | "agent";
export type Confidence = "high" | "medium" | "low";
export type Source = { kind: SourceKind; ref: string; agent?: string; model?: string; task?: string; session?: string; at: string };
export type Memory = {
  id: string; type: MemType; scope: string; subject: string; claim: string; status: MemStatus; confidence: Confidence;
  sources: Source[]; created: string; updated: string; last_verified?: string; supersedes: string[]; superseded_by?: string;
  conflicts_with: string[]; approved_by?: string;
};
export type Proposal = { type: MemType; scope: string; subject: string; claim: string; source: Omit<Source, "at">; confidence?: Confidence; approved_by?: string };
export type MemOp = "create" | "merge" | "supersede" | "conflict" | "retract" | "resolve" | "reject" | "approve" | "undo" | "keep-both";
export type MemEvent = { at: string; op: MemOp; id: string; subject: string; by: string; task?: string; note?: string; prev: string; hash: string };

const TYPES: MemType[] = ["fact", "decision", "preference", "instruction", "lesson", "pattern"];
const STATUSES: MemStatus[] = ["proposed", "verified", "inferred", "conflicted", "superseded", "retracted"];
const KINDS: SourceKind[] = ["user", "test", "code", "doc", "web", "agent"];
const CONFS: Confidence[] = ["high", "medium", "low"];
const SCOPE_RE = /^(global|project:[^\/\\:*?"<>|]{1,60})$/;
const SUBJECT_RE = /^[a-z0-9][a-z0-9._-]{1,79}$/;
export const ID_RE = /^mem-[a-z0-9-]{1,40}$/;
/** Markdown that Obsidian would act on (links, embeds, HTML, code) is shown as text in a note body or the index. */
export const mdSafe = (s: string) => s.replace(/[\\[\]<>`!$]/g, (c) => `\\${c}`);

/** Shapes that are refused outright in a claim or ref (on top of SECRETS): a memory is never the place for a credential. */
const MORE_SECRETS = [/\b(password|passwd|pwd)\s*[=:]\s*\S+/i, /\b(secret|token|api[_-]?key)\s*[=:]\s*(?=\S*\d)\S{4,}/i, /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/, /\bxox[abposr]-[A-Za-z0-9-]{10,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/];
/** True when the text looks like it holds a secret. `search` ignores the /g lastIndex, so shared regexes are safe here. */
// SECRETS is tuned for redaction; here each shape must start at a word edge ("task-based-routing" is not an sk- key) and a
// Bearer token must hold a digit ("Bearer authentication" is prose). Control characters are stripped first so they cannot split a match.
const EDGE = SECRETS.filter((re) => !/^Bearer/.test(re.source)).map((re) => new RegExp(`(?<![A-Za-z0-9_])(?:${re.source})`, re.flags.replace("g", "")));
const BEARER = /\bBearer\s+(?=[A-Za-z0-9._~+\/=-]*\d)[A-Za-z0-9._~+\/=-]{12,}/i;
/** Redacts the MORE_SECRETS shapes (SECRETS are redacted by the caller). */
export const redactMore = (s: string) => MORE_SECRETS.reduce((t, re) => t.replace(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"), "[redacted]"), s);
export const hasSecret = (s: string) => { const t = String(s).replace(/[\x00-\x1f\x7f]/g, ""); return [...EDGE, BEARER, ...MORE_SECRETS].some((re) => re.test(t)); };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

/** Strip control characters except \n, then redact secrets line by line (never across lines). */
function sanitize(s: string): string {
  return s.replace(/[\x00-\x09\x0b-\x1f\x7f]/g, "").split("\n").map((line) => {
    for (const re of SECRETS) line = line.replace(re, "[redacted]");
    return line;
  }).join("\n");
}

export function validateProposal(input: unknown): { ok: true; value: Proposal } | { ok: false; error: string } {
  const bad = (error: string) => ({ ok: false as const, error });
  if (!isObj(input)) return bad("proposal must be an object");
  if (!oneOf(TYPES, input.type)) return bad("type must be one of " + TYPES.join("|"));
  if (typeof input.scope !== "string") return bad("scope must be a string");
  const scope = sanitize(input.scope);
  if (!SCOPE_RE.test(scope)) return bad('scope must be "global" or "project:<name>"');
  if (typeof input.subject !== "string") return bad("subject must be a string");
  const subject = sanitize(input.subject);
  if (!SUBJECT_RE.test(subject)) return bad("subject must be a lowercase stable key (a-z 0-9 . _ -, 2..80 chars)");
  if (typeof input.claim !== "string") return bad("claim must be a string");
  if (hasSecret(input.claim)) return bad("claim looks like it holds a secret; never store credentials in memory");
  // One line: a claim cannot fake headings, sources or frontmatter in the note body.
  const claim = sanitize(input.claim).replace(/\s+/g, " ").trim();
  if (claim.length < 1 || claim.length > 2000) return bad("claim must be 1..2000 characters");
  const src = input.source;
  if (!isObj(src)) return bad("source must be an object");
  if (!oneOf(KINDS, src.kind)) return bad("source.kind must be one of " + KINDS.join("|"));
  const kind = src.kind;
  const refRaw = src.ref ?? (kind === "agent" ? "" : undefined);
  if (typeof refRaw !== "string") return bad("source.ref must be a string");
  if (hasSecret(refRaw)) return bad("source.ref looks like it holds a secret; never store credentials in memory");
  const ref = sanitize(refRaw).replace(/\s+/g, " ").trim();
  if (ref.length > 500) return bad("source.ref must be at most 500 characters");
  if (kind !== "agent" && ref.length === 0) return bad("source.ref is required unless kind is agent");
  const source: Omit<Source, "at"> = { kind, ref };
  for (const k of ["agent", "model", "task", "session"] as const) {
    const v = src[k];
    if (v === undefined) continue;
    if (typeof v !== "string") return bad(`source.${k} must be a string`);
    if (hasSecret(v)) return bad(`source.${k} looks like it holds a secret`);
    const c = sanitize(v).replace(/\s+/g, " ").trim();
    if (c.length > 100) return bad(`source.${k} must be at most 100 characters`);
    if (c) source[k] = c;
  }
  const value: Proposal = { type: input.type, scope, subject, claim, source };
  if (input.confidence !== undefined) {
    if (!oneOf(CONFS, input.confidence)) return bad("confidence must be high|medium|low");
    value.confidence = input.confidence;
  }
  if (input.approved_by !== undefined) {
    if (typeof input.approved_by !== "string") return bad("approved_by must be a string");
    const a = sanitize(input.approved_by).trim();
    if (!a || a.length > 100) return bad("approved_by must be 1..100 characters");
    value.approved_by = a;
  }
  return { ok: true, value };
}

function statusFor(type: MemType, approvedBy: string | undefined, kind: SourceKind, ref: string, global = false): MemStatus {
  if ((type === "instruction" || type === "preference") && !approvedBy) return "proposed"; // never served as a rule
  if (global && !approvedBy) return "proposed"; // every project reads global memory, so the user approves it first
  if (approvedBy) return "verified";
  if (kind === "web" || kind === "agent") return "inferred";
  return ref.trim() ? "verified" : "inferred";
}

export function initialStatus(p: Proposal): MemStatus {
  return statusFor(p.type, p.approved_by, p.source.kind, p.source.ref, p.scope === "global");
}

export function strength(kind: SourceKind, approved?: boolean): number {
  if (kind === "user") return approved ? 6 : 5;
  return { test: 4, code: 4, doc: 3, web: 2, agent: 1 }[kind];
}

export function normalizeClaim(s: string): string {
  return String(s).toLowerCase().replace(/\s+/g, " ").trim().replace(/[\s.!?,;:]+$/, "");
}

export function newMemoryId(now: Date, rand: () => number): string {
  const d = now.toISOString().slice(0, 10).replace(/-/g, "");
  let r = "";
  for (let i = 0; i < 6; i++) r += Math.min(35, Math.max(0, Math.floor(rand() * 36))).toString(36);
  return `mem-${d}-${r}`;
}

// --- event chain ---------------------------------------------------------------------------------------------------
/** FNV-1a 32-bit, hex. The chain detects accidental edits and truncation; it is NOT tamper-proof against someone who recomputes the hashes. */
export function hashOf(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

/** Add the hash: FNV-1a over the JSON of the event without `hash` (which includes `prev`, so rows chain). */
export function eventLine(e: Omit<MemEvent, "hash">): MemEvent {
  return { ...e, hash: hashOf(JSON.stringify(e)) };
}

export function verifyChain(lines: string[]): { ok: boolean; badAt?: number } {
  let prev: string | undefined;
  for (let i = 0; i < lines.length; i++) {
    let o: unknown;
    try { o = JSON.parse(lines[i]); } catch { return { ok: false, badAt: i }; }
    if (!isObj(o) || typeof o.hash !== "string" || typeof o.prev !== "string") return { ok: false, badAt: i };
    const { hash, ...rest } = o;
    if (hashOf(JSON.stringify(rest)) !== hash) return { ok: false, badAt: i };
    if (prev !== undefined && o.prev !== prev) return { ok: false, badAt: i };
    prev = hash;
  }
  return { ok: true };
}

function mkEvent(op: MemOp, m: { id: string; subject: string }, by: string, now: string, prev: string, task?: string, note?: string): MemEvent {
  const e: Omit<MemEvent, "hash"> = { at: now, op, id: m.id, subject: m.subject, by, prev };
  if (task) e.task = task;
  if (note) e.note = note;
  return eventLine(e);
}

// --- the gate ------------------------------------------------------------------------------------------------------
const best = (m: Memory) => m.sources.reduce((n, s) => Math.max(n, strength(s.kind, s.kind === "user" && !!m.approved_by)), 0);
const confFor = (s: MemStatus): Confidence => (s === "verified" ? "high" : s === "inferred" ? "medium" : "low");
const uniq = (a: string[]) => [...new Set(a)];

export function decide(p: Proposal, existing: Memory[], now: string, newId: () => string, prevHash: string, by: string): { action: MemEvent["op"]; writes: Memory[]; event: MemEvent; message: string } {
  const active = existing.filter((m) => m.subject === p.subject && m.scope === p.scope && m.status !== "superseded" && m.status !== "retracted");
  const source: Source = { ...p.source, at: now };
  const task = p.source.task;
  const fresh = (status: MemStatus, extra: Partial<Memory>): Memory => {
    const m: Memory = {
      id: newId(), type: p.type, scope: p.scope, subject: p.subject, claim: p.claim, status, confidence: p.confidence ?? confFor(status),
      sources: [source], created: now, updated: now, supersedes: [], conflicts_with: [], ...extra,
    };
    if (status === "verified") m.last_verified = now;
    if (p.approved_by) m.approved_by = p.approved_by;
    return m;
  };
  const status = initialStatus(p);

  if (!active.length) {
    const m = fresh(status, {});
    return { action: "create", writes: [m], event: mkEvent("create", m, by, now, prevHash, task), message: `Created ${m.id} (${m.status}).` };
  }

  const norm = normalizeClaim(p.claim);
  const same = active.find((m) => normalizeClaim(m.claim) === norm);
  if (same) {
    const dup = same.sources.some((s) => (s.kind === source.kind && s.ref === source.ref) || (!!source.session && s.session === source.session));
    const upgrade = (same.status === "inferred" && status === "verified") || (same.status === "proposed" && !same.approved_by && !!p.approved_by);
    if (dup && !upgrade) {
      return { action: "merge", writes: [], event: mkEvent("merge", same, by, now, prevHash, task, "already known"), message: `Already known as ${same.id}; nothing added.` };
    }
    const next: Memory = { ...same, sources: dup ? same.sources : [...same.sources, source], updated: now };
    if (upgrade) {
      next.status = "verified"; next.last_verified = now;
      if (p.approved_by && !same.approved_by) next.approved_by = p.approved_by;
    }
    return { action: "merge", writes: [next], event: mkEvent("merge", next, by, now, prevHash, task), message: `Merged into ${next.id} (${next.status}).` };
  }

  const top = Math.max(...active.map(best));
  // Only the user's approval replaces something the user approved, and an unapproved rule (instruction or preference)
  // never pushes another memory aside: both of those become a conflict for the user instead.
  const ruleUnapproved = (p.type === "instruction" || p.type === "preference" || p.scope === "global") && !p.approved_by;
  const guarded = active.some((o) => o.approved_by);
  if (p.approved_by || (!ruleUnapproved && !guarded && strength(p.source.kind, false) > top)) {
    const m = fresh(status, { supersedes: active.map((o) => o.id) });
    const olds = active.map((o): Memory => ({ ...o, status: "superseded", superseded_by: m.id, updated: now }));
    return { action: "supersede", writes: [m, ...olds], event: mkEvent("supersede", m, by, now, prevHash, task, `supersedes ${m.supersedes.join(", ")}`), message: `Created ${m.id}, which supersedes ${m.supersedes.join(", ")}.` };
  }

  const m = fresh("conflicted", { confidence: p.confidence ?? "low", conflicts_with: active.map((o) => o.id) });
  // A user-approved note is never rewritten by an agent's proposal: the new note carries the conflict on its own.
  const olds = active.filter((o) => !o.approved_by).map((o): Memory => ({ ...o, status: "conflicted", conflicts_with: uniq([...o.conflicts_with, m.id]), updated: now }));
  return { action: "conflict", writes: [m, ...olds], event: mkEvent("conflict", m, by, now, prevHash, task, `conflicts with ${m.conflicts_with.join(", ")}`), message: `Conflict: ${m.id} disagrees with ${m.conflicts_with.join(", ")}; both kept for review.` };
}

export function retract(m: Memory, by: string, now: string, prevHash: string, note?: string): { writes: Memory[]; event: MemEvent } {
  const next: Memory = { ...m, status: "retracted", updated: now };
  return { writes: [next], event: mkEvent("retract", m, by, now, prevHash, undefined, note) };
}

export function resolveConflict(winner: Memory, losers: Memory[], by: string, now: string, prevHash: string): { writes: Memory[]; event: MemEvent } {
  const top = winner.sources.reduce<Source | undefined>((b, s) => (!b || strength(s.kind) > strength(b.kind) ? s : b), undefined);
  const status = winner.approved_by ? "verified" : statusFor(winner.type, undefined, top?.kind ?? "agent", top?.ref ?? "");
  const w: Memory = { ...winner, status, conflicts_with: [], supersedes: uniq([...winner.supersedes, ...losers.map((l) => l.id)]), updated: now };
  if (status === "verified") w.last_verified = now;
  const ls = losers.map((l): Memory => ({ ...l, status: "superseded", superseded_by: winner.id, updated: now }));
  return { writes: [w, ...ls], event: mkEvent("resolve", winner, by, now, prevHash, undefined, `kept over ${losers.map((l) => l.id).join(", ")}`) };
}

// --- user-only actions (Memory tab; never reachable from the agent CLI) -----------------------------------------------
/** Status a note earns from its own best source when nothing is pending on it. */
function earned(m: Memory): MemStatus {
  if (m.approved_by) return "verified";
  const top = m.sources.reduce<Source | undefined>((b, s) => (!b || strength(s.kind) > strength(b.kind) ? s : b), undefined);
  return statusFor(m.type, undefined, top?.kind ?? "agent", top?.ref ?? "", m.scope === "global");
}

/** The user approves a proposed rule, preference or global memory: it becomes verified and is served as the user's word. */
export function approve(m: Memory, by: string, now: string, prevHash: string): { writes: Memory[]; event: MemEvent } {
  const next: Memory = { ...m, approved_by: by, status: m.status === "conflicted" ? "conflicted" : "verified", last_verified: now, updated: now };
  return { writes: [next], event: mkEvent("approve", m, by, now, prevHash) };
}

/** Both claims in a conflict are valid (for example, different contexts): clear the conflict on each and let each keep the status it earned. */
export function keepBoth(group: Memory[], by: string, now: string, prevHash: string, alive: (id: string) => boolean = () => true): { writes: Memory[]; event: MemEvent } {
  const ids = new Set(group.map((g) => g.id));
  const writes = group.map((g): Memory => {
    const rest = g.conflicts_with.filter((x) => !ids.has(x) && alive(x)); // a retracted or superseded partner no longer conflicts
    return { ...g, conflicts_with: rest, status: rest.length ? "conflicted" : earned(g), updated: now };
  });
  return { writes, event: mkEvent("keep-both", group[0], by, now, prevHash, undefined, `kept ${[...ids].join(", ")}`) };
}

/** Undo a supersede: the newer note is retracted and the notes it replaced get back the status they earned. */
export function undoSupersede(newer: Memory, olds: Memory[], by: string, now: string, prevHash: string, alive: (id: string) => boolean = () => true): { writes: Memory[]; event: MemEvent } {
  const n: Memory = { ...newer, status: "retracted", updated: now };
  const back = olds.filter((o) => o.superseded_by === newer.id && o.status === "superseded").map((o): Memory => {
    const { superseded_by: _gone, ...rest } = o;
    const conflicts_with = o.conflicts_with.filter((x) => x !== newer.id && alive(x));
    return { ...rest, conflicts_with, status: conflicts_with.length ? "conflicted" : earned(o as Memory), updated: now };
  });
  return { writes: [n, ...back], event: mkEvent("undo", newer, by, now, prevHash, undefined, `restored ${back.map((b) => b.id).join(", ")}`) };
}

// --- notes ---------------------------------------------------------------------------------------------------------
const FIELDS = ["id", "type", "scope", "subject", "claim", "status", "confidence", "sources", "created", "updated", "last_verified", "supersedes", "superseded_by", "conflicts_with", "approved_by"] as const;
const link = (id: string) => `[[${id}]]`;

export function serialize(m: Memory): string {
  const out = ["---"];
  for (const k of FIELDS) {
    const v = m[k];
    if (v !== undefined) out.push(`${k}: ${JSON.stringify(v)}`);
  }
  out.push("---", "", `# ${m.subject}`, "");
  if (m.status === "conflicted") {
    out.push("> [!WARNING] Conflict", `> Disagrees with ${m.conflicts_with.length ? m.conflicts_with.map(link).join(", ") : "another note"}.`, "");
  }
  out.push(mdSafe(m.claim), "", "## Sources");
  for (const s of m.sources) {
    const meta = [s.agent, s.model, s.task, s.at].filter((x) => x).join(", ");
    out.push(`- ${s.kind}: ${mdSafe(s.ref.replace(/\s+/g, " "))} (${mdSafe(meta)})`);
  }
  const links: string[] = [];
  if (m.supersedes.length) links.push(`- Supersedes: ${m.supersedes.map(link).join(", ")}`);
  if (m.superseded_by) links.push(`- Superseded by: ${link(m.superseded_by)}`);
  if (m.conflicts_with.length) links.push(`- Conflicts with: ${m.conflicts_with.map(link).join(", ")}`);
  if (links.length) out.push("", "## Links", ...links);
  return out.join("\n") + "\n";
}

const str = (v: unknown): v is string => typeof v === "string";
const strs = (v: unknown): v is string[] => Array.isArray(v) && v.every(str);

function parseSource(v: unknown): Source | null {
  if (!isObj(v) || !oneOf(KINDS, v.kind) || !str(v.ref) || !str(v.at)) return null;
  const s: Source = { kind: v.kind, ref: v.ref, at: v.at };
  for (const k of ["agent", "model", "task", "session"] as const) {
    if (v[k] === undefined) continue;
    if (!str(v[k])) return null;
    s[k] = v[k];
  }
  return s;
}

/** Strict: reads only the `key: JSON` frontmatter lines this module writes. Anything else returns null. */
export function parse(text: string): Memory | null {
  if (!str(text)) return null;
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines[0] !== "---") return null;
  const end = lines.indexOf("---", 1);
  if (end < 0) return null;
  const raw: Record<string, unknown> = {};
  for (const line of lines.slice(1, end)) {
    const i = line.indexOf(": ");
    if (i < 1) return null;
    const key = line.slice(0, i);
    if (!(FIELDS as readonly string[]).includes(key) || key in raw) return null;
    try { raw[key] = JSON.parse(line.slice(i + 2)); } catch { return null; }
  }
  // Every string in a note is one line, and every id has the shape Gideon writes: a planted file cannot forge text in a prompt.
  if (JSON.stringify(raw).match(/\\[nr]|\\u00[01][0-9a-f]/i)) return null;
  const ids = [raw.id, raw.superseded_by, ...(Array.isArray(raw.supersedes) ? raw.supersedes : []), ...(Array.isArray(raw.conflicts_with) ? raw.conflicts_with : [])].filter((x) => x !== undefined);
  if (!ids.every((x) => typeof x === "string" && ID_RE.test(x))) return null;
  const { id, type, scope, subject, claim, status, confidence, created, updated } = raw;
  if (!str(id) || !id || !oneOf(TYPES, type) || !str(scope) || !SCOPE_RE.test(scope) || !str(subject) || !str(claim)
    || !oneOf(STATUSES, status) || !oneOf(CONFS, confidence) || !str(created) || !str(updated)) return null;
  if (!Array.isArray(raw.sources) || !strs(raw.supersedes) || !strs(raw.conflicts_with)) return null;
  const sources: Source[] = [];
  for (const s of raw.sources) { const p = parseSource(s); if (!p) return null; sources.push(p); }
  const m: Memory = { id, type, scope, subject, claim, status, confidence, sources, created, updated, supersedes: raw.supersedes, conflicts_with: raw.conflicts_with };
  for (const k of ["last_verified", "superseded_by", "approved_by"] as const) {
    if (raw[k] === undefined) continue;
    if (!str(raw[k])) return null;
    m[k] = raw[k];
  }
  return m;
}

/** Path relative to the vault root. The id and project name are sanitized so a hostile value cannot leave the folder. */
export function notePath(m: Memory): string {
  const file = `${m.id.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "_")}.md`;
  if (m.scope.startsWith("project:")) return `Gideon/Memory/Projects/${projectFolder(m.scope.slice(8))}/${file}`;
  return `Gideon/Memory/Global/${file}`;
}
