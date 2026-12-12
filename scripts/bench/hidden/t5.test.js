import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync("web/index.html", "utf8");
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const rule = (sel) => { const m = html.match(new RegExp(sel.replace(".", "\\.") + "\\s*\\{([^}]*)\\}")); return m ? m[1] : ""; };
const colors = (css) => ({ bg: (css.match(/background(?:-color)?:\s*(#[0-9a-f]{6})/i) || [])[1], fg: (css.match(/(?:^|[;\s])color:\s*(#[0-9a-f]{6})/i) || [])[1] });

test("page language is set", () => assert.match(html, /<html[^>]*\blang=["'][a-z-]+["']/i));
test("viewport meta present", () => assert.match(html, /<meta[^>]*name=["']viewport["']/i));
test("images have alt text", () => { const imgs = html.match(/<img\b[^>]*>/gi) || []; assert.ok(imgs.length > 0 && imgs.every((i) => /\balt=["'][^"']+["']/i.test(i))); });
test("search field has a label", () => assert.ok(/<label[^>]*for=["']q["']/i.test(html) || /<input[^>]*aria-label=/i.test(html)));
test("buy control is a real button", () => { assert.match(html, /<button\b/i); assert.doesNotMatch(html, /<div[^>]*onclick/i); });
test("headings do not skip levels", () => assert.doesNotMatch(html, /<h4/i));
test("link text is descriptive", () => assert.doesNotMatch(html, />\s*click here\s*</i));
test("body text contrast is at least 4.5", () => { const c = colors(rule("body")); assert.ok(c.fg && c.bg && ratio(c.fg, c.bg) >= 4.5); });
test("buy button contrast is at least 4.5", () => { const c = colors(rule(".buy")); assert.ok(c.fg && c.bg && ratio(c.fg, c.bg) >= 4.5); });
