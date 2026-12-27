// Provider adapter contract (T3 Code plan, unit T4). Pure: no imports, erasable TS only.
// A provider says what it can do; the caller asks for capabilities, never for a provider name.
// router.ts providerFor() builds the askTier, askChat and pipeline stage calls from this contract. codesession.ts (a streaming session with tools, not one text turn) still has its own path.
// Invariant 5: a free provider (kind "free") never has tools, a terminal or checkpoints (all three write files), and the contract cannot say otherwise: pick() hands back a copy with the flags normalised.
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

/** Fill missing flags with false. A free provider is forced to tools, terminal and checkpoints false (invariant 5). */
export function declare(kind: ProviderKind, caps: Partial<Capabilities> = {}): Capabilities {
  const c = { ...NONE };
  for (const k of CAPS) c[k] = caps[k] === true;
  if (kind === "free") { c.tools = false; c.terminal = false; c.checkpoints = false; }
  return c;
}

export type Pick = { ok: true; provider: Provider /* capabilities normalised */; skipped: { id: string; missing: Capability[] }[] } | { ok: false; reason: string; skipped: { id: string; missing: Capability[] }[] };

/** First provider in `candidates` (caller's order) that has every required capability. No match is an error, never a fallback. An empty `need` is an error too: say what the work needs. */
export function pick(candidates: Provider[], need: Capability[]): Pick {
  const skipped: { id: string; missing: Capability[] }[] = [];
  if (!need.length) return { ok: false, reason: "no capability requested; say what the work needs", skipped };
  for (const p of candidates) {
    const caps = declare(p.kind, p.capabilities);
    const missing = need.filter((k) => !caps[k]);
    if (!missing.length) return { ok: true, provider: { ...p, capabilities: caps }, skipped };
    skipped.push({ id: p.id, missing });
  }
  return { ok: false, reason: `no provider has: ${need.join(", ")}`, skipped };
}

/** Wrap an existing text function (askTier, a claude call) as a provider with the capabilities declared for it. */
export function fromAsk(id: string, kind: ProviderKind, caps: Partial<Capabilities>, run: (prompt: string) => Promise<{ text: string; model: string }>): Provider {
  return { id, kind, capabilities: declare(kind, caps), ask: run };
}

/** Shared conformance check: any provider, real or fake, must pass this. Returns problems; empty means conformant.
 *  It calls ask(probe), which is a live model call for a real provider (billed, rate-limited): run it in tests with fakes, not at startup.
 *  It checks that a model name is returned, not that the name is true: an adapter test must compare it with what the transport reports. */
export async function conformance(p: Provider, probe = "ping"): Promise<string[]> {
  const bad: string[] = [];
  if (!p.id) bad.push("id is empty");
  const c = p.capabilities;
  for (const k of CAPS) if (typeof c?.[k] !== "boolean") bad.push(`capability ${k} is not a boolean`);
  if (p.kind === "free" && (c?.tools || c?.terminal || c?.checkpoints)) bad.push("free provider declares tools, terminal or checkpoints");
  try {
    const r = await p.ask(probe);
    if (typeof r?.text !== "string") bad.push("ask() did not return text");
    if (!r?.model) bad.push("ask() did not name the model that ran");
  } catch (e) { bad.push(`ask() threw: ${e instanceof Error ? e.message : String(e)}`); }
  return bad;
}
