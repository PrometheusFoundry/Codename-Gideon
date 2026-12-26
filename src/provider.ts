// Provider adapter contract (T3 Code plan, unit T4). Pure: no imports, erasable TS only.
// A provider says what it can do; the caller asks for capabilities, never for a provider name.
// Groundwork: nothing calls this yet. router.ts and codesession.ts keep their current paths until a later unit wraps them.
// Invariant 5: a free provider (kind "free") never has tools, and the contract cannot say otherwise.
// Invariant 6: no silent fallback. pick() returns the first match in the caller's own order and reports why others were skipped; it never reaches for a provider the caller did not list.
export type ProviderKind = "claude" | "free";
export interface Capabilities { streaming: boolean; terminal: boolean; checkpoints: boolean; tools: boolean }
export type Capability = keyof Capabilities;
export interface Provider {
  id: string;
  kind: ProviderKind;
  capabilities: Capabilities;
  /** One text turn. The result names the model that actually ran (invariant 6). */
  ask(prompt: string): Promise<{ text: string; model: string }>;
}

const CAPS: Capability[] = ["streaming", "terminal", "checkpoints", "tools"];
const NONE: Capabilities = { streaming: false, terminal: false, checkpoints: false, tools: false };

/** Fill missing flags with false. A free provider is forced to tools:false and terminal:false (invariant 5). */
export function declare(kind: ProviderKind, caps: Partial<Capabilities> = {}): Capabilities {
  const c = { ...NONE };
  for (const k of CAPS) c[k] = caps[k] === true;
  if (kind === "free") { c.tools = false; c.terminal = false; }
  return c;
}

export type Pick = { ok: true; provider: Provider; skipped: { id: string; missing: Capability[] }[] } | { ok: false; reason: string; skipped: { id: string; missing: Capability[] }[] };

/** First provider in `candidates` (caller's order) that has every required capability. No match is an error, never a fallback. */
export function pick(candidates: Provider[], need: Capability[]): Pick {
  const skipped: { id: string; missing: Capability[] }[] = [];
  for (const p of candidates) {
    const caps = declare(p.kind, p.capabilities);
    const missing = need.filter((k) => !caps[k]);
    if (!missing.length) return { ok: true, provider: p, skipped };
    skipped.push({ id: p.id, missing });
  }
  return { ok: false, reason: `no provider has: ${need.join(", ") || "(none requested)"}`, skipped };
}

/** Wrap an existing text function (askTier, a claude call) as a provider with the capabilities declared for it. */
export function fromAsk(id: string, kind: ProviderKind, caps: Partial<Capabilities>, run: (prompt: string) => Promise<{ text: string; model: string }>): Provider {
  return { id, kind, capabilities: declare(kind, caps), ask: run };
}

/** Shared conformance check: any provider, real or fake, must pass this. Returns problems; empty means conformant. */
export async function conformance(p: Provider): Promise<string[]> {
  const bad: string[] = [];
  if (!p.id) bad.push("id is empty");
  const c = p.capabilities;
  for (const k of CAPS) if (typeof c?.[k] !== "boolean") bad.push(`capability ${k} is not a boolean`);
  if (p.kind === "free" && (c?.tools || c?.terminal)) bad.push("free provider declares tools or terminal");
  try {
    const r = await p.ask("ping");
    if (typeof r?.text !== "string") bad.push("ask() did not return text");
    if (!r?.model) bad.push("ask() did not name the model that ran");
  } catch (e) { bad.push(`ask() threw: ${e instanceof Error ? e.message : String(e)}`); }
  return bad;
}
