// Workspace checkpoints on hidden git refs (T3 Code plan, unit T2). Pure: the caller passes a git runner; no imports, erasable TS only.
// Not the task-resume checkpoint in checkpoint.ts. This one snapshots the files of a floor (git worktree).
// A snapshot is a commit built from a temporary index, so the user's branch, index and reflog get nothing. Refs live under refs/gideon/checkpoints/.
// Called through floorcheckpoint.ts and floorcheckpointui.ts (main.ts floor actions). The caller logs the returned `event` in the run log (T1) and decides who may approve a restore.
// Rules: ignored paths and .gea/ are never captured, but a file HEAD tracks always is; a repo over the size cap fails loudly, never a partial snapshot;
// capture, diff and restore on one floor run one at a time; restore refuses staged changes and uncaptured changes unless the caller says they are approved,
// and it saves uncaptured work as a "pre-restore" checkpoint first.
/** Runs `git <args>` in the floor. `env` is merged over the caller's own environment (PATH, HOME stay). A runner that ignores `env` would run on the real index: do not pass one. */
export type Git = (args: string[], env?: Record<string, string>) => Promise<string>;
export type Kind = "baseline" | "execution" | "verification" | "approved" | "pre-restore";
export const KINDS: Kind[] = ["baseline", "execution", "verification", "approved", "pre-restore"];
export const REF_ROOT = "refs/gideon/checkpoints";
export const MAX_FILES = 20000;
export interface Checkpoint { ref: string; task: string; n: number; kind: Kind; commit: string; tree: string }
export interface Logged { type: "checkpoint.captured" | "checkpoint.restored"; payload: Record<string, string | number> }

