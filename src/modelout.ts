// Strict parser for model verdict lines. Model replies are untrusted. No imports, erasable TS only.
export interface VerdictSpec { labels: readonly string[]; keys: readonly string[]; maxBytes?: number; maxIssues?: number; maxIssueChars?: number }
export type VerdictResult = { ok: true; value: Record<string, unknown> } | { ok: false; reason: string };

const CANDIDATE = /\{[^{}]*"verdict"[^{}]*(\[[^\]]*\][^{}]*)?\}/g;
const STRIP = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g; // C0/C1, zero-width, bidi marks and controls, BOM
const PERMISSIVE = new Set(["pass", "approve"]);
const fail = (reason: string): VerdictResult => ({ ok: false, reason });

/** Top-level keys of a flat JSON object text, in order (duplicates kept). Strings inside arrays are skipped. */
function topKeys(s: string): string[] {
  const keys: string[] = [];
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "[") depth++;
    else if (c === "]") depth--;
    else if (c === '"') {
      let j = i + 1;
      while (j < s.length && s[j] !== '"') j += s[j] === "\\" ? 2 : 1;
      if (depth === 0) {
        let k = j + 1;
        while (k < s.length && /\s/.test(s[k])) k++;
        if (s[k] === ":") keys.push(JSON.parse(s.slice(i, j + 1)) as string);
      }
      i = j;
    }
  }
  return keys;
}

const tailBytes = (text: string, max: number) => {
  const bytes = new TextEncoder().encode(text);
  return bytes.length <= max ? text : new TextDecoder().decode(bytes.slice(bytes.length - max));
};

export function parseVerdictLine(text: unknown, spec: VerdictSpec): VerdictResult {
  try {
    if (typeof text !== "string") return fail("not_text");
    const window = tailBytes(text, spec.maxBytes ?? 65536);
    const all = [...window.matchAll(CANDIDATE)].map((m) => m[0]);
    if (!all.length) return fail("no_verdict");
    const last = all[all.length - 1];

    const lastVerdict = verdictOf(last);
    if (lastVerdict !== undefined && PERMISSIVE.has(lastVerdict) && spec.labels.includes(lastVerdict)) {
      for (const s of all.slice(0, -1)) {
        const v = verdictOf(s);
        if (v !== undefined && v !== lastVerdict && spec.labels.includes(v)) return fail("ambiguous");
      }
    }

    let keys: string[];
    let obj: unknown;
    try { keys = topKeys(last); obj = JSON.parse(last); } catch { return fail("malformed"); }
    if (new Set(keys).size !== keys.length) return fail("duplicate_key");
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return fail("malformed");
    const rec = obj as Record<string, unknown>;
    if (Object.keys(rec).some((k) => !spec.keys.includes(k))) return fail("unknown_key");

    if (typeof rec.verdict !== "string" || !spec.labels.includes(rec.verdict)) return fail("closed_label");
    const value: Record<string, unknown> = { verdict: rec.verdict };
    if ("issues" in rec) {
      const iss = rec.issues;
      if (!Array.isArray(iss) || iss.some((x) => typeof x !== "string")) return fail("bad_issues");
      const maxChars = spec.maxIssueChars ?? 400;
      value.issues = (iss as string[]).slice(0, spec.maxIssues ?? 20).map((x) => Array.from(x.replace(STRIP, "")).slice(0, maxChars).join(""));
    }
    if ("confidence" in rec) {
      if (typeof rec.confidence !== "string" && typeof rec.confidence !== "number") return fail("bad_confidence");
      value.confidence = rec.confidence;
    }
    return { ok: true, value };
  } catch {
    return fail("malformed");
  }
}

function verdictOf(s: string): string | undefined {
  try { const v = (JSON.parse(s) as { verdict?: unknown }).verdict; return typeof v === "string" ? v : undefined; } catch { return undefined; }
}
