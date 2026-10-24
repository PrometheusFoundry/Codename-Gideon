import { invoke } from "@tauri-apps/api/core";
import type { Settings } from "./types";

// Gideon's model router: light / general / strong work goes to the model Settings names for that tier.
// Models are "nv:<NVIDIA Build id>" (free endpoints, key read by the Rust core only), "local:<Ollama name>", or a Claude
// model run headless (`claude -p`). NVIDIA models must be in the user's enabled list; there is never a paid fallback.

export type Tier = "light" | "general" | "strong";
export const TIERS: Tier[] = ["light", "general", "strong"];
export const isExternal = (m: string) => m.startsWith("local:") || m.startsWith("nv:");

const enabledNv = (s: Settings) => String(s.nvidiaModels ?? "").split(",").map((x) => x.trim()).filter(Boolean);
export const routeFor = (s: Settings, tier: Tier) => String({ light: s.routeLight, general: s.routeGeneral, strong: s.routeStrong }[tier] ?? "").trim();
export const nvidiaReady = () => invoke<boolean>("nvidia_key").catch(() => false);
let nvEnabled: string[] = [];
/** NVIDIA models offered in model pickers: only the enabled ones, and only when NVIDIA_API_KEY is set. */
export async function loadNvidiaModels(s: Settings) { nvEnabled = (await nvidiaReady()) ? enabledNv(s) : []; return nvEnabled; }
export const nvidiaModels = () => nvEnabled;

/** One prompt to a local Ollama model (no tools: everything it needs is in the prompt). */
export async function ollama(model: string, prompt: string) {
  const body = JSON.stringify({ model, stream: false, think: false, messages: [{ role: "user", content: prompt }], options: { num_ctx: 16384 } });
  const raw = await invoke<string>("http_post_json", { url: "http://localhost:11434/api/chat", key: "", body, timeoutSecs: 900 });
  return String(JSON.parse(raw).message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

/** One prompt to an NVIDIA Build free endpoint. Reasoning text (reasoning_content) is dropped, never taken as the answer. */
export async function nvidia(s: Settings, model: string, prompt: string, maxTokens = 4096) {
  if (!enabledNv(s).includes(model)) throw new Error(`NVIDIA model ${model} is not enabled (Settings → Model router).`);
  // Reasoning off: with it on, lightning/minimax/super-vl spent the whole budget thinking and returned nothing on a code review (2026-10-24).
  const body = JSON.stringify({ model, messages: [{ role: "user", content: prompt }], max_tokens: maxTokens, temperature: 0.2, stream: false, chat_template_kwargs: { enable_thinking: false } });
  const raw = await invoke<string>("nvidia_post", { path: "chat/completions", body, timeoutSecs: 600 });
  return String(JSON.parse(raw).choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

/** Run a text-only prompt on any external model string ("nv:…" or "local:…"). */
export function askExternal(s: Settings, model: string, prompt: string) {
  return model.startsWith("nv:") ? nvidia(s, model.slice(3), prompt) : ollama(model.slice(6), prompt);
}

/** A tier's model, then the free fallback (Settings) if that fails. A Claude route runs `claude -p` and uses the plan. */
export async function askTier(s: Settings, tier: Tier | string, prompt: string, claude: (model: string, prompt: string) => Promise<string>) {
  const want = TIERS.includes(tier as Tier) ? routeFor(s, tier as Tier) : tier;
  if (!want) throw new Error(`No model set for ${tier} (Settings → Model router).`);
  const run = (m: string) => (isExternal(m) ? askExternal(s, m, prompt) : claude(m, prompt));
  try { return { model: want, text: await run(want) }; } catch (e) {
    const fb = String(s.routeFallback ?? "").trim();
    if (!fb || fb === want || !isExternal(fb)) throw e;
    return { model: fb, text: await run(fb), note: `${want} failed (${String(e).slice(0, 120)}); used ${fb}` };
  }
}

/** Live check of the router: the NVIDIA catalog, then one tiny call per enabled model, with latency. */
export async function testModels(s: Settings) {
  const rows: string[] = [];
  if (!(await nvidiaReady())) rows.push("NVIDIA: NVIDIA_API_KEY is not set for Paddock (set it in your Windows user environment, then restart Paddock).");
  else {
    const listed = await invoke<string>("nvidia_post", { path: "models", body: null, timeoutSecs: 30 })
      .then((r) => new Set<string>((JSON.parse(r).data ?? []).map((m: { id: string }) => m.id))).catch((e) => String(e));
    for (const m of enabledNv(s)) {
      const t0 = performance.now();
      const ok = await nvidia(s, m, "Reply with exactly: OK", 16).then((x) => `ok "${x.slice(0, 20)}"`).catch((e) => `failed: ${String(e).slice(0, 140)}`);
      rows.push(`nv:${m} — ${typeof listed === "string" ? "catalog unreachable" : listed.has(m) ? "in catalog" : "NOT in catalog"} — ${ok} — ${Math.round(performance.now() - t0)} ms`);
    }
  }
  for (const t of TIERS) rows.push(`${t} → ${routeFor(s, t) || "(not set)"}`);
  return rows.join("\n");
}
