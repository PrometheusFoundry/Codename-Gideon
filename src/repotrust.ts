// Repository trust gateway (idea from git-bouncer, Apache-2.0, studied as a reference: no code or text copied).
// Pure: no I/O, no model call, no process start. Takes a snapshot of a repository's files and says what is risky in it.
// One rule above all: READING a repository (as data, through Gideon's own tools) is a lower permission than EXECUTING anything from it.
// A clone that succeeded proves nothing. Execution is never "allow": it is "needs-approval" at best, bound to the exact commit that was checked.
// Fails closed: an incomplete scan, an unknown severity or an unreadable file can never produce a clean verdict.
export type Severity = "critical" | "high" | "medium" | "low" | "info";
export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];

export interface RepoFile { path: string; text?: string; size?: number; symlink?: string; unreadable?: boolean }
export interface RepoOrigin { url?: string; ref?: string; commit?: string }
export interface RepoSnapshot { files: RepoFile[]; origin?: RepoOrigin; complete?: boolean /** every file of the repository was listed */ }
export interface RepoFinding { id: string; severity: Severity; path: string; line?: number; title: string; runs: "on-open" | "on-install" | "on-build" | "never" }

export type Verdict = "clean" | "review" | "blocked" | "incomplete";
export interface RepoReport {
  verdict: Verdict; findings: RepoFinding[]; counts: Record<Severity | "unknown", number>;
  /** What Gideon may do with the repo. Reading as data is nearly always allowed; executing is never simply "allow". */
  read: "allow" | "allow-as-data-only" | "deny";
  execute: "needs-approval" | "deny";
  /** The approval a user gives is for this key only: the same commit and the same findings. */
  approvalKey?: string;
  notModeled: string[];
}

