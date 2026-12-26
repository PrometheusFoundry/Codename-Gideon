// Live model availability for the composer (Phase 1). MODELS (models.ts) stays the table of known facts: tier, price, notes.
// This file decides which of them can be picked right now, from checks the caller ran. It never assumes: no check means "not checked", which is unavailable.
// Pure: the checks are passed in (see gatherProbes), so tests use fakes and nothing here touches Tauri or the network.
import { MODELS, PRICES, PRICES_DATE, modelInfo, type ModelInfo } from "./models.ts";
import type { ModelItem } from "./mentions.ts";

/** What a check proved. "confirmed": the model itself was seen (listed by the provider, or used successfully). "unconfirmed": only the provider or CLI works.
 *  "unavailable": a check failed or none ran. An unconfirmed model may be requested, but the plan says so, and if it fails the task pauses: nothing switches. */
export interface Probes {
  /** ok = the CLI runs and is signed in. `confirmed` lists model ids proven another way (a recent successful call); the CLI has no model list. */
  claude?: { ok: boolean; error?: string; confirmed?: string[] };
  /** keySet = NVIDIA_API_KEY exists. `catalog` = ids the NVIDIA catalog lists, or null when it could not be read, or absent when not asked. */
  nvidia?: { keySet: boolean; catalog?: string[] | null; error?: string; breakerOpen?: (id: string) => boolean };
  /** Names from the local Ollama listing, or null when it could not be reached. */
  ollama?: { tags: string[] | null; error?: string };
  /** ok = `agy` runs. `models` = ids from `agy models` (ids without the "agy:" prefix), or null when the listing failed. */
  antigravity?: { ok: boolean; models?: string[] | null; error?: string };
}

export interface ProbeDeps {
  claudeOk(): Promise<boolean | { ok: boolean; error?: string; confirmed?: string[] }>;
  nvidiaKeySet(): Promise<boolean>;
  nvidiaCatalog?(): Promise<string[] | null>;
  ollamaTags(): Promise<string[] | null>;
  antigravityOk(): Promise<boolean | { ok: boolean; error?: string; models?: string[] | null }>;
  breakerOpen?(id: string): boolean;
}

const within = <T>(p: Promise<T>, ms: number): Promise<T> =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`no answer in ${ms} ms`)), ms))]);
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Run every check once. A check that fails or times out is recorded as a failure with its reason; none of them can throw. */
export async function gatherProbes(d: ProbeDeps, ms = 3000): Promise<Probes> {
  const [c, n, nc, o, a] = await Promise.allSettled([within(d.claudeOk(), ms), within(d.nvidiaKeySet(), ms), within(d.nvidiaCatalog ? d.nvidiaCatalog() : Promise.resolve(undefined), ms), within(d.ollamaTags(), ms), within(d.antigravityOk(), ms)]);
  const norm = <T extends { ok: boolean }>(v: boolean | T): T | { ok: boolean } => (typeof v === "boolean" ? { ok: v } : v);
  const keySet = n.status === "fulfilled" && n.value;
  return {
    claude: c.status === "fulfilled" ? norm(c.value) : { ok: false, error: msg(c.reason) },
    nvidia: n.status === "fulfilled"
      ? { keySet: n.value, breakerOpen: d.breakerOpen, ...(keySet && nc.status === "fulfilled" ? { catalog: nc.value } : keySet && nc.status === "rejected" ? { catalog: null, error: msg(nc.reason) } : {}) }
      : { keySet: false, error: msg(n.reason) },
    ollama: o.status === "fulfilled" ? { tags: o.value } : { tags: null, error: msg(o.reason) },
    antigravity: a.status === "fulfilled" ? norm(a.value) : { ok: false, error: msg(a.reason) },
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

const item = (m: ModelInfo, status: ModelItem["status"], reason: string | undefined, checked: ModelItem["checked"]): ModelItem => ({
  spec: specOf(m), name: displayName(m.id), provider: m.provider, status, available: status !== "unavailable", reason, free: m.free, local: m.provider === "ollama",
  context: m.context, priceNote: m.free ? "free" : priceNote(m.id), checked,
});

/** Every known model plus any extra model a provider lists, each marked confirmed, unconfirmed or unavailable with the reason. */
export function listModels(probes: Probes): ModelItem[] {
  const out: ModelItem[] = [];
  const NOT = "not checked";
  for (const m of MODELS) {
    if (m.provider === "claude") {
      const p = probes.claude;
      if (!p) out.push(item(m, "unavailable", NOT, "none"));
      else if (!p.ok) out.push(item(m, "unavailable", p.error ?? "Claude CLI is not signed in", "provider"));
      else if (p.confirmed?.includes(m.id)) out.push(item(m, "confirmed", undefined, "model"));
      else out.push(item(m, "unconfirmed", "the Claude CLI works, but this model was not checked", "provider"));
    } else if (m.provider === "nvidia") {
      const p = probes.nvidia;
      if (!p) out.push(item(m, "unavailable", NOT, "none"));
      else if (!p.keySet) out.push(item(m, "unavailable", p.error ?? "NVIDIA key not set", "provider"));
      else if (p.breakerOpen?.(specOf(m))) out.push(item(m, "unavailable", "failed recently, waiting before retry", "model"));
      else if (p.catalog === undefined) out.push(item(m, "unconfirmed", "the key is set, but the catalog was not checked", "provider"));
      else if (p.catalog === null) out.push(item(m, "unconfirmed", `the key is set, but the catalog could not be read${p.error ? ": " + p.error : ""}`, "provider"));
      else out.push(p.catalog.includes(m.id) ? item(m, "confirmed", undefined, "model") : item(m, "unavailable", "not in the NVIDIA catalog", "model"));
    } else if (m.provider === "ollama") {
      const p = probes.ollama;
      if (!p) out.push(item(m, "unavailable", NOT, "none"));
      else if (!p.tags) out.push(item(m, "unavailable", p.error ?? "Ollama not reachable", "provider"));
      else out.push(p.tags.includes(m.id) ? item(m, "confirmed", undefined, "model") : item(m, "unavailable", "not installed in Ollama", "model"));
    } else {
      const p = probes.antigravity;
      const id = m.id.replace(/^agy:/, "");
      if (!p) out.push(item(m, "unavailable", NOT, "none"));
      else if (!p.ok) out.push(item(m, "unavailable", p.error ?? "Antigravity not ready", "provider"));
      else if (p.models === undefined || p.models === null) out.push(item(m, "unconfirmed", "agy runs, but its model list could not be read", "provider"));
      else out.push(p.models.includes(id) ? item(m, "confirmed", undefined, "model") : item(m, "unavailable", "not in `agy models`", "model"));
    }
  }
  const known = new Set(MODELS.filter((m) => m.provider === "ollama").map((m) => m.id));
  for (const tag of probes.ollama?.tags ?? []) {
    if (known.has(tag)) continue;
    out.push({ spec: `local:${tag}`, name: tag, provider: "ollama", status: "confirmed", available: true, free: true, local: true, priceNote: "free", checked: "model" });
  }
  const knownAgy = new Set(MODELS.filter((m) => m.provider === "antigravity").map((m) => m.id.replace(/^agy:/, "")));
  for (const id of probes.antigravity?.ok ? probes.antigravity.models ?? [] : []) {
    if (knownAgy.has(id)) continue;
    out.push({ spec: `agy:${id}`, name: id, provider: "antigravity", status: "confirmed", available: true, free: false, local: false, priceNote: "price unknown", checked: "model" });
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
