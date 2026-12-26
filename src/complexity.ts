// Advice for DISPATCH: how hard is this brief? Pure. The score is logged with each dispatch and changes no route and no model.
// Inputs are plain text. Sensitive paths come from the merge gate's own list (approval.ts), so there is one definition.
import { humanPathHits } from "./approval.ts";

export type Complexity = { score: number; level: "simple" | "normal" | "complex"; reasons: string[] };
const PATH = /(?:[\w.-]+[\\/])+[\w.-]+\.\w{1,5}|\b[\w-]+\.(?:tsx?|rs|mjs|cjs|js|json|toml|md|ya?ml|css|html)\b/g;
const RISK = /migrat|schema|auth|secret|permission|credential|delete|install|deploy|concurren|rewrite|refactor|rollback|data.?loss/i;

export function complexity(text: unknown): Complexity {
  const t = String(text ?? ""), reasons: string[] = [];
  let score = 0;
  const files = [...new Set((t.match(PATH) ?? []).map((f) => f.replace(/\\/g, "/")))];
  const n = files.length, byFiles = n === 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 6 ? 3 : 4;
  if (byFiles) { score += byFiles; reasons.push(`${n} file${n === 1 ? "" : "s"} named`); }
  const hits = humanPathHits(files);
  if (hits.length) { score += 3; reasons.push(`sensitive path: ${hits[0]}`); }
  if (/\b(test|spec|gate|regression)\b/i.test(t)) { score += 1; reasons.push("tests or gate involved"); }
  if (RISK.test(t)) { score += 2; reasons.push("risky wording"); }
  const bySize = t.length > 4000 ? 2 : t.length > 1500 ? 1 : 0;
  if (bySize) { score += bySize; reasons.push(`long brief (${t.length} characters)`); }
  score = Math.min(10, score);
  return { score, level: score <= 3 ? "simple" : score <= 6 ? "normal" : "complex", reasons };
}

const RANK = ["haiku", "sonnet", "opus", "fable"];
const rank = (m: unknown) => RANK.findIndex((r) => String(m ?? "").toLowerCase().includes(r));
/** "haiku>opus" when the model GIDEON chose is a step above the role's roster model; undefined when equal, lower or unknown. */
export function escalation(rosterModel: unknown, chosen: unknown): string | undefined {
  const a = rank(rosterModel), b = rank(chosen);
  return a >= 0 && b > a ? `${RANK[a]}>${RANK[b]}` : undefined;
}
