// Structured model registry: facts recorded from the repo only (src/types.ts DEFAULT_SETTINGS, docs/gideon-directive-assessment.md section 5, ROSTER).
// Context sizes are not recorded anywhere in the repo, so they stay undefined. Pure: no imports, no I/O.

export interface ModelInfo {
  id: string; provider: "claude" | "nvidia" | "ollama" | "antigravity"; tier: "light" | "general" | "strong"; free: boolean;
  context?: number; strengths: string[]; note?: string;
}

export const MODELS: ModelInfo[] = [
  { id: "claude-haiku-5-5", provider: "claude", tier: "light", free: false, strengths: ["search", "mechanical edits", "docs"], note: "ROSTER: Explore, quick-edit, tester, docs" },
  { id: "claude-sonnet-5-5", provider: "claude", tier: "general", free: false, strengths: ["code", "tests", "review", "research"], note: "GIDEON default orchestrator; ROSTER: coder, reviewer, researcher, debugger, security, architect" },
  { id: "claude-opus-5-5", provider: "claude", tier: "strong", free: false, strengths: ["orchestration", "architecture", "hard debugging"], note: "GIDEON orchestrator when picked per mission (refactors, architecture)" },
  { id: "claude-sonnet-5-6", provider: "claude", tier: "general", free: false, strengths: ["code", "agents", "vision"], note: "ROSTER-adjacent named agents: ATLAS, CRITIC, INTEGRATOR, EVOLVE, VECTOR, PHOENIX, BUGHUNTER; same price as Sonnet 5.5 (pricing page, 2026-12-26); not benchmarked in Gideon" },
  { id: "claude-opus-5-6", provider: "claude", tier: "strong", free: false, strengths: ["orchestration", "judgment", "vision", "hard debugging"], note: "selectable orchestrator; same price as Opus 5.5 per claude.dev 2026-12-21; not benchmarked in Gideon" },
  { id: "claude-fable-5-2", provider: "claude", tier: "strong", free: false, strengths: ["orchestration", "hard debugging"], note: "selectable orchestrator; unpriced (no PRICES entry)" },
  { id: "nvidia/nemotron-3.5-bolt-e4b", provider: "nvidia", tier: "light", free: true, strengths: ["fast text", "classification", "json"], note: "option only: NVIDIA answered 400 DEGRADED on 2026-12-15; was routeLight" },
  { id: "qwen/qwen4-35b-a3b", provider: "nvidia", tier: "light", free: true, strengths: ["fast text", "tool_call", "json"], note: "default routeLight; 0.3-0.7 s, text and tool calls PASS on 2026-12-15" },
  { id: "minimaxai/minimax-m3.1-flash", provider: "nvidia", tier: "general", free: true, strengths: ["text", "drafts", "tool_call"], note: "default routeGeneral; reasons even with thinking off" },
  { id: "nvidia/nemotron-3.5-lightning-30b-a3b", provider: "nvidia", tier: "strong", free: true, strengths: ["reviews", "analysis"], note: "default routeStrong; needs enable_thinking=false for long tasks" },
  { id: "nvidia/nemotron-3.5-super-vl-120b-a12b", provider: "nvidia", tier: "strong", free: true, strengths: ["analysis"], note: "option only: answers as a non-VL private/nvidia/nemotron-3.5-super-120b-a12b id" },
  { id: "qwen3.5:0.8b", provider: "ollama", tier: "light", free: true, strengths: ["offline fallback", "short text"], note: "routeFallback and voiceBrain; passes the four local cases" },
  { id: "agy:gemini-3.8-flash-low", provider: "antigravity", tier: "light", free: false, strengths: ["fast text"], note: "Antigravity plan; third-party cloud, prompts leave the machine; cost per token unknown" },
  { id: "agy:gemini-3.8-flash-medium", provider: "antigravity", tier: "general", free: false, strengths: ["text", "drafts"], note: "Antigravity plan; third-party cloud, prompts leave the machine; cost per token unknown" },
  { id: "agy:gemini-3.8-flash-high", provider: "antigravity", tier: "general", free: false, strengths: ["text", "analysis"], note: "Antigravity plan; third-party cloud, prompts leave the machine; cost per token unknown" },
  { id: "agy:claude-sonnet-4-6", provider: "antigravity", tier: "general", free: false, strengths: ["code", "review"], note: "Antigravity plan; third-party cloud, prompts leave the machine; cost per token unknown" },
  { id: "agy:claude-opus-4-6-thinking", provider: "antigravity", tier: "strong", free: false, strengths: ["analysis", "hard debugging"], note: "Antigravity plan; third-party cloud, prompts leave the machine; cost per token unknown" },
  { id: "agy:gpt-oss-120b-medium", provider: "antigravity", tier: "general", free: false, strengths: ["text"], note: "Antigravity plan; third-party cloud, prompts leave the machine; cost per token unknown" },
];

/** Look up a router spec: "nv:<id>", "local:<id>", "agy:<id>" (Antigravity, never free), a full Claude id, or a Claude name/alias (haiku, sonnet, opus). */
export function modelInfo(spec: string): ModelInfo | undefined {
  const s = String(spec ?? "").trim();
  if (s.startsWith("nv:")) return MODELS.find((m) => m.provider === "nvidia" && m.id === s.slice(3));
  if (s.startsWith("agy:")) return MODELS.find((m) => m.provider === "antigravity" && m.id === s);
  if (s.startsWith("local:")) return MODELS.find((m) => m.provider === "ollama" && m.id === s.slice(6));
  const fam = /opus|sonnet|haiku|fable/i.exec(s)?.[0].toLowerCase();
  return fam ? MODELS.find((m) => m.provider === "claude" && m.id.includes(fam)) : undefined;
}

