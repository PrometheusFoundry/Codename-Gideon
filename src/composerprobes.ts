// Real availability checks for the composer's model list. Each check is read-only and sends no prompt: it asks a CLI or a service what it has.
// `invoke` is passed in (Tauri's in the app, a fake in tests), so the parsing below is tested without Tauri.
// Claude: `claude auth status` proves the CLI is signed in, not that a given model is open to you, so Claude rows stay "not confirmed".
// NVIDIA: key present, then the catalog listing. Ollama: /api/tags. Antigravity: `agy models`.
import type { ProbeDeps } from "./modelavail.ts";

export type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
interface CmdOut { code: number; stdout: string; stderr: string }

const run = (invoke: Invoke, program: string, args: string[], timeoutSecs: number) => invoke<CmdOut>("run_cmd", { cwd: ".", program, args, stdin: null, timeoutSecs });
const firstLine = (s: string) => s.trim().split(/\r?\n/)[0]?.slice(0, 160) ?? "";

/** Reads the JSON of `claude auth status`. Anything else counts as not signed in, with the reason. */
export function parseClaudeAuth(out: CmdOut): { ok: boolean; error?: string } {
  if (out.code !== 0) return { ok: false, error: firstLine(out.stderr || out.stdout) || `claude exited with ${out.code}` };
  try { return JSON.parse(out.stdout).loggedIn === true ? { ok: true } : { ok: false, error: "Claude CLI is not signed in" }; }
  catch { return { ok: false, error: "could not read `claude auth status`" }; }
}

/** The ids in `agy models`: tab-separated "id  Display name" lines after a "Fetching" line. */
export function parseAgyModels(out: CmdOut): { ok: boolean; models: string[] | null; error?: string } {
  if (out.code !== 0) return { ok: false, models: null, error: firstLine(out.stderr || out.stdout) || `agy exited with ${out.code}` };
  const ids = out.stdout.split(/\r?\n/).map((l) => l.split("\t")[0].trim()).filter((id) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id) && !/^fetching$/i.test(id));
  return ids.length ? { ok: true, models: ids } : { ok: true, models: null, error: "agy listed no models" };
}

export const parseOllamaTags = (stdout: string): string[] | null => {
  try { const m = JSON.parse(stdout).models; return Array.isArray(m) ? m.map((x: { name?: string }) => String(x.name ?? "")).filter(Boolean) : null; } catch { return null; }
};

export const parseNvidiaCatalog = (body: string): string[] | null => {
  try { const d = JSON.parse(body).data; return Array.isArray(d) ? d.map((m: { id?: string }) => String(m.id ?? "")).filter(Boolean) : null; } catch { return null; }
};

export function makeProbeDeps(invoke: Invoke, breakerOpen?: (spec: string) => boolean): ProbeDeps {
  return {
    claudeOk: () => run(invoke, "claude", ["auth", "status"], 15).then(parseClaudeAuth, () => ({ ok: false, error: "Claude CLI not found" })),
    nvidiaKeySet: () => invoke<boolean>("nvidia_key").catch(() => false),
    nvidiaCatalog: () => invoke<string>("nvidia_post", { path: "models", body: null, timeoutSecs: 10 }).then(parseNvidiaCatalog, () => null),
    ollamaTags: () => run(invoke, "curl.exe", ["-s", "-m", "3", "http://localhost:11434/api/tags"], 5).then((o) => (o.code === 0 ? parseOllamaTags(o.stdout) : null), () => null),
    antigravityOk: () => run(invoke, "agy", ["models"], 15).then(parseAgyModels, () => ({ ok: false, models: null, error: "agy (Antigravity CLI) not found" })),
    breakerOpen,
  };
}
