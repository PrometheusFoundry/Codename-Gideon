// Minimal Chrome DevTools Protocol client over the built-in WebSocket (Node 22+). No dependencies.
// Only attaches to a browser this module launched itself, with a throwaway profile. It never attaches to the user's browser or the installed Gideon.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CANDIDATES = [
  process.env.GIDEON_CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  ...(process.env.PLAYWRIGHT_BROWSERS_PATH ? [] : ["/opt/pw-browsers/chromium/chrome-linux64/chrome", "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome"]),
].filter(Boolean);

export const findBrowser = () => CANDIDATES.find((p) => existsSync(p)) ?? null;

export async function launch(browserPath) {
  const dir = mkdtempSync(join(tmpdir(), "gideon-cdp-"));
  const proc = spawn(browserPath, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--no-sandbox", "--disable-gpu", "--no-first-run", "--window-size=1440,900", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = "";
    const t = setTimeout(() => reject(new Error("browser did not report a DevTools endpoint in 15 s")), 15000);
    proc.stderr.on("data", (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) { clearTimeout(t); resolve(m[1]); } });
    proc.on("exit", (c) => { clearTimeout(t); reject(new Error(`browser exited early (${c})`)); });
  });
  const close = () => { try { proc.kill(); } catch {} try { rmSync(dir, { recursive: true, force: true }); } catch {} };
  return { wsUrl, close };
}

/** One CDP connection. `send(method, params, sessionId)`; `on(method, fn)` for events. */
export async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("DevTools connection failed")); });
  let id = 0; const pending = new Map(); const handlers = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.rej(new Error(`${msg.error.message}`)) : p.res(msg.result); }
    else if (msg.method) for (const h of handlers) h(msg);
  };
  return {
    send: (method, params = {}, sessionId) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) })); }),
    on: (fn) => handlers.push(fn),
    close: () => ws.close(),
  };
}
