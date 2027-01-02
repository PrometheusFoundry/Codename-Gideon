import { invoke } from "@tauri-apps/api/core";
import type { Settings } from "./types";
import { isFree } from "./models.ts";
import { fromAsk, type Provider } from "./provider.ts";
import { claudeProvider, freeProvider } from "./providers.ts";
import { localTiers, checkServed } from "./localtiers.ts";
import { askLocalFirst as localFirst, localFirstOrder } from "./localfirst.ts";
import { readPolicy } from "./modelpolicy.ts";

// Gideon's model router: light / general / strong work goes to the model Settings names for that tier.
// Models are "nv:<NVIDIA Build id>" (free endpoints, key read by the Rust core only), "local:<Ollama name>", or a Claude
// model run headless (`claude -p`). NVIDIA models must be in the user's enabled list; there is never a paid fallback.
// "brain" is the second brain: a free model GIDEON consults for a second opinion. It only advises (text in, text out).

export type Tier = "light" | "general" | "strong" | "brain";
export const TIERS: Tier[] = ["light", "general", "strong", "brain"];
export const isExternal = (m: string) => m.startsWith("local:") || m.startsWith("nv:") || m.startsWith("agy:") || m.startsWith("llama:");

const enabledNv = (s: Settings) => String(s.nvidiaModels ?? "").split(",").map((x) => x.trim()).filter(Boolean);
export const routeFor = (s: Settings, tier: Tier) => String({ light: s.routeLight, general: s.routeGeneral, strong: s.routeStrong, brain: s.routeBrain }[tier] ?? "").trim();
export const nvidiaReady = () => invoke<boolean>("nvidia_key").catch(() => false);
let nvEnabled: string[] = [];
/** NVIDIA models offered in model pickers: only the enabled ones, and only when NVIDIA_API_KEY is set. */
export async function loadNvidiaModels(s: Settings) { nvEnabled = (await nvidiaReady()) ? enabledNv(s) : []; return nvEnabled; }
export const nvidiaModels = () => nvEnabled;
/** Tell the app a third-party model is being called (main.ts shows it in the notification bell). */
export const announce = (model: string) => window.dispatchEvent(new CustomEvent("gideon:model-call", { detail: model }));

/** Is Ollama up with this model pulled? /api/show answers without loading the model. */
export const ollamaHas = (model: string) =>
  invoke<string>("http_post_json", { url: "http://localhost:11434/api/show", key: "", body: JSON.stringify({ model }), timeoutSecs: 5 }).then(() => true, () => false);

