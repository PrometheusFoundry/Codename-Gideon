// Live model availability for the composer (Phase 1). MODELS (models.ts) stays the table of known facts: tier, price, notes.
// This file decides which of them can be picked right now, from checks the caller ran. It never assumes: no check means "not checked", which is unavailable.
// Pure: the checks are passed in (see gatherProbes), so tests use fakes and nothing here touches Tauri or the network.
import { MODELS, PRICES, PRICES_DATE, modelInfo, type ModelInfo } from "./models.ts";
import type { ModelItem } from "./mentions.ts";

export interface Probes {
  claude?: { ok: boolean; error?: string };
  nvidia?: { keySet: boolean; breakerOpen?: (id: string) => boolean };
  /** Names from the local Ollama listing, or null when it could not be reached. */
  ollama?: { tags: string[] | null; error?: string };
  antigravity?: { ok: boolean; error?: string };
}

export interface ProbeDeps {
  claudeOk(): Promise<boolean>;
  nvidiaKeySet(): Promise<boolean>;
  ollamaTags(): Promise<string[] | null>;
  antigravityOk(): Promise<boolean>;
  breakerOpen?(id: string): boolean;
}

const within = <T>(p: Promise<T>, ms: number): Promise<T> =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`no answer in ${ms} ms`)), ms))]);
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Run every check once. A check that fails or times out is recorded as a failure with its reason; none of them can throw. */
export async function gatherProbes(d: ProbeDeps, ms = 3000): Promise<Probes> {
  const [c, n, o, a] = await Promise.allSettled([within(d.claudeOk(), ms), within(d.nvidiaKeySet(), ms), within(d.ollamaTags(), ms), within(d.antigravityOk(), ms)]);
  return {
    claude: c.status === "fulfilled" ? { ok: c.value } : { ok: false, error: msg(c.reason) },
    nvidia: n.status === "fulfilled" ? { keySet: n.value, breakerOpen: d.breakerOpen } : { keySet: false },
    ollama: o.status === "fulfilled" ? { tags: o.value } : { tags: null, error: msg(o.reason) },
    antigravity: a.status === "fulfilled" ? { ok: a.value } : { ok: false, error: msg(a.reason) },
  };
}

/** USD per million tokens as text, with the date the table was written. Unknown ids say so; nothing is guessed. */
export function priceNote(id: string): string {
  const key = Object.keys(PRICES).filter((k) => id.startsWith(k)).sort((a, b) => b.length - a.length)[0];
  if (!key) return "price unknown";
  const p = PRICES[key];
  return `$${p.input}/M in, $${p.output}/M out (table dated ${PRICES_DATE})`;
}

/** The router spec for a registry row: what modelInfo() and the router already accept. */
export const specOf = (m: ModelInfo): string =>
  m.provider === "nvidia" ? `nv:${m.id}` : m.provider === "ollama" ? `local:${m.id}` : m.id; // agy ids already start with "agy:"

/** "claude-sonnet-5-6" becomes "Claude Sonnet 5.6"; other names are shown as they are. */
export const displayName = (id: string): string => {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d+))?$/.exec(id);
  return m ? `Claude ${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? "." + m[3] : ""}` : id.replace(/^agy:/, "");
};

const item = (m: ModelInfo, available: boolean, reason: string | undefined, checked: ModelItem["checked"]): ModelItem => ({
  spec: specOf(m), name: displayName(m.id), provider: m.provider, available, reason, free: m.free, local: m.provider === "ollama",
  context: m.context, priceNote: m.free ? "free" : priceNote(m.id), checked,
});

/** Every known model plus any extra local model Ollama lists, each marked available or not with the reason. */
export function listModels(probes: Probes): ModelItem[] {
  const out: ModelItem[] = [];
  for (const m of MODELS) {
    if (m.provider === "claude") {
      const p = probes.claude;
      out.push(!p ? item(m, false, "not checked", "none") : p.ok ? item(m, true, undefined, "provider") : item(m, false, p.error ?? "Claude CLI not signed in", "provider"));
    } else if (m.provider === "nvidia") {
      const p = probes.nvidia;
      if (!p) out.push(item(m, false, "not checked", "none"));
      else if (!p.keySet) out.push(item(m, false, "NVIDIA key not set", "provider"));
      else if (p.breakerOpen?.(specOf(m))) out.push(item(m, false, "failed recently, waiting before retry", "model"));
      else out.push(item(m, true, undefined, "provider"));
    } else if (m.provider === "ollama") {
      const p = probes.ollama;
      if (!p) out.push(item(m, false, "not checked", "none"));
      else if (!p.tags) out.push(item(m, false, p.error ?? "Ollama not reachable", "provider"));
      else out.push(p.tags.includes(m.id) ? item(m, true, undefined, "model") : item(m, false, "not installed in Ollama", "model"));
    } else {
      const p = probes.antigravity;
      out.push(!p ? item(m, false, "not checked", "none") : p.ok ? item(m, true, undefined, "provider") : item(m, false, p.error ?? "Antigravity not ready", "provider"));
    }
  }
  const known = new Set(MODELS.filter((m) => m.provider === "ollama").map((m) => m.id));
  for (const tag of probes.ollama?.tags ?? []) {
    if (known.has(tag)) continue;
    out.push({ spec: `local:${tag}`, name: tag, provider: "ollama", available: true, free: true, local: true, priceNote: "free", checked: "model" });
  }
  return out;
}

/** Look one spec up in a live list. A spec that is not in the list, or not available, is not usable. */
export function check(list: ModelItem[], spec: string): { ok: true; item: ModelItem } | { ok: false; reason: string; item?: ModelItem } {
  const info = modelInfo(spec);
  const canon = info ? specOf(info) : spec;
  const it = list.find((m) => m.spec === canon || m.spec === spec);
  if (!it) return { ok: false, reason: "unknown model" };
  return it.available ? { ok: true, item: it } : { ok: false, reason: it.reason ?? "unavailable", item: it };
}
