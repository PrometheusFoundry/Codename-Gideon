// Headless screenshots of every main page, for design review and before/after checks.
// Uses a mocked Tauri backend and an empty state, so it shows layout and style, not live data.
// Usage: npm run design:shots -- [outDir] [dark|light]     (starts vite on port 5199 itself)
// Needs Playwright with a Chromium available (`require('playwright')`); it does not install anything.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const out = process.argv[2] || "design-shots", scheme = process.argv[3] === "light" ? "light" : "dark";
mkdirSync(out, { recursive: true });
let chromium;
try { ({ chromium } = createRequire(import.meta.url)("playwright")); }
catch { console.error("Playwright is not installed here (npm i -g playwright, or set NODE_PATH). Nothing was changed."); process.exit(1); }

const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", "5199", "--strictPort"], { stdio: "ignore" });
try {
  await new Promise((r) => setTimeout(r, 4000));
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme })).newPage();
  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
      transformCallback: (f) => { const id = Math.floor(Math.random() * 1e9); window["_" + id] = f; return id; },
      invoke: async (cmd) => (cmd === "load_state" ? "" : cmd === "app_dir" ? "/tmp/x" : null),
    };
  });
  await page.goto("http://localhost:5199/");
  await page.waitForTimeout(2500);
  const names = ["overview", "boards", "agile", "tasks", "processes", "workflows", "agents", "models", "usage"];
  for (let i = 0; i < names.length; i++) {
    await page.keyboard.press("Digit" + (i + 1));
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(out, `${i + 1}-${names[i]}-${scheme}.png`) });
  }
  await browser.close();
  console.log(`wrote ${names.length} screenshots to ${out}`);
} finally { vite.kill(); }
