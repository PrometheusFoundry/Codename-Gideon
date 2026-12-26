// Pure rules for the native runtime check: where the real app is, what environment it is started with, and how probe results become findings.
// No browser, no process, no file access, so it is unit-tested everywhere. The launcher is native.mjs and only runs on Windows.
import { evaluateRuntime } from "./runtimecheck.mjs";
import { join } from "node:path";

/** The built app to start. GIDEON_NATIVE_EXE wins; then the release build in this checkout; then the installed app. Returns a plan or a NOT_RUN reason. */
export function nativePlan({ env = {}, platform = process.platform, root, exists = () => false }) {
  if (platform !== "win32") return { status: "NOT_RUN", reason: `the native app only runs on Windows (this is ${platform}); the web-UI runtime check still works here` };
  const candidates = [env.GIDEON_NATIVE_EXE, join(root, "src-tauri", "target", "release", "gideon.exe"), env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Gideon", "gideon.exe")].filter(Boolean);
  const exe = candidates.find((p) => exists(p));
  return exe ? { status: "READY", exe } : { status: "NOT_RUN", reason: "no built app found (set GIDEON_NATIVE_EXE, or run `npx tauri build`)" };
}

/** Environment for the child app. Its data folders point into `tmp`, so the user's real boards, settings and ~/.paddock are never read or written. API keys are removed so a test run cannot call a model. */
export function isolatedEnv(base, tmp, port) {
  const e = { ...base };
  for (const k of Object.keys(e)) if (/(_API_KEY|_TOKEN|_SECRET)$/i.test(k) || /^(ANTHROPIC|NVIDIA|GIDEON_.*KEY)/i.test(k)) delete e[k];
  const sep = tmp.includes("\\") ? "\\" : "/";
  const at = (n) => `${tmp}${sep}${n}`;
  return { ...e, APPDATA: at("appdata"), LOCALAPPDATA: at("localappdata"), USERPROFILE: at("home"), HOME: at("home"), TEMP: at("temp"), TMP: at("temp"),
    WEBVIEW2_USER_DATA_FOLDER: at("webview"), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}` };
}

/** Probes run inside the real window. Each returns { name, ok, detail }. The expression strings are fixed here; nothing from outside is spliced in. */
export const PROBES = [
  { name: "tauri-shell", expr: "typeof window.__TAURI_INTERNALS__?.invoke === 'function'" },
  // The same native command the Assurance page uses to run `node scripts/gea.mjs`: proves run_cmd can start node from inside the app.
  { name: "run_cmd-node", expr: "window.__TAURI_INTERNALS__.invoke('run_cmd',{cwd:__GEA_CWD__,program:'node',args:['--version'],stdin:null,timeoutSecs:20}).then(r=>({code:r.code,out:String(r.stdout||'').trim().slice(0,40)}))" },
];

/** metrics as for evaluateRuntime, plus `probes`: [{name, ok, detail}]. A failed probe fails the check; a missing probe list never passes. */
export function evaluateNative(metrics, budget = {}) {
  const base = evaluateRuntime(metrics, budget);
  const findings = [...base.findings];
  const probes = metrics.probes ?? [];
  if (!probes.length) findings.push({ level: "FAIL", area: "native", message: "no native probe ran", path: "probes" });
  for (const p of probes) if (!p.ok) findings.push({ level: "FAIL", area: "native", message: `native probe ${p.name} failed: ${String(p.detail ?? "").slice(0, 160)}`, path: p.name });
  return { status: findings.some((f) => f.level === "FAIL") ? "FAIL" : "PASS", findings };
}