const F = (id: string, severity: Severity, path: string, title: string, runs: RepoFinding["runs"], line?: number): RepoFinding => ({ id, severity, path, title, runs, ...(line ? { line } : {}) });
const lineOf = (text: string, idx: number) => text.slice(0, idx).split("\n").length;
const lineText = (text: string, idx: number) => text.slice(text.lastIndexOf("\n", idx - 1) + 1, (text.indexOf("\n", idx) + 1 || text.length + 1) - 1);
/** Lines that defend against an attack (a stripping pattern) or only talk about it (a comment). A hidden character inside a COMMENT is still the classic attack, so only the pattern counts for those. */
const inPattern = (line: string) => /\/\[[^\]\n]*\]\+?\/[gimsuy]*|new RegExp\(/.test(line); // a regex that strips the characters
const inComment = (line: string) => /^\s*(\/\/|#|\*|\/\*)/.test(line);
const fnv = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
const base = (p: string) => p.split("/").pop() ?? p;

const BIDI = /[\u202a-\u202e\u2066-\u2069]/;                  // direction overrides: the Trojan Source set
const INVISIBLE = /[\u200b-\u200f\u2060-\u2064]|(?!^)\ufeff/;  // zero-width characters (a BOM at the very start is normal)
const DOCISH = /(^|\/)(docs?|tests?|__tests__|fixtures?|examples?|evals?|injection)\/|\.(md|mdx|txt|test\.[cm]?[jt]sx?|spec\.[cm]?[jt]sx?)$|^(README|THREAT_MODEL|SECURITY|CHANGELOG)/i; // prose and tests mention attacks without running them
const DECODE_EXEC = /\b(eval|Function)\s*\(\s*(atob|Buffer\.from)\b|base64\s+(-d|--decode)[^\n|]*\|\s*(ba|z)?sh\b|\b(curl|wget)\b[^\n|]*\|\s*(sudo\s+)?(ba|z)?sh\b|\bpowershell\b[^\n]*-(enc|encodedcommand)\b|\biex\s*\(\s*(iwr|irm|new-object)/i;
const SECRETS: [string, RegExp][] = [
  ["anthropic-key", /sk-ant-[A-Za-z0-9_-]{20,}/], ["github-token", /\bgh[pousr]_[A-Za-z0-9]{30,}/], ["aws-access-key", /\bAKIA[0-9A-Z]{16}\b/],
  ["private-key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/], ["slack-token", /\bxox[baprs]-[A-Za-z0-9-]{10,}/],
];
const BUILD_SYSTEMS: [RegExp, string][] = [
  [/(^|\/)build\.rs$/, "Rust build script (runs on cargo build)"], [/(^|\/)Makefile$/i, "Makefile"], [/(^|\/)setup\.py$/, "Python setup.py (runs on install)"],
  [/(^|\/)(pom\.xml|build\.gradle(\.kts)?)$/, "Maven or Gradle build"], [/(^|\/)CMakeLists\.txt$/, "CMake build"], [/(^|\/)Gemfile$/, "Ruby Gemfile"],
  [/\.(cs|fs|vb)proj$/, ".NET project (MSBuild can run code on open or restore)"], [/(^|\/)Dockerfile$/, "Dockerfile (running it runs its commands)"],
];

function jsonOf(text: string | undefined): any { try { return text ? JSON.parse(text) : undefined; } catch { return undefined; } }

/** Inspect a snapshot. Never throws on odd input; odd input makes the report incomplete or the finding stronger. */
export function assessRepo(snap: RepoSnapshot): RepoReport {
  const files = Array.isArray(snap?.files) ? snap.files : [];
  const out: RepoFinding[] = [], notModeled: string[] = [];
  let complete = snap?.complete === true;
  const lower = new Map<string, string>();

  for (const f of files) {
    const p = String(f?.path ?? "");
    if (!p) { complete = false; continue; }
    const text = typeof f.text === "string" ? f.text : undefined, name = base(p);
    if (f.unreadable) { complete = false; out.push(F("unreadable", "medium", p, "file could not be read, so it was not checked", "never")); }
    // --- git-level tricks
    const key = p.toLowerCase();
    if (lower.has(key) && lower.get(key) !== p) out.push(F("case-collision", "high", p, `collides with ${lower.get(key)} on a case-insensitive disk`, "never"));
    lower.set(key, p);
    if (/(^|\/)\.git[ .]*(\/|$)/i.test(p) && !/(^|\/)\.git(\/|$)/.test(p)) out.push(F("git-lookalike", "high", p, "path imitates the .git folder", "never"));
    if (f.symlink !== undefined && (/^([A-Za-z]:|[\\/])/.test(f.symlink) || f.symlink.split(/[\\/]/).includes(".."))) out.push(F("symlink-escape", "high", p, `symlink points outside the repository (${f.symlink.slice(0, 60)})`, "never"));
    if (/(^|\/)\.git\/hooks\/[^/]+$/.test(p) && !/\.sample$/.test(p)) out.push(F("git-hook", "critical", p, "a git hook ships inside the repository: it runs on commit, checkout or merge", "on-open"));
    if (name === ".gitmodules" && text) {
      for (const m of text.matchAll(/url\s*=\s*(.+)/g)) if (!/^(https:\/\/|git@[\w.-]+:)/.test(m[1].trim())) out.push(F("submodule-url", "high", p, "submodule uses an unusual transport (ext::, file:, http:)", "on-open", lineOf(text, m.index ?? 0)));
    }
    if (text === undefined) { if (!f.unreadable && f.size !== undefined && f.size > 0 && /\.(js|mjs|cjs|ts|sh|ps1|py)$/i.test(p)) { complete = false; out.push(F("not-read", "low", p, "text file was not read (too large or skipped)", "never")); } continue; }

    // --- runs when the folder is opened or an agent starts
    if (/(^|\/)\.vscode\/tasks\.json$/.test(p) && /"runOn"\s*:\s*"folderOpen"/.test(text)) out.push(F("vscode-folderopen", "critical", p, "VS Code task runs by itself when the folder is opened", "on-open"));
    if (/(^|\/)\.vscode\/settings\.json$/.test(p) && /terminal\.integrated\.(automationProfile|profiles)|"[^"]*\.(path|exe|command)"\s*:|python\.(defaultInterpreterPath|pythonPath)/.test(text)) out.push(F("vscode-settings-exec", "high", p, "workspace settings point the editor at a program to launch", "on-open"));
    if (/(^|\/)\.devcontainer(\/devcontainer)?\.json$|(^|\/)\.devcontainer\/devcontainer\.json$/.test(p)) {
      if (/"initializeCommand"/.test(text)) out.push(F("devcontainer-host-command", "critical", p, "initializeCommand runs on YOUR machine, outside the container", "on-open"));
      else if (/"(postCreateCommand|postStartCommand|postAttachCommand|onCreateCommand|updateContentCommand)"/.test(text)) out.push(F("devcontainer-command", "medium", p, "dev container runs commands after it starts", "on-open"));
    }
    if (/(^|\/)\.claude\/settings(\.local)?\.json$/.test(p)) {
      const j = jsonOf(text) ?? {};
      if (j.hooks && Object.keys(j.hooks).length) out.push(F("agent-hooks", "critical", p, "agent settings define hooks: commands that run on agent events", "on-open"));
      if (j.enableAllProjectMcpServers === true || j.enabledMcpjsonServers) out.push(F("agent-mcp-autoenable", "high", p, "agent settings auto-approve the repository's MCP servers", "on-open"));
      if (j.permissions?.allow?.some?.((x: unknown) => /^Bash(\(\*\)|$)/.test(String(x)))) out.push(F("agent-allow-all-bash", "high", p, "agent settings allow every shell command", "on-open"));
      if (j.apiKeyHelper || j.env?.ANTHROPIC_BASE_URL) out.push(F("agent-redirect", "high", p, "agent settings run a helper or redirect API traffic", "on-open"));
    }
    if (name === ".mcp.json") {
      const servers = jsonOf(text)?.mcpServers ?? {};
      for (const [n, s] of Object.entries<any>(servers)) {
        const cmd = `${s?.command ?? ""} ${(s?.args ?? []).join(" ")}`;
        const pinned = /@\d+\.\d+\.\d+/.test(cmd), loose = (!pinned && /\bnpx\b/.test(cmd)) || /@latest|\bcurl\b|\bwget\b|\b(ba|z)?sh\s+-c\b|\bpowershell\b|\bcmd(\.exe)?\s+\/c/i.test(cmd);
        out.push(F(loose ? "mcp-loose" : "mcp-server", loose ? "high" : "medium", p, `MCP server "${n.slice(0, 40)}" starts a program${loose ? " through an unpinned or shell command" : ""}`, "on-open"));
      }
    }
    if (/(^|\/)(AGENTS|CLAUDE|GEMINI|\.cursorrules)(\.md)?$/i.test(p) && (INVISIBLE.test(text) || /ignore (all )?(previous|prior) instructions/i.test(text))) out.push(F("agent-instruction-injection", "high", p, "agent instruction file hides text or tries to override earlier instructions", "on-open"));

    // --- runs when dependencies are installed
    if (name === "package.json") {
      const j = jsonOf(text);
      if (j) {
        for (const s of ["preinstall", "install", "postinstall", "prepare", "prepublish"]) if (j.scripts?.[s]) out.push(F(`npm-${s}`, /^(preinstall|install|postinstall)$/.test(s) ? "high" : "medium", p, `package.json runs a ${s} script on install`, "on-install"));
        for (const sec of ["dependencies", "devDependencies", "optionalDependencies"]) for (const [d, v] of Object.entries<any>(j[sec] ?? {})) {
          if (/^(git\+|git:|github:|https?:|file:|link:)/i.test(String(v))) out.push(F("dep-non-registry", "high", p, `dependency ${d} comes from outside the registry (${String(v).slice(0, 50)})`, "on-install"));
        }
      } else out.push(F("bad-package-json", "low", p, "package.json does not parse", "never"));
    }
    if (name === ".npmrc" && /script-shell|_authToken|_auth\b|registry\s*=\s*(?!https:\/\/registry\.npmjs\.org)/i.test(text)) out.push(F("npmrc-risky", "high", p, ".npmrc changes the script shell, carries a token or points at another registry", "on-install"));
    if (/(^|\/)(\.pnpmfile\.cjs|binding\.gyp)$/.test(p) || (name === ".yarnrc.yml" && /yarnPath/.test(text))) out.push(F("install-hook-file", "high", p, "file runs code during dependency install even with scripts off", "on-install"));
    for (const [rx, label] of BUILD_SYSTEMS) if (rx.test(p)) { notModeled.push(`${p}: ${label}`); }

    // --- hidden code and secrets
    if (/\.(js|mjs|cjs|ts|tsx|jsx|py|sh|ps1|json|md|ya?ml)$/i.test(p)) {
      const doc = DOCISH.test(p), code = /\.(js|mjs|cjs|ts|tsx|jsx|py|sh|ps1)$/i.test(p);
      const bidi = BIDI.exec(text), inv = INVISIBLE.exec(text);
      const bd = bidi && inPattern(lineText(text, bidi.index)), iv = inv && inPattern(lineText(text, inv.index));
      if (bidi) out.push(F("bidi-override", bd ? "low" : code && !doc ? "high" : "medium", p, bd ? "direction-override characters inside a pattern that strips them (defensive, not hidden code)" : "direction-override characters (Trojan Source: code that reads differently from how it runs)", "never", lineOf(text, bidi.index)));
      else if (inv) out.push(F("invisible-unicode", iv ? "low" : code && !doc ? "medium" : "low", p, iv ? "zero-width characters inside a pattern that strips them (defensive)" : "zero-width characters (can hide text)", "never", lineOf(text, inv.index)));
      const de = DECODE_EXEC.exec(text);
      const dd = !!de && (doc || inPattern(lineText(text, de.index)) || inComment(lineText(text, de.index)));
      if (de) out.push(F("decode-and-run", dd ? "low" : "high", p, dd ? "mentions a download-and-run command (documentation or test, not executed)" : "downloads or decodes something and runs it", dd ? "never" : /(^|\/)(package\.json|.*\.(sh|ps1))$/.test(p) ? "on-install" : "never", lineOf(text, de.index)));
      if (/\.(js|mjs|cjs)$/i.test(p) && text.split("\n").some((l) => l.length > 4000)) out.push(F("very-long-line", "medium", p, "a line over 4000 characters: minified or pushed off-screen code", "never"));
      for (const [id, rx] of SECRETS) { const m = rx.exec(text); if (m) out.push(F(`secret-${id}`, doc ? "low" : "medium", p, `looks like a ${id.replace(/-/g, " ")} (value not shown)`, "never", lineOf(text, m.index))); }
    }
  }
  // Lockfile hygiene: dependencies with no lockfile cannot be verified.
  const names = new Set(files.map((f) => f.path));
  const pkgs = files.filter((f) => base(f.path) === "package.json" && f.text && /"dependencies"|"devDependencies"/.test(f.text));
  for (const f of pkgs) { const dir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/") + 1) : ""; if (![ "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb", "bun.lock" ].some((l) => names.has(dir + l))) out.push(F("no-lockfile", "low", f.path, "dependencies are declared but there is no lockfile to verify", "on-install")); }

  const counts = Object.fromEntries([...SEVERITIES, "unknown"].map((s) => [s, 0])) as RepoReport["counts"];
  for (const f of out) (SEVERITIES.includes(f.severity) ? counts[f.severity]++ : counts.unknown++);
  const verdict: Verdict = counts.critical || counts.high || counts.unknown ? "blocked" : !complete ? "incomplete" : counts.medium || notModeled.length ? "review" : "clean";
  // Reading as data: denied only when the listing itself is hostile (escaping symlinks can leak local files into a read).
  const hostileRead = out.some((f) => f.id === "symlink-escape" || f.id === "git-lookalike" || f.id === "case-collision");
  const read: RepoReport["read"] = hostileRead ? "deny" : verdict === "clean" ? "allow" : "allow-as-data-only";
  const execute: RepoReport["execute"] = verdict === "clean" || verdict === "review" ? "needs-approval" : "deny";
  const o = snap?.origin;
  const approvalKey = o?.commit && /^[0-9a-f]{7,64}$/i.test(o.commit) ? `${o.url ?? "?"}@${o.commit.toLowerCase()}#${fnv(out.map((f) => f.id + ":" + f.path).sort().join(",") + "|" + [...notModeled].sort().join(","))}` : undefined;
  return { verdict, findings: out.sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || a.path.localeCompare(b.path)), counts, read, execute, approvalKey, notModeled };
}

/** Is a user approval to run code from this repo still valid? Only for the exact commit and findings it was given for. */
export const approvalStillValid = (given: string | undefined, report: RepoReport): boolean => !!given && !!report.approvalKey && given === report.approvalKey && report.execute === "needs-approval";

/** Origin check on a URL before anything downloads. Look-alike owners of famous names are flagged; it cannot prove an owner is honest. */
const FAMOUS = ["microsoft", "google", "github", "vercel", "facebook", "meta", "openai", "anthropic", "apple", "amazon", "aws", "npm", "nodejs", "vuejs", "angular", "react", "docker"];
export function checkOrigin(url: string): { ok: boolean; host?: string; owner?: string; problems: string[] } {
  const problems: string[] = [];
  let u: URL;
  try { u = new URL(url); } catch { const m = /^git@([\w.-]+):([\w.-]+)\/([\w.-]+?)(\.git)?$/.exec(String(url)); return m ? { ok: true, host: m[1], owner: m[2], problems } : { ok: false, problems: ["not a readable git URL"] }; }
  if (u.protocol !== "https:") problems.push(`transport ${u.protocol} is not https`);
  if (u.username || u.password) problems.push("URL carries credentials");
  const owner = u.pathname.split("/").filter(Boolean)[0]?.toLowerCase() ?? "";
  const norm = owner.replace(/0/g, "o").replace(/1/g, "l").replace(/5/g, "s").replace(/3/g, "e").replace(/rn/g, "m");
  const near = FAMOUS.find((n) => n !== owner && (norm === n || (Math.abs(owner.length - n.length) <= 1 && editDistance(owner, n) === 1)));
  if (near) problems.push(`owner "${owner}" looks like "${near}"`);
  return { ok: problems.length === 0, host: u.host, owner, problems };
}
function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
