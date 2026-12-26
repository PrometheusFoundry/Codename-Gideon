// Wrappers that present the existing call paths as providers (T3 Code plan, unit T4). Pure: the caller passes the real call function, so this file imports nothing from the router or Tauri.
// No behaviour change: each wrapper forwards the prompt and reports the model it was built for. A caller that falls back must do it visibly and build a different provider (invariant 6).
import { fromAsk, type Provider } from "./provider.ts";

/** A Claude path (router's `claude` callback, or a CLI call). Can use tools, a terminal and checkpoints when the caller says so. */
export const claudeProvider = (model: string, call: (model: string, prompt: string) => Promise<string>, caps: { streaming?: boolean; terminal?: boolean; checkpoints?: boolean; tools?: boolean } = { tools: true }): Provider =>
  fromAsk(`claude:${model}`, "claude", caps, async (prompt) => ({ text: await call(model, prompt), model }));

/** A free model (NVIDIA, local Qwen). Text only: declare() strips tools, terminal and checkpoints whatever is passed (invariant 5). */
export const freeProvider = (model: string, call: (model: string, prompt: string) => Promise<string>): Provider =>
  fromAsk(`free:${model}`, "free", { streaming: false }, async (prompt) => ({ text: await call(model, prompt), model }));
