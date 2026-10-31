// What the local voice brain may answer. Pure, no imports, so node tests can run it.
// Measured 2026-10-31 on qwen3.5:0.8b and 2b with the full action prompt: wrong JSON shape, or "I'll run those tests"
// with no action attached. So small local models only chat; anything that could be a board command goes to the planner.
const COMMAND = /\b(open|start|spawn|launch|add|create|make|new|note|send|tell|ask|stop|kill|close|focus|show|run|loop|hand ?off|board|console|terminal|agent|team)\b/i;
export const looksLikeCommand = (said: string) => COMMAND.test(said);

export const chatPrompt = (recent: string, said: string) => `You are Gideon, a friendly female assistant. The user speaks to you.
${recent}User said: ${JSON.stringify(said)}
Answer in at most three short sentences, warm and natural, no lists or markdown, in the user's language.
Respond with only this JSON: {"reply": "..."}`;

/** The spoken reply from a local model's answer, or "" so the planner takes over. Local answers never carry actions. */
export function chatReply(text: string): string {
  try {
    const p = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    return typeof p?.reply === "string" ? p.reply.trim() : "";
  } catch { return ""; }
}
