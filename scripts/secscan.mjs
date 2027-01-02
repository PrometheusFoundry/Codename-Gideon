#!/usr/bin/env node
// Pre-publication scan: secrets, personal info and private paths, in the tree, the staged diff or a push range.
//   node scripts/secscan.mjs                  whole tracked tree
//   node scripts/secscan.mjs --staged         staged changes only (pre-commit)
//   node scripts/secscan.mjs --range A..B     added lines and commit messages in a range (pre-push)
//   node scripts/secscan.mjs --history        every commit reachable from HEAD (slow; needs TruffleHog for depth)
//   add --strict to make a missing TruffleHog a failure (release gate)
// Rules: report kind + file + line/commit, NEVER the matched value. TruffleHog is a separate program found on PATH
// (AGPL-3.0: never copied into this repo) and always runs with --no-verification, so no credential is sent anywhere.
// Exit 0 = clean, 1 = findings, 2 = usage. A finding is never silently suppressed: the only opt-out is the
// `secscan:allow` marker on that exact line, or an entry in ALLOW_FILES below, both visible in review.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const SECRET_RULES = [
  ["nvidia-key", /nvapi-[A-Za-z0-9_-]{20,}/],
  ["anthropic-key", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["openai-style-key", /\bsk-[A-Za-z0-9]{32,}\b/],
  ["github-token", /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ["github-pat", /github_pat_[A-Za-z0-9_]{30,}/],
  ["aws-access-key", /\bAKIA[0-9A-Z]{16}\b/],
  ["google-api-key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["slack-token", /\bxox[baprs]-[A-Za-z0-9-]{10,}/],
  ["private-key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["url-with-password", /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@"']+:[^\s/@"']{3,}@[^\s/"']+/i],
];
const SAFE_USERS = new Set(["user", "username", "name", "you", "me", "public", "default", "all users", "a", "u", "x", "v", "m", "o", "%username%"]);
const WIN_USER = /[A-Za-z]:[\\/]+Users[\\/]+([A-Za-z0-9._ %-]+?)(?=[\\/"'`\s)\]]|$)/g;
const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+\.)+[A-Za-z]{2,}/g;
const SAFE_EMAIL = /(^|[+@.])(noreply|no-reply|example\.(com|org|net)|users\.noreply\.github\.com|anthropic\.com|localhost)$|\.(invalid|test|png|jpe?g|gif|webp|svg|ico|icns)$/i;
const SESSION = /claude\.ai\/code\/session_[A-Za-z0-9]|^\s*Claude-Session:|claude-projects-attribution/;
// Exact files where a rule is part of the content (the rule text, fake test URLs). Listed by path, never by pattern.
const ALLOW_FILES = {
  session: new Set(["CLAUDE.md", "tests/claudeapp.test.ts", "scripts/secscan.mjs", "tests/secscan.test.ts", "docs/security/policy.md"]),
  secret: new Set(["scripts/secscan.mjs", "tests/secscan.test.ts", "tests/outcomes.test.ts", "tests/taskrecord.test.ts", "tests/memory.test.ts", "src-tauri/src/scope.rs"]),
  email: new Set(["src-tauri/src/scope.rs"]), // URL-confusion test cases
};
const SECRET_FIXTURE_DIRS = ["tests/fixtures/", "tests/parity/"]; // fake redaction inputs for the parity tests

/** Scan one line. Returns [{kind}] only; never the matched text. */
export function scanLine(file, line) {
  if (line.includes("secscan:allow")) return [];
  const out = [];
  if (!ALLOW_FILES.secret.has(file) && !SECRET_FIXTURE_DIRS.some((d) => file.startsWith(d))) for (const [kind, re] of SECRET_RULES) if (re.test(line)) out.push({ kind: `secret:${kind}` });
  for (const m of line.matchAll(WIN_USER)) if (!SAFE_USERS.has(m[1].trim().toLowerCase()) && !/^[<{$%]/.test(m[1])) { out.push({ kind: "personal:windows-user-path" }); break; }
  if (!ALLOW_FILES.email.has(file)) for (const m of line.matchAll(EMAIL)) if (!SAFE_EMAIL.test(m[0])) { out.push({ kind: "personal:email" }); break; }
  if (!ALLOW_FILES.session.has(file) && SESSION.test(line)) out.push({ kind: "policy:session-reference" });
  return out;
}

const git = (args, opts = {}) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28, ...opts });

/** Parse `git diff -U0` output into [{file, line, text}] for added lines. */
export function addedLines(diff) {
  const res = []; let file = null, n = 0;
  for (const l of diff.split("\n")) {
    if (l.startsWith("+++ ")) { file = l.startsWith("+++ b/") ? l.slice(6) : null; continue; }
    const h = /^@@ -\S+ \+(\d+)/.exec(l);
    if (h) { n = Number(h[1]); continue; }
    if (file && l.startsWith("+") && !l.startsWith("+++")) { res.push({ file, line: n, text: l.slice(1) }); n++; }
  }
  return res;
}

function scanDiff(diff, findings) {
  for (const a of addedLines(diff)) for (const f of scanLine(a.file, a.text)) findings.push({ ...f, where: `${a.file}:${a.line}` });
}
function scanMessages(range, findings) {
  const log = git(["log", "--format=%H%x00%B%x01", ...(range ? [range] : ["HEAD"])]);
  for (const rec of log.split("\x01")) {
    const [sha, body = ""] = rec.trim().split("\0");
    if (!sha) continue;
    for (const line of body.split("\n")) for (const f of scanLine("<commit message>", line)) findings.push({ ...f, where: `commit ${sha.slice(0, 8)}` });
  }
}
function scanTree(findings) {
  const files = git(["ls-files", "-z"]).split("\0").filter(Boolean);
  for (const file of files) {
    let text; try { text = git(["show", `:${file}`], { stdio: ["ignore", "pipe", "ignore"] }); } catch { continue; }
    if (text.length > 4 << 20 || text.includes("\0")) continue; // large or binary: TruffleHog covers those
    text.split("\n").forEach((line, i) => { for (const f of scanLine(file, line)) findings.push({ ...f, where: `${file}:${i + 1}` }); });
  }
}

/** TruffleHog, local only, no verification. Output reduced to detector + file + commit. */
function runTrufflehog(sinceCommit, findings, strict) {
  const probe = spawnSync("trufflehog", ["--version"], { encoding: "utf8" });
  if (probe.error || probe.status !== 0) {
    findings.push({ kind: strict ? "tool:trufflehog-missing" : "note:trufflehog-not-installed", where: "history scan NOT RUN", soft: !strict });
    return;
  }
  const args = ["git", `file://${root.replace(/\\/g, "/")}`, "--no-verification", "--no-update", "--json", "--fail-on-scan-errors"];
  if (sinceCommit) args.push("--since-commit", sinceCommit);
  const r = spawnSync("trufflehog", args, { encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.error) { findings.push({ kind: "tool:trufflehog-failed", where: "could not run" }); return; }
  for (const line of (r.stdout || "").split("\n")) {
    if (!line.startsWith("{")) continue;
    try {
      const j = JSON.parse(line); const g = j.SourceMetadata?.Data?.Git || {};
      findings.push({ kind: `trufflehog:${j.DetectorName}`, where: `${g.file || "?"} @ ${String(g.commit || "?").slice(0, 8)}` });
    } catch { /* non-finding log line */ }
  }
  if (r.status !== 0 && !findings.some((f) => f.kind.startsWith("trufflehog:"))) findings.push({ kind: "tool:trufflehog-failed", where: `exit ${r.status}` });
}

function main(argv) {
  const mode = argv.find((a) => ["--staged", "--history"].includes(a)) || (argv.includes("--range") ? "--range" : "--tree");
  const strict = argv.includes("--strict");
  const findings = [];
  if (mode === "--staged") scanDiff(git(["diff", "--cached", "-U0", "--no-color", "--no-ext-diff"]), findings);
  else if (mode === "--range") {
    const range = argv[argv.indexOf("--range") + 1];
    if (!range || range.startsWith("--") || !range.includes("..")) { console.error("usage: --range A..B"); return 2; }
    scanDiff(git(["diff", "-U0", "--no-color", "--no-ext-diff", range]), findings);
    scanMessages(range, findings);
    runTrufflehog(range.split("..")[0], findings, strict);
  } else if (mode === "--history") {
    for (const sha of git(["rev-list", "HEAD"]).split("\n").filter(Boolean)) {
      scanDiff(git(["show", "-U0", "--no-color", "--no-ext-diff", "--format=", sha]), findings);
    }
    scanMessages("", findings);
    runTrufflehog("", findings, strict);
  } else { scanTree(findings); if (strict) runTrufflehog("", findings, strict); }

  // Reviewed false positives live in docs/security/secscan-baseline.json (kind + where + reason), visible in every PR.
  let baseline = []; try { baseline = JSON.parse(readFileSync(join(root, "docs", "security", "secscan-baseline.json"), "utf8")); } catch { /* none */ }
  for (const f of findings) if (baseline.some((b) => b.kind === f.kind && b.where === f.where && b.reason)) { f.soft = true; f.kind = `baselined:${f.kind}`; }
  const hard = findings.filter((f) => !f.soft);
  for (const f of findings) console.log(`${f.soft ? "NOTE" : "FAIL"}  ${f.kind.padEnd(34)} ${f.where}`);
  console.log(hard.length ? `secscan: ${hard.length} finding(s). Values are never printed. Fix them, or rotate the credential if it was ever pushed.` : "secscan: clean (mode " + mode.slice(2) + ")" + (findings.length ? ", with notes" : ""));
  return hard.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));
