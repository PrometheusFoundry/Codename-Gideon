// Startup validation of saved settings (audit D7). Pure: no I/O, never logs values (plannerKey may be a secret).
import { DEFAULT_SETTINGS, type Settings } from "./types.ts";

export interface SettingProblem { field: string; problem: string; fixed: unknown }

const ENUMS: Record<string, readonly string[]> = {
  plannerEngine: ["off", "cli", "http"], shell: ["powershell", "pwsh", "cmd", "wsl"], background: ["dots", "grid", "plain"], theme: ["system", "light", "dark"],
};
const URLS = ["plannerUrl"];
// Sane ranges (inclusive). maxWorkers/maxRetries may be stored as numeric strings; fontSize is a px string.
const RANGES: Record<string, [number, number]> = { maxWorkers: [1, 32], maxRetries: [0, 20], fontSize: [6, 48], dailyTokens: [0, 1e11], taskTokens: [0, 1e11], escThreshold: [1, 10], escMaxAttempts: [0, 5], escBudgetUsd: [0, 10000] };

const okUrl = (v: string) => { try { return /^https?:$/.test(new URL(v).protocol); } catch { return false; } };

export function checkSettings(s: Settings): SettingProblem[] {
  const out: SettingProblem[] = [];
  const d = DEFAULT_SETTINGS as unknown as Record<string, unknown>, v = s as unknown as Record<string, unknown>;
  for (const field of Object.keys(d)) {
    const def = d[field], val = v[field];
    if (val === undefined) continue; // missing is fine, the default applies
    const bad = (problem: string) => out.push({ field, problem, fixed: def });
    if (field in RANGES) {
      const n = typeof val === "number" ? val : typeof val === "string" && val.trim() !== "" ? Number(val) : NaN;
      const [lo, hi] = RANGES[field];
      if (!Number.isFinite(n)) bad("not a number");
      else if (n < lo || n > hi) bad(`out of range ${lo}-${hi}`);
    } else if (typeof val !== typeof def) bad(`expected ${typeof def}`);
    else if (field in ENUMS && !ENUMS[field].includes(val as string)) bad(`not one of ${ENUMS[field].join("|")}`);
    else if (URLS.includes(field) && !okUrl(val as string)) bad("not an http(s) URL");
  }
  return out;
}

export function repairSettings(s: Settings): Settings {
  const fixed = { ...s } as Record<string, unknown>;
  for (const p of checkSettings(s)) fixed[p.field] = p.fixed;
  return fixed as unknown as Settings;
}

// Models NVIDIA retired or that stopped answering. A saved value that is still the old default was never the user's choice,
// so it follows the new default; a model the user picked on purpose is kept (the router's fallback covers an outage).
const RETIRED_NV = ["openai/gpt-oss-20b"]; // 410 end of life, 2026-11-18
const OLD_DEFAULTS: Partial<Record<keyof Settings, string>> = { routeLight: "nv:nvidia/nemotron-3.5-bolt-e4b" }; // 400 DEGRADED, 2026-12-15

/** Moves saved settings off retired NVIDIA models. Pure; returns the changed field names (never values). */
export function migrateModels(s: Settings): { settings: Settings; changed: string[] } {
  const out = { ...s } as Record<string, unknown>, d = DEFAULT_SETTINGS as unknown as Record<string, unknown>, changed: string[] = [];
  for (const [f, old] of Object.entries(OLD_DEFAULTS)) if (out[f] === old && d[f] !== old) { out[f] = d[f]; changed.push(f); }
  for (const f of ["routeLight", "routeGeneral", "routeStrong", "routeBrain", "routeFallback", "chatModel", "dumpModel", "voiceBrain"])
    if (typeof out[f] === "string" && RETIRED_NV.includes((out[f] as string).replace(/^nv:/, "").trim())) { out[f] = d[f]; changed.push(f); }
  if (typeof out.nvidiaModels === "string") {
    const ids = (out.nvidiaModels as string).split(",").map((x) => x.trim()).filter(Boolean), keep = ids.filter((x) => !RETIRED_NV.includes(x));
    const light = String(out.routeLight ?? ""); // the light route must be enabled, or the router refuses it
    if (changed.includes("routeLight") && light.startsWith("nv:") && !keep.includes(light.slice(3))) keep.push(light.slice(3)); // only for a route this function just moved
    if (keep.join(",") !== ids.join(",")) { out.nvidiaModels = keep.join(", "); changed.push("nvidiaModels"); }
  }
  return { settings: out as unknown as Settings, changed };
}