/** One prompt to a local Ollama model (no tools: everything it needs is in the prompt). */
export async function ollama(model: string, prompt: string) {
  announce(`local:${model}`);
  const call = (num_ctx: number) => invoke<string>("http_post_json", { url: "http://localhost:11434/api/chat", key: "",
    body: JSON.stringify({ model, stream: false, think: false, messages: [{ role: "user", content: prompt }], options: { num_ctx } }), timeoutSecs: 900 });
  // With about 2 GB of commit memory free, llama-server crashes loading 16384 (500, GGML_ASSERT mem_buffer) and 4096 loads (2026-10-31).
  // One call = one llm-usage row (model id and token counts only, never text). Free-mode rows come from freeproxy.rs, a separate path, so nothing is counted twice.
  const t0 = Date.now(), log = (ok: boolean, p = 0, c = 0) => invoke("usage_log_write", { provider: "ollama", model, ok, ms: Date.now() - t0, promptTokens: p, completionTokens: c }).catch(() => {});
  let raw: string;
  try { raw = await call(16384).catch((e) => { if (!/llama-server process has terminated|mem_buffer/.test(String(e))) throw e; return call(4096); }); } catch (e) { log(false); throw e; }
  const j = JSON.parse(raw);
  log(true, Number(j.prompt_eval_count) || 0, Number(j.eval_count) || 0);
  return String(j.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

/** One prompt to an NVIDIA Build free endpoint. Reasoning text (reasoning_content) is dropped, never taken as the answer. */
export async function nvidia(s: Settings, model: string, prompt: string, maxTokens = 8192) {
  if (!enabledNv(s).includes(model)) throw new Error(`NVIDIA model ${model} is not enabled (Settings → Model router).`);
  announce(`nv:${model}`);
  // Reasoning off: with it on, lightning/minimax/super-vl spent the whole budget thinking and returned nothing on a code review (2026-10-24).
  const body = JSON.stringify({ model, messages: [{ role: "user", content: prompt }], max_tokens: maxTokens, temperature: 0.2, stream: false, chat_template_kwargs: { enable_thinking: false } });
  const raw = await invoke<string>("nvidia_post", { path: "chat/completions", body, timeoutSecs: 600 });
  const text = String(JSON.parse(raw).choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  // Minimax and gpt-oss reason even with thinking off (3.5k tokens on a 2k-token review); a budget spent that way must not pass as an answer.
  if (!text) throw new Error(`NVIDIA ${model} returned an empty answer.`);
  return text;
}

/** One prompt to the Antigravity CLI (`agy -p`), a third-party cloud service: the prompt leaves the machine. Prompt goes on stdin, never through a shell. Text out only; agy reports no token counts, so rows log 0 and the Usage page shows cost as unknown. */
export async function antigravity(model: string, prompt: string, timeoutSecs = 120) {
  const spec = `agy:${model}`;
  // A setting starting with "-" would be read as an agy flag; and Free models only must never reach a paid cloud CLI (CRITIC).
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(model)) throw new Error(`unknown model: invalid Antigravity model id ${model.slice(0, 40)}`);
  if (freeSettings().freeOnly) throw new Error("Antigravity refused: Free models only is on");
  // agy reads the prompt only as the -p value (checked live in 0.9.43: stdin is ignored); a Windows command line holds about 32k characters.
  if (prompt.length > 24000) throw new Error("Antigravity: prompt too long for a command line (24k characters)");
  announce(spec);
  const t0 = Date.now(), log = (ok: boolean) => invoke("usage_log_write", { provider: "antigravity", model: spec, ok, ms: Date.now() - t0, promptTokens: 0, completionTokens: 0 }).catch(() => {});
  try {
    // --mode plan: no edits. ponytail: agy has no no-tools flag; plan mode is the read-only setting it offers.
    const cwd = await invoke<string>("app_dir", { sub: "agy-empty" }).catch(() => "."); // an empty folder: plan mode can still read files, so give it none
    const call = invoke<{ code: number; stdout: string; stderr: string }>("run_cmd", { cwd, program: "agy", args: ["-p", prompt, "--model", model, "--mode", "plan", "--sandbox", "--print-timeout", `${timeoutSecs}s`], timeoutSecs: timeoutSecs + 30 }); // Rust kills agy's process tree then
    let timer: ReturnType<typeof setTimeout> | undefined;
    const r = await Promise.race([call, new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error(`Antigravity ${model} timed out after ${timeoutSecs + 30}s`)), (timeoutSecs + 30) * 1000); })]).finally(() => clearTimeout(timer));
    const out = r.stdout.trim();
    if (r.code !== 0 || !out) {
      const e = (r.stderr || r.stdout).trim().slice(0, 300);
      throw new Error(/sign[ -]?in|log[ -]?in|credential|not authenticated|unauthori[sz]ed/i.test(e) ? `Antigravity unauthorized: ${e}` : r.code === 0 ? `Antigravity ${model} returned an empty answer.` : `Antigravity ${model} error: ${e || "exit " + r.code}`);
    }
    log(true);
    return out;
  } catch (e) { log(false); throw e; }
}

