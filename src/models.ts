// Structured model registry: facts recorded from the repo only (src/types.ts DEFAULT_SETTINGS, docs/gideon-directive-assessment.md section 5, ROSTER).
// Context sizes are not recorded anywhere in the repo, so they stay undefined. Pure: no imports, no I/O.

export interface ModelInfo {
  id: string; provider: "claude" | "nvidia" | "ollama"; tier: "light" | "general" | "strong"; free: boolean;
  context?: number; strengths: string[]; note?: string;
}

export const MODELS: ModelInfo[] = [
  { id: "claude-haiku-5-5", provider: "claude", tier: "light", free: false, strengths: ["search", "mechanical edits", "docs"], note: "ROSTER: Explore, quick-edit, tester, docs" },
  { id: "claude-sonnet-5-5", provider: "claude", tier: "general", free: false, strengths: ["code", "tests", "review", "research"], note: "ROSTER: coder, reviewer, researcher, debugger, security" },
  { id: "claude-opus-5-5", provider: "claude", tier: "strong", free: false, strengths: ["orchestration", "architecture", "hard debugging"], note: "GIDEON orchestrator; ROSTER: architect" },
  { id: "nvidia/nemotron-3.5-bolt-e4b", provider: "nvidia", tier: "light", free: true, strengths: ["fast text", "classification", "json"], note: "default routeLight; 0.24-0.55 s in the 2026-10-24 matrix" },
  { id: "minimaxai/minimax-m3.1-flash", provider: "nvidia", tier: "general", free: true, strengths: ["text", "drafts", "tool_call"], note: "default routeGeneral; reasons even with thinking off" },
  { id: "nvidia/nemotron-3.5-lightning-30b-a3b", provider: "nvidia", tier: "strong", free: true, strengths: ["reviews", "analysis"], note: "default routeStrong; needs enable_thinking=false for long tasks" },
  { id: "nvidia/nemotron-3.5-super-vl-120b-a12b", provider: "nvidia", tier: "strong", free: true, strengths: ["analysis"], note: "option only: answers as a non-VL private/nvidia/nemotron-3.5-super-120b-a12b id" },
  { id: "openai/gpt-oss-20b", provider: "nvidia", tier: "general", free: true, strengths: ["text"], note: "option only: 20-50x slower than minimax" },
  { id: "qwen3.5:0.8b", provider: "ollama", tier: "light", free: true, strengths: ["offline fallback", "short text"], note: "routeFallback and voiceBrain; passes the four local cases" },
];

/** Look up a router spec: "nv:<id>", "local:<id>", a full Claude id, or a Claude name/alias (haiku, sonnet, opus). */
export function modelInfo(spec: string): ModelInfo | undefined {
  const s = String(spec ?? "").trim();
  if (s.startsWith("nv:")) return MODELS.find((m) => m.provider === "nvidia" && m.id === s.slice(3));
  if (s.startsWith("local:")) return MODELS.find((m) => m.provider === "ollama" && m.id === s.slice(6));
  const fam = /opus|sonnet|haiku/i.exec(s)?.[0].toLowerCase();
  return fam ? MODELS.find((m) => m.provider === "claude" && m.id.includes(fam)) : undefined;
}

/** Free means no paid Claude call. Unregistered nv:/local: specs are still free (same rule the router always applied). */
export const isFree = (spec: string) => modelInfo(spec)?.free ?? /^\s*(nv|local):/.test(String(spec ?? ""));
