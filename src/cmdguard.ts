// The repo-local .paddock/ folder is NOT protected: GIDEON's agents append to .paddock/patterns.md by design.
// Warn-only check of one Bash command's TEXT for habits that damage shared work. No imports, erasable TS only.
// A speed bump, not a sandbox: it reads the text only (no expansion, aliases, scripts or subshells), so it is easy to get
// around on purpose. It never blocks and never throws; callers show the findings as a notice.
type Finding = { rule: string; detail: string };
type Tok = { t: string; q: boolean };
export const DEFAULT_ROOTS = ["%APPDATA%\\com.paddock.app", "AppData/Roaming/com.paddock.app", "~/.paddock", "Obsidian Vault", "~/.claude"];

function segments(cmd: string, hash: boolean): Tok[][] { // hash: # starts a comment (not in cmd.exe)
  const out: Tok[][] = []; let seg: Tok[] = []; let cur = ""; let has = false; let q = false; let quote = "";
  const word = () => { if (has) seg.push({ t: cur, q }); cur = ""; has = false; q = false; };
  const cut = () => { word(); if (seg.length) out.push(seg); seg = []; };
  for (let i = 0; i < cmd.length; i++) {
    const ch = cmd[i];
    if (quote) { if (ch === quote) quote = ""; else cur += ch; continue; }
    if (ch === "\\" && (cmd[i + 1] === "\n" || (cmd[i + 1] === "\r" && cmd[i + 2] === "\n"))) { i += cmd[i + 1] === "\n" ? 1 : 2; continue; } // line continuation: joined
    if (hash && ch === "#" && !has) { while (i + 1 < cmd.length && cmd[i + 1] !== "\n" && cmd[i + 1] !== "\r") i++; continue; } // a comment starts a word only; a#b and URL#frag stay
    if (ch === '"' || ch === "'") { if (!has) q = true; quote = ch; has = true; }
    else if (ch === "&" && cmd[i + 1] !== "&" && (cmd[i - 1] === ">" || cmd[i - 1] === "<" || cmd[i + 1] === ">")) { cur += ch; has = true; } // 2>&1, >&2, &>file are redirections
    else if (ch === ";" || ch === "|" || ch === "&" || ch === "(" || ch === ")" || ch === "\n" || ch === "\r") { cut(); if (ch === "&" && cmd[i + 1] === "&") i++; }
    else if (/[\s\u0085]/.test(ch)) word(); // U+0085 is white space in the Rust port too
    else { cur += ch; has = true; }
  }
  cut();
  return out;
}

const norm = (p: string) => p.replace(/\\/g, "/").toLowerCase().replace(/%appdata%|\$\{?(env:)?appdata\}?/g, "~/appdata/roaming").replace(/%userprofile%|\$\{?(env:)?(home|userprofile)\}?/g, "~").replace(/\/{2,}/g, "/");
const DANGER = new Set(["/", "/*", "~", "~/", "~/*", "*", "c:", "c:/", "c:/*", "./*"]);
const DRIVE = /^(\/mnt)?(\/[a-z]|[a-z]:)(\/\*?)?$/, HOMEDIR = /^(\/mnt)?(\/[a-z]\/users|[a-z]:\/users|\/home|\/users)\/[^/]+(\/\*?)?$/; // /c, D:\, /c/Users/name, C:\Users\name\*, /home/name, /Users/name
const isDanger = (p: string) => { const n = norm(p); return DANGER.has(n) || DRIVE.test(n) || HOMEDIR.test(n); };
function inRoot(p: string, roots: string[]): boolean {
  const t = norm(p) + "/";
  return roots.some((raw) => {
    const r = norm(String(raw)).replace(/\/+$/, "");
    if (!r) return false;
    if (r.startsWith("~/")) { const s = r.slice(2); return t.startsWith(`~/${s}/`) || new RegExp(`(^|/)(home|users)/[^/]+/${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/`).test(t); }
    return t.startsWith(r + "/") || t.includes("/" + r + "/");
  });
}

const PS_RECURSE = /^-r(e(c(u(r(s(e)?)?)?)?)?)?$/i; // any unambiguous prefix of -Recurse
const GIT_OPT2 = /^(-[Cc]|--(git-dir|work-tree|namespace|super-prefix|config-env))$/; // global options whose value is the next word
const WRAP_OPT2 = /^(-[ugpCDRTU]|--(user|group|prompt|unset|chdir))$/; // sudo and env options whose value is the next word
// The script a shell is asked to run (-c / /c / -Command), or undefined. cmd and PowerShell take the rest of the line.
function inner(name: string, args: string[]): string | undefined {
  const at = (re: RegExp) => args.findIndex((a) => re.test(a));
  if (/^(bash|sh|zsh|dash)$/.test(name)) { const i = at(/^-[A-Za-z]*c$/); return i < 0 ? undefined : args[i + 1]; }
  const i = at(name === "cmd" ? /^\/[ck]$/i : /^-c(o(m(m(a(n(d)?)?)?)?)?)?$/i);
  return i < 0 || !/^(cmd|powershell|pwsh)$/.test(name) ? undefined : args.slice(i + 1).join(" ");
}

