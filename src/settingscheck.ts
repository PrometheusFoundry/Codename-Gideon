// Startup validation of saved settings (audit D7). Pure: no I/O, never logs values (plannerKey may be a secret).
import { DEFAULT_SETTINGS, type Settings } from "./types.ts";

export interface SettingProblem { field: string; problem: string; fixed: unknown }

const ENUMS: Record<string, readonly string[]> = {
  plannerEngine: ["off", "cli", "http"], shell: ["powershell", "pwsh", "cmd", "wsl"], background: ["dots", "grid", "plain"], theme: ["system", "light", "dark"],
};
const URLS = ["plannerUrl"];
// Sane ranges (inclusive). maxWorkers/maxRetries may be stored as numeric strings; fontSize is a px string.
const RANGES: Record<string, [number, number]> = { maxWorkers: [1, 32], maxRetries: [0, 20], fontSize: [6, 48], dailyTokens: [0, 1e11], taskTokens: [0, 1e11] };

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
