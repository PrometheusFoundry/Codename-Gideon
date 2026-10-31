// Tests for src/guard.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { safeToken, safeUrl, insideRoot, docUrl } from "../src/guard.ts";

test("safeToken accepts real model ids", () => {
  for (const s of ["sonnet", "claude-sonnet-5-5", "nv:nvidia/x", "local:qwen3.5:0.8b", "gpt-4o@2024+x"]) assert.ok(safeToken(s), s);
});
test("safeToken rejects shell injection", () => {
  for (const s of ["sonnet & calc", 'x" --foo', "a;b", "$(x)", "a\nb", "a b", "`x`", "a|b", "a>b", "-x", "", "a".repeat(101), "a%PATH%", "a^b"]) assert.ok(!safeToken(s), JSON.stringify(s));
  assert.ok(!safeToken(undefined));
});
test("safeUrl accepts http(s) only, no metacharacters", () => {
  assert.ok(safeUrl("https://example.com/a?b=1&c=2"));
  assert.ok(safeUrl("http://localhost:3000"));
  for (const s of ["javascript:alert(1)", "file:///c:/x", "ftp://x", "https://a.com/x y", 'https://a.com/"x', "https://a.com\nfoo", "https://a.com/x|calc", "notaurl", ""]) assert.ok(!safeUrl(s), JSON.stringify(s));
});
test("insideRoot basics and .. escapes", () => {
  assert.ok(insideRoot("/repo/a/b.html", ["/repo"]));
  assert.ok(insideRoot("/repo", ["/repo"]));
  assert.ok(!insideRoot("/repo/../etc/passwd", ["/repo"]));
  assert.ok(!insideRoot("/repo2/a", ["/repo"]));
  assert.ok(!insideRoot("/repo/a/../../x", ["/repo"]));
  assert.ok(insideRoot("/repo/a/../b", ["/repo"]));
  assert.ok(!insideRoot("/x", [undefined, ""]));
  assert.ok(!insideRoot("../x", ["/repo"]));
});
test("insideRoot handles mixed separators and drive-letter case", () => {
  assert.ok(insideRoot("C:\\Users\\me\\proj/sub\\a.html", ["c:/users/ME/proj"]));
  assert.ok(insideRoot("c:/Proj/./a", ["C:\\proj\\"]));
  assert.ok(!insideRoot("C:\\proj\\..\\Windows\\x", ["C:\\proj"]));
  assert.ok(!insideRoot("D:\\proj\\a", ["C:\\proj"]));
  assert.ok(!insideRoot("C:\\proj2\\a", ["C:\\proj"]));
});

test("docUrl keeps path segments so relative links resolve", () => {
  assert.equal(docUrl("C:\\Users\\a b\\out\\graph.html", true), "http://gdoc.localhost/C%3A/Users/a%20b/out/graph.html");
  assert.equal(docUrl("/home/u/x#1.html", false), "gdoc://localhost/home/u/x%231.html");
});
