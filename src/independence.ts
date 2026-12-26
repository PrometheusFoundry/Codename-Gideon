// Independence: on a risky code change, the reviewer must come from a different model family than the coder.
// Pure, so node tests can run it. mission.ts wires it in; the rule only warns unless settings.requireIndependent is on.
import { isFreeModelId } from "./budget.ts";
import { complexity } from "./complexity.ts";

const RISK = /\b(migrat\w*|schema|auth(?!or)\w*|secret|permission|credential|delete|install|deploy|concurren\w*|rewrite|refactor|rollback|data.?loss)\b/i; // whole words: "author" is not auth

export type SubModel = { type: string; model: string; status: string };
export const family = (model: string) => (isFreeModelId(model) ? "free" : /opus/i.test(model) ? "opus" : /sonnet/i.test(model) ? "sonnet" : /haiku/i.test(model) ? "haiku" : /fable/i.test(model) ? "fable" : "other");

const CODERS = new Set(["coder", "quick-edit"]);

/** A task counts as risky when its brief names a sensitive path or risky words (the same signals as complexity()). */
export const isRisky = (task: string) => RISK.test(task) || complexity(task).reasons.some((r) => r.startsWith("sensitive path"));

/** Why the review is not independent, or undefined when it is (or the rule does not apply: no risk, no code, no reviewer yet). */
export function independenceGap(task: string, subs: SubModel[]): string | undefined {
  const coders = subs.filter((s) => CODERS.has(s.type) && s.status === "done");
  const reviewers = subs.filter((s) => s.type === "reviewer" && s.status === "done");
  if (!coders.length || !reviewers.length || !isRisky(task)) return undefined;
  const used = new Set(coders.map((s) => family(s.model)));
  if (reviewers.some((r) => !used.has(family(r.model)))) return undefined;
  return `reviewer on the same model family as the coder (${[...used].join(", ")}) for a risky change`;
}
