// Pure merge gate for the review pipeline. No imports, erasable TS only.
export interface MergeInput {
  /** Parsed approver JSON, or null when it could not be parsed. */
  approver: unknown;
  /** Verdicts of every review in the final round. */
  reviews: Record<string, string>;
  /** Builder/tester exit code if one was recorded; undefined means none recorded (not checked). */
  gateExit?: number | null;
  /** Files changed on the branch. Human-required paths force a person. undefined = caller did not check; null = the listing failed (goes to a person). */
  changedFiles?: string[] | null;
}

/** Paths that always need a person (matched lowercase, at any depth). */
const HUMAN_PATH_RES: RegExp[] = [
  /(^|\/)src-tauri\//, /(^|\/)\.claude\//, /(^|\/)\.github\//,
  /(^|\/)(claude|agents|review|security)\.md$/, /(^|\/)\.mcp\.json$/, /(^|\/)(package\.json|cargo\.toml)$/,
  /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb|cargo\.lock)$/,
  /(^|\/)\.env/, /(^|\/)scripts\/install/, /secret|credential/,
  /(^|\/)codeowners$/, /(^|\/)docs\/invariants\.md$/, /(^|\/)src\/(approval|pipeline)\.ts$/, // the merge gate itself
];
const SENSITIVE_WORDS = new Set(["secret", "secrets", "credential", "credentials", "token", "tokens", "auth", "authn", "authz", "authentication", "authorization", "permission", "permissions", "key", "keys", "password", "passwords", "oauth", "apikey", "apikeys"]);

/** True when a path has a sensitive word: camelCase is split first (authToken.ts = auth token), then whole words are matched. */
function sensitiveWord(f: string): boolean {
  const spaced = f.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").toLowerCase();
  return spaced.split(/[^a-z0-9]+/).some((w) => SENSITIVE_WORDS.has(w));
}

/** Files from the list that touch a human-required path. Pure. */
export function humanPathHits(files: string[]): string[] {
  const hits: string[] = [];
  for (const raw of files) {
    const f = String(raw).trim().replace(/\\/g, "/").replace(/^\.\//, "");
    if (!f) continue;
    const low = f.toLowerCase();
    if (HUMAN_PATH_RES.some((re) => re.test(low)) || sensitiveWord(f)) hits.push(f);
  }
  return hits;
}

/** Absent or empty is fine; anything present that is not high, medium or a number >= 0.7 counts as low. */
export const isLowConfidence = (c: unknown) => {
  if (c === undefined || c === null || (typeof c === "string" && !c.trim())) return false;
  if (typeof c === "number") return !(c >= 0.7);
  if (typeof c !== "string") return true;
  const s = c.trim().toLowerCase();
  return !(s === "high" || s === "medium" || Number(s) >= 0.7);
};

export function mergeDecision(input: MergeInput): { action: "merge" | "human"; reasons: string[] } {
  const reasons: string[] = [];
  const a = input.approver && typeof input.approver === "object" && !Array.isArray(input.approver) ? input.approver as Record<string, unknown> : null;
  if (!a || typeof a.verdict !== "string") reasons.push("approver output unparseable");
  else if (a.verdict !== "approve") {
    reasons.push(a.verdict === "human" ? "approver unsure" : `approver verdict "${a.verdict.slice(0, 40)}" is not approve`);
    if (Array.isArray(a.issues)) reasons.push(...a.issues.map(String));
  } else if (isLowConfidence(a.confidence)) reasons.push("approver confidence low");
  const rv = Object.entries(input.reviews);
  if (!rv.length) reasons.push("no review verdicts recorded");
  for (const [k, v] of rv) if (v !== "pass") reasons.push(`review ${k} requested changes`);
  if (input.gateExit !== undefined && input.gateExit !== 0) reasons.push(`tests/gate failed (exit ${input.gateExit === null ? "unknown" : input.gateExit})`);
  if (input.changedFiles === null) reasons.push("could not list changed files");
  else if (input.changedFiles && !input.changedFiles.length) reasons.push("could not list changed files (empty diff)");
  else if (input.changedFiles) {
    const hits = humanPathHits(input.changedFiles);
    for (const h of hits.slice(0, 5)) reasons.push(`touches human-required path ${h}`);
    if (hits.length > 5) reasons.push(`touches human-required path +${hits.length - 5} more`);
  }
  return { action: reasons.length ? "human" : "merge", reasons };
}
