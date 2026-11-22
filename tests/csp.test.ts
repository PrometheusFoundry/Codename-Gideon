import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The CSP allows only the exact jsdelivr folders the voice libraries load their WASM from. An upgrade changes the version: update the CSP with it.
test("CSP jsdelivr paths match the installed voice library versions", () => {
  const csp: string = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")).app.security.csp;
  const v = (f: string) => JSON.parse(readFileSync(`node_modules/${f}/package.json`, "utf8")).version;
  for (const path of [`onnxruntime-web@${v("onnxruntime-web")}`, `onnxruntime-web@${v("kokoro-js/node_modules/onnxruntime-web")}`, `@huggingface/transformers@${v("kokoro-js/node_modules/@huggingface/transformers")}`])
    for (const dir of ["script-src", "connect-src"]) assert.ok(csp.split(";").find((d) => d.trim().startsWith(dir))!.includes(`https://cdn.jsdelivr.net/npm/${path}/dist/`), `${dir} lacks ${path}`);
  assert.ok(!/cdn\.jsdelivr\.net[;\s]/.test(csp), "no bare cdn.jsdelivr.net");
});
