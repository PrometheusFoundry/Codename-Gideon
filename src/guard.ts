// Pure input guards for text that reaches a shell or the filesystem. No DOM, no Tauri.

/** Model/agent ids only: claude-sonnet-5-5, nv:nvidia/x, local:qwen3.5:0.8b. Nothing a shell treats specially. */
export const safeToken = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9][\w.:\/@+-]{0,99}$/.test(s);

/** http(s) URL with no whitespace, quotes or control characters (safe as a single process argument). */
export function safeUrl(s: unknown): s is string {
  if (typeof s !== "string" || !s || s.length > 2048 || /[\s"'`<>^|\\\x00-\x1f\x7f]/.test(s)) return false;
  try { const u = new URL(s); return u.protocol === "http:" || u.protocol === "https:"; } catch { return false; }
}

/** [head, ...segments]; Windows drive and UNC paths compare case-insensitively. null if `..` climbs above the start. */
function norm(p: string): string[] | null {
  const s = p.replace(/\\/g, "/");
  const m = /^(?:([a-z]:)\/?|(\/\/)|(\/))?/i.exec(s)!;
  const win = !!(m[1] || m[2]);
  const head = m[1] ? m[1].toLowerCase() + "/" : m[2] ? "//" : m[3] ? "/" : "";
  const out: string[] = [];
  for (const seg of s.slice(m[0].length).split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") { if (!out.length) return null; out.pop(); } else out.push(win ? seg.toLowerCase() : seg);
  }
  return [head, ...out];
}

/** True only when `path` is the root or lies inside one of `roots` (after resolving . and .., either separator). */
export function insideRoot(path: string, roots: (string | undefined | null)[]): boolean {
  const p = norm(path);
  if (!p) return false;
  for (const r of roots) {
    const q = r ? norm(r) : null;
    if (q && q.length <= p.length && q.every((x, i) => x === p[i])) return true;
  }
  return false;
}

/** URL of a local file on Gideon's `gdoc` protocol (Rust checks it against the allowed folders and serves it sandboxed).
 *  Segments stay separate so a page's relative links (scripts, data) resolve next to it. */
export function docUrl(path: string, win = /Windows/.test(globalThis.navigator?.userAgent ?? "")): string {
  const segs = path.replace(/\\/g, "/").split("/").filter(Boolean).map(encodeURIComponent);
  return (win ? "http://gdoc.localhost/" : "gdoc://localhost/") + segs.join("/");
}