/** One read-only prompt to a local llama-server tier ("llama:<tier>"). Text in, text out. An unreachable or wrong server is an error: no fallback to a remote provider. */
export async function llama(s: Settings, tierName: string, prompt: string) {
  const t = localTiers(s.localTiers)[tierName];
  if (!t) throw new Error(`Unknown local tier ${tierName}.`);
  announce(`llama:${tierName}`);
  const body = JSON.stringify({ model: t.model, messages: [{ role: "user", content: prompt }], max_tokens: t.maxTokens, temperature: 0.2, stream: false });
  const j = JSON.parse(await invoke<string>("http_post_json", { url: `http://127.0.0.1:${t.port}/v1/chat/completions`, key: "", body, timeoutSecs: t.timeoutSecs }));
  checkServed(tierName, t, j.model);
  const text = String(j.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  if (!text) throw new Error(`Local tier ${tierName} returned an empty answer.`);
  return text;
}

/** Run a text-only prompt on any external model string ("nv:…", "agy:…" or "local:…"). */
export function askExternal(s: Settings, model: string, prompt: string) {
  return model.startsWith("nv:") ? nvidia(s, model.slice(3), prompt) : model.startsWith("agy:") ? antigravity(model.slice(4), prompt) : model.startsWith("llama:") ? llama(s, model.slice(6), prompt) : ollama(model.slice(6), prompt);
}

/** A read-only question: the best local tier first, then Sonnet, then Opus. `steps` shows every model tried. Claude runs only when the local tier fails or declines. */
export function askLocalFirst(s: Settings, prompt: string, claude: (model: string, prompt: string) => Promise<string>, deps?: TierDeps) {
  const ext = deps?.external ?? askExternal, cb = deps?.circuits ?? circuits;
  const order = localFirstOrder(String(s.localBest || "sherlock_prose"), !!s.freeOnly, readPolicy(s as unknown as Record<string, unknown>));
  return localFirst(order, prompt, async (m, p) => (await providerFor(s, m, claude, ext, cb).ask(p)).text);
}

export type ErrClass = "auth" | "bad-model" | "rate-limit" | "transient" | "unknown";
/** Bucket an error message: config errors (auth, bad-model) must never trigger a fallback. */
export function classifyError(msg: string): ErrClass {
  const m = String(msg);
  const code = (n: string) => new RegExp(`(?:^|HTTP|status|NVIDIA|Ollama|error)\\s*:?\\s*${n}\\b`, "i").test(m); // a status code, not a bare number ("timed out after 403 ms")
  if (/timed? ?out|timeout|ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|fetch failed|network|unreachable/i.test(m)) return "transient";
  if (code("40[13]") || /unauthori[sz]ed|forbidden|invalid[ _-]?(api[ _-]?)?key/i.test(m)) return "auth";
  if (code("4(?:04|10)") || /unknown model|model not found|model .*not found|not enabled|end of life/i.test(m)) return "bad-model";
  if (/DEGRADED/.test(m)) return "transient"; // NVIDIA 400 "DEGRADED function cannot be invoked": an outage, so the fallback runs
  if (code("429") || /rate[ _-]?limit|too many requests/i.test(m)) return "rate-limit";
  if (code("5\\d\\d") || /connection/i.test(m)) return "transient";
  return "unknown";
}

/** Per-model circuit breaker, in memory. K consecutive failures open it for base*2^trips ms (capped); then one probe call is let through
 *  (half-open): success closes it, failure reopens it with the next, longer cooldown. Clock injected for tests. */
export function makeCircuits(now: () => number = Date.now, k = 3, base = 30_000, cap = 10 * 60_000) {
  const st = new Map<string, { fails: number; trips: number; until: number; probing: boolean; probeAt?: number }>();
  const get = (m: string) => st.get(m) ?? (st.set(m, { fails: 0, trips: 0, until: 0, probing: false }), st.get(m)!);
  return {
    /** May this model be called now? Open: no. Half-open: yes for exactly one caller until it reports back. */
    allow(m: string) { const c = get(m); if (!c.until) return true; if (now() < c.until || (c.probing && now() < (c.probeAt ?? 0) + cap)) return false; c.probing = true; c.probeAt = now(); return true; }, // a probe that never settles expires after cap
    record(m: string, ok: boolean) {
      const c = get(m); c.probing = false;
      if (ok) { c.fails = 0; c.trips = 0; c.until = 0; return; }
      c.fails++;
      if (c.until || c.fails >= k) { c.until = now() + Math.min(cap, base * 2 ** c.trips); c.trips++; }
    },
    reset() { st.clear(); },
    /** open | half-open | closed, for display and tests. */
    state(m: string) { const c = get(m); return !c.until ? "closed" : now() < c.until ? "open" : "half-open"; },
  };
}
export type Circuits = ReturnType<typeof makeCircuits>;
export const circuits = makeCircuits();

/** Runs every key in parallel. A half-open circuit lets one call through and refuses the others, so those refused get one more go after all have settled
 *  (the probe has then closed or reopened the circuit; after an outage it is open and refuses them again without a model call; after an auth or bad-model error it is closed and they call once more). Returns what still failed. */
export async function retryCircuitOpen<K>(keys: readonly K[], run: (key: K) => Promise<void>) {
  const attempt = async (list: readonly K[]) => (await Promise.allSettled(list.map(run))).flatMap((r, i) => (r.status === "rejected" ? [{ key: list[i], error: String(r.reason) }] : []));
  const failed = await attempt(keys), refused = failed.filter((f) => f.error.includes("circuit open for ")).map((f) => f.key);
  return [...failed.filter((f) => !refused.includes(f.key)), ...(await attempt(refused))];
}

/** Optional transport override (tests); defaults to the real NVIDIA / Ollama calls. */
export interface TierDeps { external?: (s: Settings, model: string, prompt: string) => Promise<string>; capMs?: number; circuits?: Circuits }

/** Call an external model through its circuit. An open circuit throws without calling; config errors (auth, bad-model) are not outages and do not count. */
async function guarded(cb: Circuits, ext: NonNullable<TierDeps["external"]>, s: Settings, m: string, prompt: string) {
  if (!cb.allow(m)) throw new Error(`circuit open for ${m} (recent failures; retrying later)`);
  try { const t = await ext(s, m, prompt); cb.record(m, true); return t; } catch (e) {
    const k = classifyError(String((e as Error)?.message ?? e));
    cb.record(m, k === "auth" || k === "bad-model" ? true : false); throw e;
  }
}

/** Turns a spec ("nv:", "local:", "agy:" or Claude) into a Provider (provider.ts). askTier, askChat and the pipeline stages use it for every model.
 *  External calls keep their circuit breaker. Free models declare no tools; Antigravity is a paid cloud CLI with no capabilities, typed "claude" only because the contract has no third kind. */
export function providerFor(s: Settings, model: string, claude: (model: string, prompt: string) => Promise<string>, ext: NonNullable<TierDeps["external"]> = askExternal, cb: Circuits = circuits): Provider {
  if (!isExternal(model)) return claudeProvider(model, claude);
  const call = (m: string, prompt: string) => guarded(cb, ext, s, m, prompt);
  return model.startsWith("agy:") ? fromAsk(`agy:${model.slice(4)}`, "claude", {}, async (prompt) => ({ text: await call(model, prompt), model })) : freeProvider(model, call);
}

/** A tier's model, then the free fallback (Settings) once, only on transient/rate-limit/unknown errors. Auth and bad-model errors surface (a fallback would hide a config error). A Claude route runs `claude -p` and uses the plan; a Claude fallback is never used. */
export async function askTier(s: Settings, tier: Tier | string, prompt: string, claude: (model: string, prompt: string) => Promise<string>, deps?: TierDeps) {
  const want = TIERS.includes(tier as Tier) ? routeFor(s, tier as Tier) : tier;
  if (!want) throw new Error(`No model set for ${tier} (Settings → Model router).`);
  const ext = deps?.external ?? askExternal;
  const cb = deps?.circuits ?? circuits;
  const run = async (m: string) => (await providerFor(s, m, claude, ext, cb).ask(prompt)).text;
  try { return { model: want, text: await run(want) }; } catch (e) {
    const err = String((e as Error)?.message ?? e).slice(0, 400);
    const kind = classifyError(err);
    const fb = String(s.routeFallback ?? "").trim();
    if (kind === "auth" || kind === "bad-model") throw new Error(`${want} failed (${kind}, config error, no fallback): ${err}`);
    if (!fb || fb === want) throw e;
    if (!isFree(fb)) throw new Error(`${want} failed (${err}); fallback ${fb} refused: only free nv:/local: models may be a fallback, never a paid Claude model`);
    try { return { model: fb, text: await run(fb), note: `${want} failed (${err}); used ${fb}` }; } catch (e2) {
      throw new Error(`${want} failed (${err}); fallback ${fb} also failed (${String((e2 as Error)?.message ?? e2).slice(0, 400)})`);
    }
  }
}

/** Who answers the chat. "auto" is the maintainer's standing order: Opus, then the local model, then NVIDIA; free mode skips Opus. Anything else is that one model or tier. */
export function chatOrder(s: Settings): string[] {
  const m = String(s.chatModel ?? "").trim();
  if (m && m !== "auto") return [TIERS.includes(m as Tier) ? routeFor(s, m as Tier) : m].filter(Boolean);
  const free = [s.routeFallback, s.routeGeneral].map((x) => String(x ?? "").trim()).filter(Boolean);
  const order = [...(s.freeOnly ? [] : ["claude-opus-5-5"]), ...free.filter((x) => x.startsWith("local:")), ...free.filter((x) => x.startsWith("nv:"))];
  return [...new Set(order)];
}
/** The first model in the order that answers. `note` says which ones failed, so the chat can show it. */
export async function askChat(s: Settings, prompt: string, claude: (model: string, prompt: string) => Promise<string>, deps?: TierDeps) {
  const ext = deps?.external ?? askExternal, order = chatOrder(s), failed: string[] = [];
  if (!order.length) throw new Error("No chat model set (Settings → Chat).");
  for (const m of order) {
    try {
      // A chat or voice turn must not wait 15 min on one model: each gets 120 s, then the next in the order (non-Claude models only). The abandoned call is not cancelled (no handle), only no longer awaited.
      let timer: ReturnType<typeof setTimeout> | undefined;
      // Claude calls keep their old timing: an abandoned `claude -p` can't be killed (double spend) and a long Opus answer may pass 120 s.
      const call = providerFor(s, m, claude, ext, deps?.circuits ?? circuits).ask(prompt).then((r) => r.text);
      const text = await (!isExternal(m) ? call : Promise.race([call, new Promise<never>((_, rej) => { timer = setTimeout(() => { (deps?.circuits ?? circuits).record(m, false); rej(new Error(`no answer in ${Math.round((deps?.capMs ?? 120_000) / 1000)}s`)); }, deps?.capMs ?? 120_000); })]).finally(() => clearTimeout(timer)));
      const down = isExternal(m) ? "" : claudeDown(text.split(/\r?\n/));
      if (down) throw new Error(down);
      if (!text.trim()) throw new Error("empty answer");
      return { model: m, text, note: failed.length ? `${failed.join("; ")}. Used ${m}.` : "" };
    } catch (e) { failed.push(`${m} failed: ${String((e as Error)?.message ?? e).slice(0, 160)}`); }
  }
  throw new Error(failed.join("; "));
}

// ---------- free mode: every `claude` Gideon starts runs on the router's free models through the Rust translator (freeproxy.rs) ----------
// What Claude Code itself prints when it cannot go on: limits, login and credit problems, and API errors after its own retries.
// Anchored to the start of a line, tail only: a model talking about rate limits must not trigger a switch.
const CLAUDE_DOWN = /^[\s⎿●]*(You've (hit|reached) your|Failed to authenticate|You're out of (extra |usage )|Claude (AI )?usage limit|Credit balance( is)? too low|Invalid API key|Not logged in|Please run \/login|Login expired|Repeated 529|API Error: (401|403|429|5\d\d|Connection|Unable to connect))/;
// Claude Code's own retries can run for minutes behind a spinner: from the fourth attempt that counts as down too, even mid-turn.
const CLAUDE_RETRYING = /^\S*\s*(401|403|429|5\d\d)\b.*Retrying in .*attempt ([4-9]|\d\d)\/\d+/;
export function claudeDown(lines: string[], busy = false) {
  const hit = lines.filter((l) => l.trim()).slice(-14).map((l) => l.trim()).find((l) => CLAUDE_RETRYING.test(l) || (!busy && CLAUDE_DOWN.test(l)));
  return hit?.replace(/^[^A-Za-z0-9]+/, "").slice(0, 160) ?? "";
}

let freeWhy = "", freeSettings: () => Settings = () => ({}) as Settings;
/** Why free mode is on ("" = Claude). Free models only (Settings) survives a restart; an automatic switch lasts until "Back to Claude" or the next app start, which tries Claude again. */
export const freeReason = () => (freeSettings().freeOnly ? "Free models only is on" : freeWhy);
export async function syncFree() {
  const s = freeSettings(), free = (t: string) => { const m = String(t ?? "").trim(); return m.startsWith("local:") || (m.startsWith("nv:") && enabledNv(s).includes(m.slice(3))) ? m : ""; };
  await invoke("free_mode", { active: !!freeReason(), hybrid: s.haikuOnNvidia !== false, light: free(s.routeLight), general: free(s.routeGeneral), strong: free(s.routeStrong), fallback: free(s.routeFallback) }).catch(() => {});
  window.dispatchEvent(new CustomEvent("gideon:free-mode"));
}
export function initFree(s: () => Settings) { freeSettings = s; return syncFree(); }
/** Claude is unavailable: claude processes started from now on use free models. Refused when the user turned automatic failover off. */
export async function failover(why: string) {
  if (freeSettings().failover === false || freeReason()) return false;
  freeWhy = why;
  await syncFree();
  probeLater(5 * 60_000);
  return true;
}
export async function backToClaude() { clearTimeout(probeTimer); freeWhy = ""; await syncFree(); }

/** After a failover, ask Claude whether it is back: at 5 min, then 10, 20 and every 30. Each try is one tiny Haiku call on the plan. */
let probeTimer: ReturnType<typeof setTimeout> | undefined;
function probeLater(wait: number) {
  clearTimeout(probeTimer);
  probeTimer = setTimeout(async () => {
    if (!freeWhy || freeSettings().freeOnly) return;
    if (!(await invoke<boolean>("claude_probe").catch(() => false))) return probeLater(Math.min(wait * 2, 30 * 60_000));
    await backToClaude();
    window.dispatchEvent(new CustomEvent("gideon:claude-back"));
  }, wait);
}

/** Live check of the router: the NVIDIA catalog, then one tiny call per enabled model, with latency. */
export async function testModels(s: Settings) {
  const rows: string[] = [];
  if (!(await nvidiaReady())) rows.push("NVIDIA: NVIDIA_API_KEY is not set for Gideon (set it in your Windows user environment, then restart Gideon).");
  else {
    const listed = await invoke<string>("nvidia_post", { path: "models", body: null, timeoutSecs: 30 })
      .then((r) => new Set<string>((JSON.parse(r).data ?? []).map((m: { id: string }) => m.id))).catch((e) => String(e));
    for (const m of enabledNv(s)) {
      const t0 = performance.now();
      const ok = await nvidia(s, m, "Reply with exactly: OK", 512).then((x) => `ok "${x.slice(0, 20)}"`).catch((e) => `failed: ${String(e).slice(0, 140)}`);
      rows.push(`nv:${m} — ${typeof listed === "string" ? "catalog unreachable" : listed.has(m) ? "in catalog" : "NOT in catalog"} — ${ok} — ${Math.round(performance.now() - t0)} ms`);
    }
  }
  for (const t of TIERS) rows.push(`${t} → ${routeFor(s, t) || "(not set)"}`);
  return rows.join("\n");
}
