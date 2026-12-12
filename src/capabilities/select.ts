// Task facts -> capability briefs. No model call. Builds on classifyTask and routeFor (src/classify.ts); a second classifier is not written.
import { classifyTask, routeFor, type TaskClass } from "../classify.ts";
import { active, type Capability } from "./registry.ts";
import mstack from "./mstack.ts";
import pstack from "./pstack.ts";
import gstack from "./gstack.ts";
import astack from "./astack.ts";

export const MANIFESTS = [mstack, pstack, gstack, astack];
export const MAX_SELECTED = 3;
export type Level = 0 | 1 | 2 | 3;

// Always risk: .env*, secrets, .github. Other risk names match a whole directory or a file stem prefix (so src/whooks.ts is not a match), and not inside docs.
const ALWAYS = /(^|[\\/])(\.github[\\/]|\.env|secrets?([\\/.]|$))/i;
const RISK = /(^|[\\/])src-tauri[\\/]|(^|[\\/])hooks?[\\/]|(^|[\\/_.-])(hooks?|approval|guard|budget|settings|installer)[^\\/]*$|(^|[\\/])(package(-lock)?\.json|Cargo\.(toml|lock))$|\.rs$/i;
const RISK_WORDS = /\b(merge|push|rebase|force)\b/i;
const KNOWN = /\.(ts|tsx|js|mjs|rs|css|html|json|md|txt|ya?ml|toml)$/i, DOC = /\.(md|txt)$|(^|[\\/])docs[\\/]/i;

/** R0 docs, R1 small fix, R2 feature or several files, R3 risk word or risk path. A file type this table does not know raises the level by one. */
export function riskLevel(task: TaskClass, files: string[] = [], text = ""): Level {
  if (task.risk === "high" || RISK_WORDS.test(text) || files.some((f) => ALWAYS.test(f) || (!DOC.test(f) && RISK.test(f)))) return 3;
  const docsOnly = files.length > 0 && files.every((f) => DOC.test(f));
  let l: Level = docsOnly || (!files.length && ["docs", "question", "research", "review"].includes(task.kind)) ? 0
    : task.size === "small" && ["edit", "bugfix"].includes(task.kind) ? 1 : 2;
  if (!docsOnly && files.some((f) => !KNOWN.test(f))) l = Math.min(3, l + 1) as Level;
  return l;
}

/** At most MAX_SELECTED capabilities that have a brief and a role the router already sends this task to. None at R0, except that a review task still gets its review checklist.
 *  Order: capabilities with a `when` first (candidates() has already checked it against the text), then each routed agent gets one brief before any gets a second, ties in manifest order.
 *  A capability belongs to the first of its roles the router routes to. */
export function selectCapabilities(task: TaskClass, level: Level, caps: Capability[]): Capability[] {
  return owned(task, level, caps).map((x) => x.c);
}
function owned(task: TaskClass, level: Level, caps: Capability[]) {
  if (level === 0 && task.kind !== "review") return [];
  const agents = routeFor(task).agents, seen: Record<string, number> = {};
  return caps.map((c, i) => ({ c, i, own: c.roles.find((r) => agents.includes(r)) })).filter((x) => x.c.brief && x.own && !x.c.skipKinds?.includes(task.kind))
    .sort((a, b) => Number(!a.c.when) - Number(!b.c.when) || a.i - b.i)
    .map((x) => ({ ...x, w: Number(!x.c.when), rank: seen[x.own!] = (seen[x.own!] ?? -1) + 1 }))
    .sort((a, b) => a.w - b.w || a.rank - b.rank || a.i - b.i).slice(0, MAX_SELECTED);
}

/** Text to append to a dispatch, or "" when nothing is selected. One line: the brief goes into a console. Each brief names the role that owns it. */
export function hint(task: TaskClass, level: Level, caps: Capability[]): string {
  const s = owned(task, level, caps);
  return s.length ? ` | Capability briefs (R${level}): Pass each brief to the named sub-agent in its dispatch; do not do it yourself (a brief for an agent you do not dispatch is dropped): ${s.map((x) => `[${x.own}] ${x.c.id}: ${x.c.brief}`).join(" ").replace(/\s+/g, " ")}` : "";
}

/** Active capabilities whose `when` pattern, if any, matches the task text. */
export const candidates = (text: string, disabled: string[] = []): Capability[] => active(MANIFESTS, disabled).filter((c) => !c.when || c.when.test(text));

export const engineeringHint = (text: string, files?: string[], disabled: string[] = []): string => {
  const t = classifyTask(text);
  return hint(t, riskLevel(t, files, text), candidates(text, disabled));
};
