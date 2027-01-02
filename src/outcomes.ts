// Pure helpers for the Gideon outcomes log and the warn-only dispatch check. No imports, erasable TS only.
// Below read_text's 2 MB limit (extras.rs), so the log can always be read back before an append.
export const MAX_LOG_BYTES = 1536 * 1024;
export const needsRotate = (size: number, add: number) => size + add > MAX_LOG_BYTES;

export const PERSONA: Record<string, string> = { Explore: "ORACLE", "quick-edit": "FORGE", coder: "FORGE", tester: "SENTINEL", reviewer: "SENTINEL", architect: "ATLAS", researcher: "ORACLE", "general-purpose": "GIDEON" };

/** Inspect an Agent/Task tool input. Warns, never blocks, never throws. */
export function checkDispatch(input: unknown, roster: Record<string, { model: string }>) {
  const i = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const role = typeof i.subagent_type === "string" && i.subagent_type ? i.subagent_type : "general-purpose";
  const warnings: string[] = [];
  let model: string;
  if (typeof i.model === "string" && i.model) model = i.model;
  else {
    const def = Object.prototype.hasOwnProperty.call(roster, role) ? roster[role]?.model : undefined;
    if (typeof def === "string" && def) { model = def; warnings.push("model-not-passed"); }
    else { model = "inherit"; warnings.push("no-explicit-model"); }
  }
  if (model === "inherit" && !warnings.includes("no-explicit-model")) warnings.push("inherit-model");
  if (/opus|fable/i.test(model)) warnings.push("expensive-model");
  return { role, persona: Object.prototype.hasOwnProperty.call(PERSONA, role) ? PERSONA[role] : "GIDEON", model, warnings };
}

const KINDS = ["dispatch", "mission", "review", "approver", "approval", "run", "routing"];
const APPROVAL_VERDICTS = ["approve", "human", "merged", "discarded"]; // kind "approval" only
const KEYS = ["kind", "mission", "persona", "role", "model", "verdict", "findings", "review_rounds", "gate_exit", "who", "reasons", "tokens", "warnings", "note", "task", "gea", "escalation", "secs", "cost", "score", "initial", "retries"];
export const SECRETS = [/nvapi-[A-Za-z0-9_-]{8,}/g, /sk-ant-[A-Za-z0-9_-]{8,}/g, /gh[pousr]_[A-Za-z0-9]{20,}/g, /github_pat_[A-Za-z0-9_]{20,}/g, /sk-[A-Za-z0-9_-]{16,}/g, /Bearer\s+[A-Za-z0-9._~+\/=-]{12,}/gi, /AKIA[0-9A-Z]{16}/g, /NVIDIA_API_KEY\s*[=:]\s*\S*/g];
const clean = (s: string, max: number) => {
  s = s.replace(/[\x00-\x1f\x7f]/g, "").replace(/[^\x20-\x7e]/g, "");
  for (const re of SECRETS) s = s.replace(re, "[redacted]");
  return s.slice(0, max);
};
const nat = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;
const sorted = (v: unknown): unknown => Array.isArray(v) ? v.map(sorted)
  : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted((v as Record<string, unknown>)[k])])) : v;

/** SHA-256 hex of one log line (without its newline). crypto.subtle exists in the webview and in Node. */
export const lineHash = async (line: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(line))), (b) => b.toString(16).padStart(2, "0")).join("");

/** Check the prev-hash chain. Leading lines without `prev` are a legacy prefix; from the first chained line on, each line's prev must equal the hash of the line before it.
 *  A chained line at the very start of a file (after rotation) has nothing to check against and is accepted. Detects edits, deletions and reordering; not tamper-proof against someone who rewrites every later line. */
export async function verifyChain(text: string): Promise<{ ok: boolean; firstBadLine?: number }> {
  const lines = text.split("\n").filter((l) => l.trim());
  let chained = false;
  for (let i = 0; i < lines.length; i++) {
    let prev: unknown;
    try { prev = (JSON.parse(lines[i]) as Record<string, unknown>).prev; } catch { return { ok: false, firstBadLine: i + 1 }; }
    if (prev === undefined) { if (chained) return { ok: false, firstBadLine: i + 1 }; continue; }
    if (i > 0 && prev !== await lineHash(lines[i - 1])) return { ok: false, firstBadLine: i + 1 };
    chained = true;
  }
  return { ok: true };
}

