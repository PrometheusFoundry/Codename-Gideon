// Local llama-server tiers for bounded, read-only jobs (text in, text out; never files or tools). The tier table is
// configurable: Settings.localTiers is a JSON object merged over DEFAULT_LOCAL_TIERS. There is no remote fallback here.
export type LocalTier = { port: number; model: string; timeoutSecs: number; maxTokens: number; expect?: string };

// Ports match the Desktop gideon.config.json: 8091 always-on small model; 8092 is shared, one big model loaded at a time.
export const DEFAULT_LOCAL_TIERS: Record<string, LocalTier> = {
  parallel_worker: { port: 8091, model: "unsloth/Qwen3.5-4B-GGUF:UD-Q4_K_XL", timeoutSecs: 90, maxTokens: 1024 },
  dispatch_fast: { port: 8092, model: "gemma-4-E4B-it-qat-UD-Q4_K_XL", timeoutSecs: 60, maxTokens: 512 },
  forge_heavy: { port: 8092, model: "Qwen3.5-9B-UD-Q4_K_XL", timeoutSecs: 180, maxTokens: 1024 },
  sherlock_prose: { port: 8092, model: "gemma-4-12b-it-UD-Q5_K_XL", timeoutSecs: 240, maxTokens: 1024 },
};

/** Only these loopback ports may be called (mirrored in scope.rs post_url_allowed). */
export const LOCAL_PORTS = [8091, 8092];

export function localTiers(override?: string): Record<string, LocalTier> {
  const out = { ...DEFAULT_LOCAL_TIERS };
  if (!override?.trim()) return out;
  let o: unknown;
  try { o = JSON.parse(override); } catch { throw new Error("Settings.localTiers is not valid JSON."); }
  if (!o || typeof o !== "object" || Array.isArray(o)) throw new Error("Settings.localTiers must be a JSON object.");
  for (const [k, v] of Object.entries(o as Record<string, Partial<LocalTier>>)) {
    const base = out[k];
    const t = { ...(base ?? { timeoutSecs: 120, maxTokens: 1024 }), ...v } as LocalTier;
    if (!LOCAL_PORTS.includes(t.port)) throw new Error(`Local tier ${k}: port ${t.port} is not allowed (${LOCAL_PORTS.join(", ")}).`);
    if (!t.model) throw new Error(`Local tier ${k} has no model.`);
    out[k] = t;
  }
  return out;
}

/** The tier's server reported a different model than the tier expects: refuse, never answer from the wrong one. */
export function checkServed(tier: string, t: LocalTier, served: unknown) {
  if (t.expect && typeof served === "string" && served && !served.includes(t.expect))
    throw new Error(`Local tier ${tier} expects "${t.expect}" but port ${t.port} serves "${served}". Start the right model first.`);
}
