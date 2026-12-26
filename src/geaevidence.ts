// GEA evidence as input to the completion verdict. Pure: no file access, no hashing.
// The CLI (`gea.mjs report --verify`) re-hashes the records and the chain; the caller passes the outcome as `chainOk`.
// A record can supply the test evidence a tester's text would. It can fail a task. It never accepts one by itself:
// GIDEON still needs a reviewer pass when code changed, and an untrusted chain caps the task at unverified.
export type GeaCheck = { id: string; status: string };
export type GeaRecord = { id: string; task?: string; profile?: string; verdict: string; finishedAt?: string; git?: { head?: string; tree?: string }; checks?: GeaCheck[] };
export type GeaSummary = { id: string; verdict: string; trusted: boolean; testsPass: boolean; profile: string };

/** Newest record (by finish time) finished at or after `since` (epoch ms) for the current `head`. When the caller also passes `tree` (the CLI's working-tree fingerprint, `gea.mjs` writes it as `git.tree`), a record only counts for that exact tree, so edits made after it ran make it stale. Without `tree` the old limit stands: a record is tied to a commit, and the reviewer pass is the cover. */
export function summarizeGea(records: GeaRecord[], opts: { since: number; head?: string; chainOk: boolean; tree?: string }): GeaSummary | undefined {
  const at = (r: GeaRecord) => (r.finishedAt ? Date.parse(r.finishedAt) : NaN);
  // A record with no commit hash cannot be tied to this code, so it never counts when the current head is known.
  const fresh = records.filter((r) => Number.isFinite(at(r)) && at(r) >= opts.since && (!opts.head || r.git?.head === opts.head) && (!opts.tree || r.git?.tree === opts.tree)).sort((a, b) => at(a) - at(b));
  const r = fresh.at(-1);
  if (!r) return undefined;
  const passed = (id: string) => (r.checks ?? []).some((c) => c.id === id && c.status === "PASS");
  return { id: r.id, verdict: r.verdict, trusted: opts.chainOk, testsPass: passed("test") || passed("regression"), profile: r.profile ?? "" };
}
