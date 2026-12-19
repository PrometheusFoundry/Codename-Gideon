// Langflow per project: Gideon runs one local Langflow (Langflow Desktop's own Python environment) with its own data folder,
// and keeps one Langflow project per Gideon project, holding a "Gideon · <project>" map of the live flow.
// Pure, no imports, so node tests can run it. The caller hands in `Run`, one program run (invoke run_cmd in the app).

export type Run = (program: string, args: string[], stdin?: string) => Promise<{ code: number; stdout: string; stderr?: string }>;
/** 7860 is Langflow Desktop's: it kills whatever holds that port when it starts, so Gideon's server stays off it. */
export const PORT = 7861;
const BASE = `http://127.0.0.1:${PORT}`;
export const exePath = (home: string) => `${home}/AppData/Local/com.LangflowDesktop/.langflow-venv/Scripts/langflow.exe`;
export const dataDir = (home: string) => `${home}/.paddock/langflow`;
export const projectUrl = (id: string) => `${BASE}/flows/folder/${id}`;
export const flowUrl = (id: string) => `${BASE}/flow/${id}`;

export const isUp = (run: Run) => run("curl.exe", ["-s", "-m", "3", "-o", "NUL", "-w", "%{http_code}", `${BASE}/health_check`]).then((r) => r.stdout.trim() === "200", () => false);

const ps = (s: string) => `'${s.replace(/'/g, "''")}'`;
/** The PowerShell line that starts the server detached and hidden: it outlives Gideon until Stop or a reboot. */
export function startScript(home: string) {
  const dir = dataDir(home);
  const env: Record<string, string> = { LANGFLOW_CONFIG_DIR: dir, LANGFLOW_DATABASE_URL: `sqlite:///${dir}/langflow.db`, LANGFLOW_AUTO_LOGIN: "true", LANGFLOW_SKIP_AUTH_AUTO_LOGIN: "true", LANGFLOW_CORS_ORIGINS: BASE, // only Langflow's own pages may call it from a browser; Gideon uses curl, which has no origin
   
    LANGFLOW_WORKERS: "1", LANGFLOW_OPEN_BROWSER: "false", DO_NOT_TRACK: "true", PYTHONIOENCODING: "utf-8" };
  return [`$ErrorActionPreference='Stop'`, `New-Item -ItemType Directory -Force ${ps(dir)} | Out-Null`, ...Object.entries(env).map(([k, v]) => `$env:${k}=${ps(v)}`),
    `Start-Process -FilePath ${ps(exePath(home))} -ArgumentList 'run','--host','127.0.0.1','--port','${PORT}','--no-open-browser' -WindowStyle Hidden -RedirectStandardOutput ${ps(`${dir}/server.log`)} -RedirectStandardError ${ps(`${dir}/server.err.log`)}`].join("; ");
}
export const start = (run: Run, home: string) => run("powershell.exe", ["-NoProfile", "-Command", startScript(home)]);

/** Everything of this server: the listener and each process started with this port, children included. On this PC netstat lists no listeners and -State reads blank, so neither is used. */
export const stopScript = () => `$ids = @(Get-NetTCPConnection -LocalPort ${PORT} -ErrorAction SilentlyContinue | Where-Object OwningProcess -gt 0 | ForEach-Object OwningProcess) + @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match '--port\W+${PORT}\b' } | ForEach-Object ProcessId); $ids | Sort-Object -Unique | ForEach-Object { taskkill /PID $_ /T /F | Out-Null }; @($ids).Count`;
export const stop = (run: Run) => run("powershell.exe", ["-NoProfile", "-Command", stopScript()]);
/** Free commit memory in GB: what Langflow needs is commit, which runs out long before RAM on this PC. */
export const freeGb = (run: Run) => run("powershell.exe", ["-NoProfile", "-Command", "(Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory"]).then((r) => +r.stdout.trim() / 1048576);
/** Measured 2026-10-31: running Langflow took free commit from 3.0 GB to 0.3 GB. Under this, starting it on its own could starve everything else. */
export const NEEDS_GB = 3.5;

/** Measured first start: 276 s. Past this with no answer, give up and show the error log instead of waiting forever. */
export const START_TIMEOUT_MS = 10 * 60000;
/** Poll the health check every 3 s while starting (it takes minutes; 3 s is cheap), every 15 s once settled. */
export const pollEveryMs = (starting: boolean) => (starting ? 3000 : 15000);
/** One line for the Workflows tab while waiting, and the timeout message when the wait is over. Pure; the caller keeps the clock. */
export function startProgress(startedAt: number, now: number, errTail = ""): { timedOut: boolean; message: string } {
  const s = Math.max(0, Math.round((now - startedAt) / 1000));
  if (now - startedAt > START_TIMEOUT_MS) return { timedOut: true, message: `Langflow did not answer in ${Math.round(START_TIMEOUT_MS / 60000)} minutes. ${errTail.slice(-400)}`.trim() };
  return { timedOut: false, message: `Starting Langflow, ${s} s so far. The first start took about 276 s.` };
}

async function api(run: Run, token: string, method: string, path: string, body?: object) {
  const args = ["-s", "-m", "20", "-X", method, "-w", "\n%{http_code}", "-H", "Content-Type: application/json"];
  if (token) args.push("-H", `Authorization: Bearer ${token}`);
  if (body) args.push("--data-binary", "@-");
  const r = await run("curl.exe", [...args, `${BASE}${path}`], body ? JSON.stringify(body) : undefined);
  const cut = r.stdout.lastIndexOf("\n"), code = +r.stdout.slice(cut + 1), text = r.stdout.slice(0, Math.max(cut, 0));
  if (!(code >= 200 && code < 300)) throw new Error(`Langflow ${method} ${path}: HTTP ${code || "no answer"} ${text.slice(0, 200)}`);
  if (!text) return null;
  try { return JSON.parse(text); } catch { throw new Error(`Langflow ${method} ${path}: answer was not JSON: ${text.slice(0, 120)}`); }
}

export interface Synced { projectId: string; flowId: string; hash: string }
const hashOf = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h); };

/** Makes sure the Langflow project and its map flow exist, and updates only that flow when the map changed. Never touches the user's other flows. */
export async function syncProject(run: Run, name: string, flow: { name: string; description: string; data: { nodes: unknown[] } }, known?: Synced): Promise<Synced> {
  const hash = hashOf(JSON.stringify(flow.data));
  if (known?.hash === hash) return known;
  const token = String((await api(run, "", "GET", "/api/v1/auto_login"))?.access_token ?? "");
  const projects: { id: string; name: string }[] = await api(run, token, "GET", "/api/v1/projects/");
  const p = projects.find((x) => x.id === known?.projectId) ?? projects.find((x) => x.name === name) ?? await api(run, token, "POST", "/api/v1/projects/", { name, description: `Gideon project ${name}`, components_list: [], flows_list: [] });
  const page = await api(run, token, "GET", `/api/v1/projects/${p.id}`);
  const flows: { id: string; name: string }[] = Array.isArray(page?.flows) ? page.flows : page?.flows?.items ?? [];
  const f = flows.find((x) => x.name === flow.name);
  const body = { name: flow.name, description: flow.description, data: flow.data, folder_id: p.id };
  const saved = f ? await api(run, token, "PATCH", `/api/v1/flows/${f.id}`, body) : await api(run, token, "POST", "/api/v1/flows/", body);
  return { projectId: p.id, flowId: saved?.id ?? f?.id ?? "", hash };
}
