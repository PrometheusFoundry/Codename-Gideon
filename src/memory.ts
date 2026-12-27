// Memory shapes and the event-chain hash. The memory gate (propose, decide, approve, recall) runs in Rust: src-tauri/gideon-core.
// Kept here: what the UI reads synchronously (types, mdSafe, redactMore) and the reference scripts/check.mjs is tested against (hashOf, eventLine, verifyChain, serialize; tests/check-vault.test.ts).

export type MemType = "fact" | "decision" | "preference" | "instruction" | "lesson" | "pattern";
export type MemStatus = "proposed" | "verified" | "inferred" | "conflicted" | "superseded" | "retracted";
export type SourceKind = "user" | "test" | "code" | "doc" | "web" | "agent";
export type Confidence = "high" | "medium" | "low";
export type Source = { kind: SourceKind; ref: string; agent?: string; model?: string; task?: string; session?: string; at: string };
export type Memory = {
  id: string; type: MemType; scope: string; subject: string; claim: string; status: MemStatus; confidence: Confidence;
  sources: Source[]; created: string; updated: string; last_verified?: string; supersedes: string[]; superseded_by?: string;
  conflicts_with: string[]; approved_by?: string;
  /** When the fact was true (YYYY-MM-DD). */
  valid_from?: string; valid_to?: string;
};
export type Proposal = { type: MemType; scope: string; subject: string; claim: string; source: Omit<Source, "at">; confidence?: Confidence; approved_by?: string };
export type MemOp = "create" | "merge" | "supersede" | "conflict" | "retract" | "resolve" | "reject" | "approve" | "undo" | "keep-both";
export type MemEvent = { at: string; op: MemOp; id: string; subject: string; by: string; task?: string; note?: string; prev: string; hash: string };

/** Markdown that Obsidian would act on (links, embeds, HTML, code) is shown as text in a note body or the index. */
export const mdSafe = (s: string) => s.replace(/[\\[\]<>`!$]/g, (c) => `\\${c}`);

/** Shapes that are refused outright in a claim or ref (on top of SECRETS): a memory is never the place for a credential. */
const MORE_SECRETS = [/\b(password|passwd|pwd)\s*[=:]\s*\S+/i, /\b(secret|token|api[_-]?key)\s*[=:]\s*(?=\S*\d)\S{4,}/i, /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/, /\bxox[abposr]-[A-Za-z0-9-]{10,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/];

/** Redacts the MORE_SECRETS shapes (SECRETS are redacted by the caller). */
export const redactMore = (s: string) => MORE_SECRETS.reduce((t, re) => t.replace(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"), "[redacted]"), s);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);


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

const FIELDS = ["id", "type", "scope", "subject", "claim", "status", "confidence", "sources", "created", "updated", "last_verified", "supersedes", "superseded_by", "conflicts_with", "approved_by", "valid_from", "valid_to"] as const;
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