export function buildRow(partial: unknown, now: Date = new Date(), prev?: string): { ok: true; line: string } | { ok: false; error: string } {
  try {
    if (!partial || typeof partial !== "object" || Array.isArray(partial)) return { ok: false, error: "row must be an object" };
    const p = partial as Record<string, unknown>;
    for (const k of Object.keys(p)) if (!KEYS.includes(k)) return { ok: false, error: `unknown key: ${k}` };
    if (typeof p.kind !== "string" || !KINDS.includes(p.kind)) return { ok: false, error: "bad kind" };
    if (typeof p.role !== "string" || !p.role) return { ok: false, error: "role required" };
    if (typeof p.model !== "string" || !p.model) return { ok: false, error: "model required" };
    const row: Record<string, unknown> = { v: 1, ts: now.toISOString(), kind: p.kind, role: clean(p.role, 120), model: clean(p.model, 120) };
    for (const k of ["mission", "persona", "verdict", "note", "task", "gea", "escalation", "initial"]) {
      if (p[k] === undefined) continue;
      if (typeof p[k] !== "string") return { ok: false, error: `${k} must be a string` };
      row[k] = clean(p[k] as string, k === "note" ? 500 : 120);
    }
    if (p.findings !== undefined) {
      const f = p.findings as Record<string, unknown> | null;
      if (!f || typeof f !== "object" || !nat(f.blocking) || !nat(f.important) || !nat(f.minor)) return { ok: false, error: "bad findings" };
      row.findings = { blocking: f.blocking, important: f.important, minor: f.minor };
    }
    if (p.review_rounds !== undefined) { if (!nat(p.review_rounds)) return { ok: false, error: "bad review_rounds" }; row.review_rounds = p.review_rounds; }
    if (p.gate_exit !== undefined) { if (p.gate_exit !== null && !(typeof p.gate_exit === "number" && Number.isInteger(p.gate_exit))) return { ok: false, error: "bad gate_exit" }; row.gate_exit = p.gate_exit; }
    if (p.tokens !== undefined) { if (typeof p.tokens !== "number" || !Number.isFinite(p.tokens) || p.tokens < 0) return { ok: false, error: "bad tokens" }; row.tokens = p.tokens; }
    for (const k of ["secs", "score", "retries"]) if (p[k] !== undefined) { if (!nat(p[k])) return { ok: false, error: `bad ${k}` }; row[k] = p[k]; }
    if (p.cost !== undefined) { if (typeof p.cost !== "number" || !Number.isFinite(p.cost) || p.cost < 0) return { ok: false, error: "bad cost" }; row.cost = p.cost; }
    if (p.kind === "approval" && (typeof p.verdict !== "string" || !APPROVAL_VERDICTS.includes(p.verdict))) return { ok: false, error: "bad approval verdict" };
    if (p.who !== undefined) { if (p.who !== "gideon" && p.who !== "user") return { ok: false, error: "bad who" }; row.who = p.who; }
    for (const k of ["warnings", "reasons"]) {
      if (p[k] === undefined) continue;
      if (!Array.isArray(p[k]) || (p[k] as unknown[]).some((w) => typeof w !== "string")) return { ok: false, error: `bad ${k}` };
      row[k] = (p[k] as string[]).map((w) => clean(w, k === "reasons" ? 200 : 120));
    }
    if (prev) row.prev = prev;
    return { ok: true, line: JSON.stringify(sorted(row)) };
  } catch (e) { return { ok: false, error: String(e) }; }
}

export interface OutcomeIo { read(path: string): Promise<string>; write(path: string, text: string): Promise<void> }

/** Serialised appender for <repo>/.paddock/gideon-outcomes.jsonl. Never throws; rotation archives to a unique file. */
export function makeAppender(io: OutcomeIo, now: () => Date = () => new Date(), maxBytes: number = MAX_LOG_BYTES) {
  let chain: Promise<unknown> = Promise.resolve();
  const used = new Set<string>();
  return function append(repo: string, partial: unknown): Promise<void> {
    try {
      const when = now(), r0 = buildRow(partial, when);
      if (!r0.ok) { console.warn("outcome row rejected:", r0.error); return Promise.resolve(); }
      const dir = `${repo}/.paddock`, path = `${dir}/gideon-outcomes.jsonl`, add = r0.line.length + 80; // 80 = `"prev":"<64 hex>",`
      const job = chain.then(async () => {
        await io.write(`${dir}/.gitignore`, "*\n").catch(() => {});
        // Only a missing file starts a new log; any other read error skips the row rather than overwrite the log.
        let text: string | null = await io.read(path).catch((e) => (/os error 2\b/.test(String(e)) ? "" : null));
        if (text === null) throw new Error("could not read the outcomes log; row skipped");
        const last = text.split("\n").filter((l) => l.trim()).at(-1); // taken before rotation so the chain continues in the new file
        const r = buildRow(partial, when, last ? await lineHash(last) : undefined);
        if (!r.ok) return;
        if (text.length + add > maxBytes) {
          const stamp = now().toISOString().replace(/[:.]/g, "-");
          let name = `${dir}/gideon-outcomes-${stamp}.jsonl`;
          for (let n = 2; used.has(name); n++) name = `${dir}/gideon-outcomes-${stamp}-${n}.jsonl`;
          used.add(name);
          await io.write(name, text);
          text = "";
        }
        await io.write(path, text + r.line + "\n");
      }).catch((e) => console.warn("outcome log failed:", e));
      chain = job;
      return job;
    } catch (e) { console.warn("outcome log failed:", e); return Promise.resolve(); }
  };
}