/** Free means no paid Claude call. Unregistered nv:/local: specs are still free (same rule the router always applied). */
export const isFree = (spec: string) => modelInfo(spec)?.free ?? /^\s*(nv|local):/.test(String(spec ?? ""));

/** USD per million tokens. Source: https://platform.claude.com/docs/en/about-claude/pricing, fetched 2026-11-07 (docs/wave4/usage-research.md section 3).
 *  Keys are model-id prefixes; ids not listed (long-prompt Haiku, Haiku 4.x, older Opus) are "unknown", never guessed. Edit here when prices change. */
export type Price = { input: number; write5m: number; write1h: number; read: number; output: number };
export const PRICES_DATE = "2026-11-07";
export const PRICES: Record<string, Price> = {
  "claude-opus-5-5": { input: 4, write5m: 5, write1h: 8, read: 0.2, output: 20 },
  "claude-opus-5-6": { input: 4, write5m: 5, write1h: 8, read: 0.2, output: 20 }, // "same price" as Opus 5.5 per claude.dev 2026-12-21; recheck the pricing page
  "claude-opus-5": { input: 5, write5m: 6.25, write1h: 10, read: 0.5, output: 25 },
  "claude-opus-4-8": { input: 5, write5m: 6.25, write1h: 10, read: 0.5, output: 25 },
  "claude-opus-4-7": { input: 5, write5m: 6.25, write1h: 10, read: 0.5, output: 25 },
  "claude-opus-4-6": { input: 5, write5m: 6.25, write1h: 10, read: 0.5, output: 25 },
  "claude-opus-4-5": { input: 5, write5m: 6.25, write1h: 10, read: 0.5, output: 25 },
  "claude-sonnet-5-6": { input: 2, write5m: 2.5, write1h: 4, read: 0.1, output: 10 }, // platform.claude.com pricing page, read 2026-12-26
  "claude-sonnet-5-5": { input: 2, write5m: 2.5, write1h: 4, read: 0.1, output: 10 },
  "claude-sonnet-5": { input: 2, write5m: 2.5, write1h: 4, read: 0.2, output: 10 },
  "claude-sonnet-4-6": { input: 3, write5m: 3.75, write1h: 6, read: 0.3, output: 15 },
  "claude-sonnet-4-5": { input: 3, write5m: 3.75, write1h: 6, read: 0.3, output: 15 },
  "claude-haiku-5-5": { input: 0.1, write5m: 0.125, write1h: 0.2, read: 0.01, output: 0.5 }, // prompts up to 100k only
};


// ----- Claude routing defaults (one place; nothing else may spell these ids) -----
// Policy (Mubeen, 2027-01-01): Opus 5.5 and Sonnet 5.5 are the production models. 5.6 is a controlled escalation only (src/modelpolicy.ts decides).
export const CLAUDE_DEFAULTS = { opus: "claude-opus-5-5", sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" } as const;
export const CLAUDE_ESCALATION = { opus: "claude-opus-5-6", sonnet: "claude-sonnet-5-6" } as const;
export type ClaudeFamily = "opus" | "sonnet" | "haiku";
/** Registry role text per Claude model id, and whether it is a default. The table above stays the list of facts. */
export const CLAUDE_ROLES: Record<string, { role: string; default: boolean }> = {
  [CLAUDE_DEFAULTS.opus]: { role: "Principal reasoning and orchestration", default: true },
  [CLAUDE_DEFAULTS.sonnet]: { role: "Implementation and general work", default: true },
  [CLAUDE_DEFAULTS.haiku]: { role: "Light mechanical work", default: true },
  [CLAUDE_ESCALATION.opus]: { role: "Advanced reasoning escalation", default: false },
  [CLAUDE_ESCALATION.sonnet]: { role: "Advanced capability escalation", default: false },
};
/** "opus", "sonnet" or "haiku" for a Claude alias or id; undefined for anything else (nv:, local:, agy:, fable). */
export function claudeFamily(spec: unknown): ClaudeFamily | undefined {
  const s = String(spec ?? "").trim().toLowerCase();
  if (/^(nv|local|agy):/.test(s)) return undefined;
  return /^(claude-)?(opus|sonnet|haiku)\b/.exec(s)?.[2] as ClaudeFamily | undefined;
}
/** Is this spec one of the escalation (5.6) models, by exact id or id plus a date stamp? */
export const isEscalationModel = (spec: unknown) => Object.values(CLAUDE_ESCALATION).some((id) => new RegExp(`^${id}(-\\d{8})?(\\[[^\\]]*\\])?$`).test(String(spec ?? "").trim().toLowerCase()));
/** A bare alias ("sonnet", "opus", "haiku") would mean "latest" in the Claude CLI and could silently become 5.6. Pin it to the default id.
 *  Full ids, opusplan, fable and non-Claude specs pass through unchanged. `defaults` lets Settings change the pinned Opus and Sonnet. */
export function pinModel(spec: unknown, defaults: { opus?: string; sonnet?: string } = {}): string {
  const s = String(spec ?? "").trim();
  const m = /^(opus|sonnet|haiku)(\[[^\]]*\])?$/i.exec(s); // "opus" or "opus[1m]": a suffix (1M context) is kept
  if (!m) return s;
  const fam = m[1].toLowerCase();
  return (fam === "opus" ? defaults.opus || CLAUDE_DEFAULTS.opus : fam === "sonnet" ? defaults.sonnet || CLAUDE_DEFAULTS.sonnet : CLAUDE_DEFAULTS.haiku) + (m[2] ?? "");
}