// No "..", no trailing "." or ".lock" (git refuses them), no Windows device names.
const SAFE = /^(?!.*\.\.)(?!.*\.$)(?!.*\.lock$)(?!(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$))[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/i;
const busy = new Set<string>();
const isKind = (k: unknown): k is Kind => typeof k === "string" && (KINDS as string[]).includes(k);

async function exclusive<T>(root: string, what: string, fn: () => Promise<T>): Promise<T> {
  if (busy.has(root)) throw new Error(`${what} refused: another checkpoint operation is running on this floor`);
  busy.add(root);
  try { return await fn(); } finally { busy.delete(root); }
}

/** Tree hash of everything in the floor that git tracks or would track, built in a throwaway index seeded from HEAD. */
async function snapshotTree(git: Git, tmpIndex: string, maxFiles: number): Promise<string> {
  const env = { GIT_INDEX_FILE: tmpIndex };
  if ((await git(["rev-parse", "-q", "--verify", "HEAD"]).catch(() => "")).trim()) await git(["read-tree", "HEAD"], env);
  else await git(["read-tree", "--empty"], env);
  await git(["add", "-A", "--", ".", ":(exclude).gea"], env);
  const n = (await git(["ls-files", "-z"], env)).split("\0").filter(Boolean).length;
  if (n > maxFiles) throw new Error(`checkpoint refused: ${n} files is over the cap of ${maxFiles}`);
  return (await git(["write-tree"], env)).trim();
}

async function captureNow(git: Git, o: { task: string; kind: Kind; tmpIndex: string; maxFiles?: number }): Promise<{ checkpoint: Checkpoint; event: Logged }> {
  if (!SAFE.test(o.task)) throw new Error("checkpoint refused: unsafe task id");
  if (!isKind(o.kind)) throw new Error("checkpoint refused: unknown kind");
  const tree = await snapshotTree(git, o.tmpIndex, o.maxFiles ?? MAX_FILES);
  const head = (await git(["rev-parse", "-q", "--verify", "HEAD"]).catch(() => "")).trim();
  const n = (await list(git, o.task)).reduce((m, c) => Math.max(m, c.n), 0) + 1;
  const msg = `gideon checkpoint ${o.task} ${n} ${o.kind}`;
  const commit = (await git(["-c", "user.name=Gideon", "-c", "user.email=gideon@localhost", "commit-tree", tree, ...(head ? ["-p", head] : []), "-m", msg])).trim();
  const ref = `${REF_ROOT}/${o.task}/${String(n).padStart(4, "0")}-${o.kind}`;
  await git(["update-ref", ref, commit, ""]);
  const checkpoint = { ref, task: o.task, n, kind: o.kind, commit, tree };
  return { checkpoint, event: { type: "checkpoint.captured", payload: { task: o.task, n, kind: o.kind, ref, tree } } };
}

export const capture = (git: Git, o: { root: string; task: string; kind: Kind; tmpIndex: string; maxFiles?: number }) =>
  exclusive(o.root, "checkpoint", () => captureNow(git, o));

export async function list(git: Git, task: string): Promise<Checkpoint[]> {
  if (!SAFE.test(task)) return [];
  const out = await git(["for-each-ref", "--format=%(refname) %(objectname) %(tree)", `${REF_ROOT}/${task}/`]);
  const rows: Checkpoint[] = [];
  for (const line of out.split("\n")) {
    const [ref, commit, tree] = line.trim().split(" ");
    const m = ref?.match(/\/(\d{4})-([a-z-]+)$/);
    if (m && isKind(m[2])) rows.push({ ref, task, n: Number(m[1]), kind: m[2], commit, tree });
  }
  return rows.sort((a, b) => a.n - b.n);
}

/** Files that differ between a checkpoint and the floor as it is now. */
export const diff = (git: Git, root: string, cp: Checkpoint, tmpIndex: string, maxFiles = MAX_FILES) =>
  exclusive(root, "diff", async () => {
    const now = await snapshotTree(git, tmpIndex, maxFiles);
    return (await git(["diff-tree", "-r", "--name-only", cp.tree, now])).split("\n").filter(Boolean);
  });

/** Put the floor's files back to the checkpoint. HEAD and the branch do not move.
 *  Refuses staged changes and changes that no checkpoint of the task holds, unless `approved` is true (the caller proves approval; this module cannot).
 *  Work that no checkpoint holds is saved as a "pre-restore" checkpoint first, and a failed restore puts it back. */
export const restore = (git: Git, root: string, cp: Checkpoint, o: { tmpIndex: string; approved?: boolean; maxFiles?: number }): Promise<Logged> =>
  exclusive(root, "restore", async () => {
    const max = o.maxFiles ?? MAX_FILES;
    const now = await snapshotTree(git, o.tmpIndex, max);
    const saved = new Set((await list(git, cp.task)).map((c) => c.tree));
    if (!o.approved) {
      if ((await git(["diff", "--cached", "--name-only"])).trim()) throw new Error("restore refused: staged changes would be lost; unstage them or approve the restore");
      if (!saved.has(now)) throw new Error("restore refused: changes that no checkpoint holds would be lost; capture one or approve the restore");
    }
    if (!saved.has(now)) await captureNow(git, { task: cp.task, kind: "pre-restore", tmpIndex: o.tmpIndex, maxFiles: max });
    try {
      await git(["read-tree", "--reset", "-u", cp.tree]);
      await git(["clean", "-fdq", "-e", ".gea"]);
      await git(["reset", "-q", "--mixed", "HEAD"]).catch(() => {});
      if ((await snapshotTree(git, o.tmpIndex, max)) !== cp.tree) throw new Error("the floor does not match the checkpoint after restoring");
    } catch (e) {
      // Put the floor back as it was a moment ago (the tree `now` is in the object store).
      await git(["read-tree", "--reset", "-u", now]).then(() => git(["clean", "-fdq", "-e", ".gea"])).then(() => git(["reset", "-q", "--mixed", "HEAD"]).catch(() => ""))
        .catch(() => { throw new Error(`restore failed and the rollback failed too; the work is in ${now}: ${e instanceof Error ? e.message : String(e)}`); });
      throw new Error(`restore failed and was rolled back: ${e instanceof Error ? e.message : String(e)}`);
    }
    return { type: "checkpoint.restored", payload: { task: cp.task, n: cp.n, kind: cp.kind, ref: cp.ref, tree: cp.tree } };
  });
