// Deterministic task classifier and routing hint. No model call. Agent names are ROSTER keys (src/mission.ts).

export type Kind = "question" | "edit" | "feature" | "bugfix" | "refactor" | "review" | "research" | "docs" | "ops";
export interface TaskClass { kind: Kind; size: "small" | "medium" | "large"; risk: "low" | "high"; reasons: string[] }

// First match wins, so order matters: specific intents before the generic ones.
const KINDS: [Kind, RegExp][] = [
  ["feature", /^\s*(add|implement|create|build|introduce)\b/i],
  ["bugfix", /\b(bug|fix|broken|crash(es|ed)?|fails?|failing|error|regression|exception|not working|doesn'?t work)\b/i],
  ["refactor", /\b(refactor|restructure|clean ?up|simplify|rename|extract|deduplicate)\b/i],
  ["review", /\b(review|audit|critique)\b/i],
  ["docs", /\b(docs?|documentation|readme|changelog|handoff)\b/i],
  ["research", /\b(research|investigate|compare|find out|look into|survey|evaluate)\b/i],
  ["ops", /\b(deploy|release|install|publish|ship|migrate|migration|backup|restart|schedule|configure|setup|set up)\b/i],
  ["feature", /\b(add|implement|create|build|support|introduce|feature|integrate)\b/i],
  ["edit", /\b(change|update|edit|tweak|replace|set|bump|typo|reword|move)\b/i],
  ["question", /^\s*(what|why|how|where|when|who|which|is|are|does|do|can|could|should|explain)\b|\?\s*$/i],
];
const RISK: [string, RegExp][] = [
  ["auth", /\b(auth(?!or(?!i[sz]))\w*|login|password|oauth|access token|auth token|bearer|jwt|api key|permission)s?\b/i],
  ["credentials/secrets", /\b(credentials?|secrets?|api[ _-]?keys?|\.env)\b/i],
  ["network", /\b(network|http|https|socket|webhook|firewall|cors)\b/i],
  ["subprocess", /\b(subprocess|spawn|exec|shell|powershell|child process|pty)\b/i],
  ["deploy", /\b(deploy\w*|release build|production|installer)\b/i],
  ["delete", /\b(delete|remove all|drop|wipe|rm -rf|purge|destroy)\b/i],
  ["migration", /\bmigrat(e|ion|ions)\b/i],
  ["payments", /\b(payments?|billing|invoice|stripe|charge|purchase)\b/i],
];

export function classifyTask(text: string): TaskClass {
  const t = String(text ?? ""), reasons: string[] = [];
  const kind = KINDS.find(([, re]) => re.test(t))?.[0] ?? "question";
  reasons.push(`kind ${kind}`);
  const n = (t.trim().match(/\S+/g) ?? []).length, files = (t.match(/\b[\w./-]+\.(ts|tsx|js|rs|json|md|css|html)\b/g) ?? []).length;
  // ponytail: word count and file mentions only; a smarter size model needs repo context.
  const size = n > 120 || files > 3 || /\b(everything|entire|all files|overhaul)\b/i.test(t) ? "large" : n > 30 || files > 1 ? "medium" : "small";
  reasons.push(`size ${size} (${n} words, ${files} files)`);
  const hits = RISK.filter(([, re]) => re.test(t)).map(([k]) => k);
  if (hits.length) reasons.push(`risk: ${hits.join(", ")}`);
  return { kind, size, risk: hits.length ? "high" : "low", reasons };
}

export interface RoutePlan { effort: "low" | "medium" | "high"; agents: string[]; tier: "light" | "general" | "strong"; rationale: string }

export function routeFor(c: TaskClass): RoutePlan {
  const base: Record<Kind, string[]> = {
    question: ["Explore"], edit: ["quick-edit"], feature: ["coder", "tester"], bugfix: ["debugger", "tester"], refactor: ["coder", "reviewer"],
    review: ["reviewer"], research: ["researcher"], docs: ["docs"], ops: ["coder"],
  };
  const agents = [...base[c.kind]];
  if (c.risk === "high") agents.push("security");
  if (c.size === "large" && (c.kind === "feature" || c.kind === "refactor")) agents.unshift("architect");
  const effort = c.risk === "high" || c.size === "large" ? "high" : c.size === "medium" || c.kind === "bugfix" ? "medium" : "low";
  const tier = effort === "high" ? "strong" : c.size === "small" && (c.kind === "question" || c.kind === "edit" || c.kind === "docs") ? "light" : "general";
  const ag = [...new Set(agents)];
  return { effort, agents: ag, tier, rationale: `${c.kind}/${c.size}/${c.risk} risk: ${ag.join(" + ")}; effort ${effort}, cheapest tier ${tier}` };
}