export function checkCommand(cmd: unknown, protectedRoots: string[] = []): Finding[] {
  const found: Finding[] = [];
  if (typeof cmd !== "string") return found;
  try {
    const roots = [...DEFAULT_ROOTS, ...(Array.isArray(protectedRoots) ? protectedRoots.filter((r) => typeof r === "string") : [])];
    const add = (rule: string, detail: string) => found.push({ rule, detail });
    const scan = (text: string, depth: number, hash = true): void => { for (const seg of segments(text, hash)) {
      const raw = seg.map((x) => x.t);
      const targets: string[] = []; // paths named by a redirection
      seg.forEach((x, i) => { const m = !x.q && /^(\d*|&)>>?(?!&)(.*)$/.exec(x.t); if (m) { const p = m[2] || seg[i + 1]?.t; if (p && !p.startsWith("&")) targets.push(p); } });
      for (const p of targets) if (inRoot(p, roots)) add("protected-write", `redirect into protected path ${p}`);
      let k = 0;
      for (;;) { // skip assignments, simple wrappers, shell keywords and `timeout [opts] N`
        const w = raw[k] ?? "";
        if (/^(sudo|command|env|nohup)$/i.test(w)) { k++; while (raw[k]?.startsWith("-")) k += WRAP_OPT2.test(raw[k]) ? 2 : 1; }
        else if (/^[A-Za-z_]\w*=/.test(w) || /^(then|do|else|elif|if|while|until|time|!|\{)$/i.test(w)) k++;
        else if (w.toLowerCase() === "timeout") { k++; while (raw[k]?.startsWith("-")) k += /^(-[ks]|--(kill-after|signal))$/.test(raw[k]) ? 2 : 1; if (/^\d[\d.]*[smhd]?$/.test(raw[k] ?? "")) k++; }
        else break;
      }
      const name = (raw[k] ?? "").replace(/^.*[\\/]/, "").replace(/\.exe$/i, "").toLowerCase();
      const args = raw.slice(k + 1);
      const flag = (re: RegExp) => args.some((a) => re.test(a));
      const paths = args.filter((a) => !/^-/.test(a) && (name === "rm" || !/^\/[A-Za-z]$/.test(a)) && !/^\d*>/.test(a));
      const script = depth < 3 ? inner(name, args) : undefined;
      if (script) scan(script, depth + 1, name !== "cmd");
      if (name === "git") {
        let i = 0; while (i < args.length && args[i].startsWith("-")) i += GIT_OPT2.test(args[i]) ? 2 : 1;
        const sub = args[i], rest = args.slice(i + 1);
        const bad = (d: string) => add("shared-tree-git", d);
        if (sub === "checkout" && (rest.includes("--") || rest.includes("."))) bad("git checkout discards working-tree changes");
        else if (sub === "restore" && !(rest.some((a) => a === "--staged" || a === "-S") && !rest.some((a) => a === "--worktree" || a === "-W"))) bad("git restore overwrites working-tree files");
        else if (sub === "stash" && !["list", "show"].includes(rest[0])) bad("git stash moves every thread's uncommitted work");
        else if (sub === "clean" && rest.some((a) => a === "--force" || /^-[A-Za-z]*f/.test(a)) && !rest.some((a) => a === "--dry-run" || /^-[A-Za-z]*n/.test(a))) bad("git clean -f deletes untracked files");
        else if (sub === "reset" && rest.includes("--hard")) bad("git reset --hard discards uncommitted work");
        else if (sub === "add" && rest.some((a) => a === "-A" || a === "--all" || a === ".")) bad("stage named files, not the whole tree");
        else if (sub === "push" && rest.some((a) => a.startsWith("--force") || /^-[A-Za-z]*f/.test(a) || (a.length > 1 && a.startsWith("+")))) add("force-push", "force push can overwrite remote history");
      } else if (name === "rm" && flag(/^(--recursive|-[A-Za-z]*[rR][A-Za-z]*)$/) || (/^(rmdir|rd|del|erase)$/.test(name) && (flag(/^\/s$/i) || flag(PS_RECURSE))) || (/^(remove-item|ri)$/.test(name) && flag(PS_RECURSE))) {
        const hit = paths.find((p) => isDanger(p) || inRoot(p, roots));
        if (hit !== undefined) add("recursive-delete", `recursive delete of ${hit}`);
      } else if (/^(shred|wipefs|srm)$/.test(name) || (/^(chmod|chown|chgrp)$/.test(name) && flag(/^(--recursive|-[A-Za-z]*R[A-Za-z]*)$/)) || (name === "find" && flag(/^(-delete|-exec(dir)?)$/) && (!flag(/^-exec(dir)?$/) || args.some((a) => /^(rm|shred|rmdir)$/.test(a))))) {
        const cut = args.findIndex((a) => a.startsWith("-") || a === "(" || a === "!");
        const hit = (name === "find" ? args.slice(0, cut < 0 ? args.length : cut) : paths).find((p) => isDanger(p) || inRoot(p, roots));
        if (hit !== undefined) add("destructive-verb", `${name} on ${hit} (jcode command-risk idea: judge blast radius, not the command name)`);
      } else if (name === "dd") {
        const of = args.find((a) => /^of=/i.test(a))?.slice(3);
        if (of !== undefined && (/^\/dev\/(sd|nvme|hd|disk|vd)/.test(norm(of)) || isDanger(of) || inRoot(of, roots))) add("destructive-verb", `dd writes to ${of}`);
      } else if (/^(mv|move-item|truncate|clear-content)$/.test(name)) {
        const hit = paths.find((p) => inRoot(p, roots));
        if (hit !== undefined) add("protected-write", `${name} touches protected path ${hit}`);
      }
    } };
    scan(cmd, 0);
  } catch { /* a speed bump must never throw */ }
  return found;
}
