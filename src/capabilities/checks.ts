// Deterministic plan and handoff checks (mstack ideas, written for Gideon's own formats). Pure, no model call, no I/O.
// Each returns a list of problems; an empty list means the text passes. Callers log them as warnings and never block.
import { SECRETS } from "../outcomes.ts";

// Regexes below run on at most this many characters of a line, so one huge line cannot stall the app (shortcut: a claim or placeholder past it is not seen).
const MAXLINE = 500;
const clip = (t: string) => t.split(/\r?\n/).map((l) => l.slice(0, MAXLINE));
// Hidden text: control characters, zero-width and bidi marks can carry instructions a reader cannot see (SHIT dispatch-check idea; AI security: hidden-text injection).
// Tab, newline and carriage return are normal. Reported by kind and count only, never echoed.
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
/** How many hidden characters the text holds. */
export const hiddenChars = (t: unknown): number => (String(t ?? "").match(HIDDEN) ?? []).length;
const str = (v: unknown) => typeof v === "string" ? v.trim() : "";
// Same id rule as parsePlan in src/orchestrator.ts (not importable: it pulls in the app).
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "w";

/** Orchestrator plan: the JSON object parsePlan reads ({"summary", "workers": [...]}), with or without text around it. */
export function checkPlan(text: string): string[] {
  const t = String(text ?? ""), a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b < a) return ["no JSON plan object found"];
  let p: { workers?: unknown };
  try { p = JSON.parse(t.slice(a, b + 1)); } catch (e) { return [`plan is not valid JSON: ${(e as Error).message.slice(0, 80)}`]; }
  if (!Array.isArray(p.workers) || !p.workers.length) return ["plan has no workers"];
  const out: string[] = [], ids = new Set<string>(), deps = new Map<string, string[]>();
  p.workers.forEach((w: Record<string, unknown>, i: number) => {
    const id = slug(String(w?.id || `w${i + 1}`)), at = (s: string) => out.push(`worker ${id}: ${s}`);
    if (ids.has(id)) at("duplicate id"); ids.add(id);
    if (!str(w?.task) && !str(w?.title)) at("no task or title");
    const hid = hiddenChars(w?.task) + hiddenChars(w?.title) + (Array.isArray(w?.acceptance) ? w.acceptance.reduce((n: number, x: unknown) => n + hiddenChars(x), 0) : 0);
    if (hid) at(`${hid} hidden character${hid === 1 ? "" : "s"} (control, zero-width or bidi) in the task text`);
    if (!Array.isArray(w?.acceptance) || !w.acceptance.some((x) => str(x))) at("no acceptance criteria");
    deps.set(id, Array.isArray(w?.depends_on) ? w.depends_on.map((x: unknown) => slug(String(x))) : []);
  });
  for (const [id, d] of deps) for (const x of d) if (x === id) out.push(`worker ${id}: depends on itself`); else if (!ids.has(x)) out.push(`worker ${id}: depends on unknown worker ${x}`);
  const state = new Map<string, 1 | 2>(); // 1 = on the current path, 2 = done
  const cyc = (id: string): boolean => {
    if (state.get(id) === 1) return true;
    if (state.get(id) === 2) return false;
    state.set(id, 1);
    const hit = (deps.get(id) ?? []).some((x) => x !== id && deps.has(x) && cyc(x));
    state.set(id, 2);
    return hit;
  };
  if ([...deps.keys()].some(cyc)) out.push("workers depend on each other in a cycle");
  return out;
}

const NEED: [RegExp, string][] = [
  [/\b(goal|task|objective)\b/i, "the goal"], [/\b(done|completed|finished|so far)\b/i, "what is done"],
  [/\b(left|remaining|next|to do|todo)\b/i, "what is left"], [/\b(files?|paths?)\b|[\w-]+\.[a-z]{1,4}\b/i, "the key files"],
];
const PLACEHOLDER = /<(?:goal|what|path|files?|sha|command|branch|todo)\b[^<>\n]*>|\b(?:TBD|FIXME)\b/i;

/** Handoff brief between agents: not empty, covers goal, done, left and files, no leftover placeholder, no secret. Never echoes a secret value. */
export function checkHandoff(text: string): string[] {
  const t = String(text ?? "");
  if (!t.trim()) return ["handoff is empty"];
  const out: string[] = [], c = clip(t).join("\n");
  if (t.trim().length < 80) out.push("handoff is too short to carry a task (under 80 characters)");
  for (const [re, what] of NEED) if (!re.test(c)) out.push(`handoff does not say ${what}`);
  if (PLACEHOLDER.test(c)) out.push("handoff still has a placeholder");
  const hid = hiddenChars(t);
  if (hid) out.push(`handoff has ${hid} hidden character${hid === 1 ? "" : "s"} (control, zero-width or bidi)`);
  // Secrets are scanned in overlapping windows, so a long line is checked end to end without a slow match.
  t.split(/\r?\n/).forEach((line, i) => { const hit = (w: string) => SECRETS.some((re) => new RegExp(re.source, re.flags.replace("g", "")).test(w)); let found = false; for (let a = 0; !found && a < Math.max(1, line.length); a += MAXLINE - 100) found = hit(line.slice(a, a + MAXLINE)); if (found) out.push(`line ${i + 1} looks like a secret; name it, never paste it`); });
  return out;
}

const CLAIM = /\b(red[- ]green|failing[- ]first|test[- ]first|tdd|watched it fail|saw it fail|failed first)\b/i;
const runs = (lines: string[], re: RegExp) => lines.flatMap((l, i) => { const m = re.exec(l); return m ? [{ i, name: m[1].trim().toLowerCase() }] : []; });
const FAIL = /^\s*(?:not ok \d+ - |[\u2716\u2717\u00d7] |FAIL[: ]+)(.+?)\s*(?:\(\d[^)]*\))?\s*(?:#.*)?$/;
const PASS = /^\s*(?:ok \d+ - |[\u2714\u2713] |PASS[: ]+)(.+?)\s*(?:\(\d[^)]*\))?\s*(?:#.*)?$/;

/** Did a report show one named test failing and, later, the same test passing? Reads TAP, spec-reporter and FAIL/PASS lines.
 *  Limit: this is text evidence only. It cannot tell a pasted or invented run from a real one, or that the test checks the change;
 *  it only stops a bare claim of red-green from reading as proof. A report that claims it without both runs is "unproven". */
export function redGreen(report: string): "proven" | "unproven" | "not claimed" {
  const t = typeof report === "string" ? report : "", lines = clip(t).filter((l) => !/#\s*(skip|todo)\b/i.test(l)), pass = runs(lines, PASS);
  if (runs(lines, FAIL).some((f) => pass.some((p) => p.i > f.i && p.name === f.name))) return "proven";
  return CLAIM.test(lines.join("\n")) ? "unproven" : "not claimed";
}
