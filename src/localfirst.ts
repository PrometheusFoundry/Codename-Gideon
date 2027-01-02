// Local-first answering for read-only questions (Mubeen, 2027-01-02): the best local model first; if it cannot answer,
// Sonnet; if that cannot, Opus. Pure: the caller supplies the ask function. Every step up is reported in `steps`, never silent.
import { defaultFor, DEFAULT_POLICY, type RoutingPolicy } from "./modelpolicy.ts";

export const CANNOT = "CANNOT_ANSWER";
/** The local model is told how to say "I can't": a plain marker beats guessing from a weak answer. */
export const localPrompt = (prompt: string) => `If you cannot answer this reliably, reply with exactly ${CANNOT} and nothing else.\n\n${prompt}`;

export type Step = { model: string; ok: boolean; why?: string };
export type FirstResult = { model: string; text: string; steps: Step[] };

/** Local "best" tier, then Sonnet, then Opus (policy defaults, never 5.6). freeOnly ends the chain after the local step. */
export const localFirstOrder = (best: string, freeOnly: boolean, p: RoutingPolicy = DEFAULT_POLICY) =>
  [`llama:${best}`, ...(freeOnly ? [] : [defaultFor("sonnet", p), defaultFor("opus", p)])];

export async function askLocalFirst(order: string[], prompt: string, ask: (model: string, prompt: string) => Promise<string>): Promise<FirstResult> {
  const steps: Step[] = [];
  for (const m of order) {
    try {
      const text = (await ask(m, m.startsWith("llama:") ? localPrompt(prompt) : prompt)).trim();
      if (!text) throw new Error("empty answer");
      if (text.startsWith(CANNOT)) throw new Error("the model said it cannot answer");
      steps.push({ model: m, ok: true });
      return { model: m, text, steps };
    } catch (e) { steps.push({ model: m, ok: false, why: String((e as Error)?.message ?? e).slice(0, 300) }); }
  }
  throw new Error(`No model could answer: ${steps.map((s) => `${s.model}: ${s.why}`).join("; ")}`);
}
