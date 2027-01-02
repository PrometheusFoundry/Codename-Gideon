// Contrast guard for the text tokens (WCAG 2.x). Reads the real :root blocks in src/styles.css, so a token edit that
// drops text below 4.5:1 on any surface fails here instead of in front of an operator.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
type RGBA = [number, number, number, number];

function block(sel: string): string {
  const i = css.indexOf(sel + " {");
  assert.ok(i >= 0, `no ${sel} block`);
  return css.slice(i, css.indexOf("\n}", i));
}
function parse(c: string): RGBA {
  c = c.trim();
  if (c.startsWith("#")) { const h = c.length === 4 ? [...c.slice(1)].map((x) => x + x).join("") : c.slice(1); return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16)).concat(1) as RGBA; }
  const m = /rgba?\(([^)]+)\)/.exec(c); assert.ok(m, `cannot read colour ${c}`);
  const p = m[1].split(",").map(Number); return [p[0], p[1], p[2], p[3] ?? 1];
}
const token = (b: string, name: string) => { const m = new RegExp(`${name}:\\s*([^;]+);`).exec(b); assert.ok(m, `${name} missing`); return m[1]; };
const over = (f: RGBA, bg: RGBA): RGBA => [0, 1, 2].map((i) => f[i] * f[3] + bg[i] * (1 - f[3])).concat(1) as RGBA;
const lum = (c: RGBA) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const ratio = (a: RGBA, b: RGBA) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// Dark tokens live in the base :root block; the light block overrides some of them in one line.
const dark = block(":root");
const light = block(':root[data-theme="light"]');
for (const [name, b, base] of [["dark", dark, dark], ["light", light, dark]] as const) {
  test(`text tokens reach 4.5:1 on every surface (${name})`, () => {
    const get = (n: string) => parse(new RegExp(`${n}:\\s*([^;]+);`).test(b) ? token(b, n) : token(base, n));
    for (const surface of ["--bg", "--panel", "--panel-2", "--panel-3"]) {
      const s = get(surface);
      for (const ink of ["--ink", "--ink-soft", "--muted", "--dim"]) {
        const r = ratio(over(get(ink), s), s);
        assert.ok(r >= 4.5, `${name} ${ink} on ${surface} is ${r.toFixed(2)}:1, needs 4.5`);
      }
    }
  });
}
test("scales are defined", () => {
  for (const n of ["--fs-1", "--fs-6", "--sp-1", "--sp-6", "--r-1", "--r-4", "--dur-fast", "--dur-slow", "--ease-io", "--stagger"]) assert.ok(dark.includes(n + ":"), `${n} missing`);
});
