// Deterministic plan and handoff checks (mstack ideas, written for Gideon's own formats). Pure, no model call, no I/O.
// Each returns a list of problems; an empty list means the text passes. Callers log them as warnings and never block.
import { SECRETS } from "../outcomes.ts";

const str = (v: unknown) => typeof v === "string" ? v.trim() : "";

/** Orchestrator plan: the JSON object parsePlan reads ({"summary", "workers": [...]}), with or without text around it. */
export function checkPlan(text: string): string[] {
  const t = String(text ?? ""), a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b < a) return ["no JSON plan object found"];
  let p: { workers?: unknown };
  try { p = JSON.parse(t.slice(a, b + 1)); } catch (e) { return [`plan is not valid JSON: ${(e as Error).message.slice(0, 80)}`]; }
  if (!Array.isArray(p.workers) || !p.workers.length) return ["plan has no workers"];
  const out: string[] = [], ids = new Set<string>(), deps = new Map<string, string[]>();
  p.workers.forEach((w: Record<string, unknown>, i: number) => {
    const id = str(w?.id) || `#${i + 1}`, at = (s: string) => out.push(`worker ${id}: ${s}`);
    if (ids.has(id)) at("duplicate id"); ids.add(id);
    if (!str(w?.task) && !str(w?.title)) at("no task or title");
    if (!Array.isArray(w?.acceptance) || !w.acceptance.some((x) => str(x))) at("no acceptance criteria");
    if (!str(w?.verify)) at("no verify step");
    deps.set(id, Array.isArray(w?.depends_on) ? w.depends_on.map(String) : []);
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
const PLACEHOLDER = /<(?:goal|what|path|files?|name|sha|command|branch|todo)\b[^<>\n]*>|\b(?:TBD|FIXME)\b/i;

/** Handoff brief between agents: not empty, covers goal, done, left and files, no leftover placeholder, no secret. Never echoes a secret value. */
export function checkHandoff(text: string): string[] {
  const t = String(text ?? "");
  if (!t.trim()) return ["handoff is empty"];
  const out: string[] = [];
  if (t.trim().length < 80) out.push("handoff is too short to carry a task (under 80 characters)");
  for (const [re, what] of NEED) if (!re.test(t)) out.push(`handoff does not say ${what}`);
  if (PLACEHOLDER.test(t)) out.push("handoff still has a placeholder");
  t.split(/\r?\n/).forEach((line, i) => { if (SECRETS.some((re) => new RegExp(re.source, re.flags.replace("g", "")).test(line))) out.push(`line ${i + 1} looks like a secret; name it, never paste it`); });
  return out;
}
