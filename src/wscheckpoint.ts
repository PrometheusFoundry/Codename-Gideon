// Workspace checkpoints on hidden git refs (T3 Code plan, unit T2). Pure: the caller passes a git runner; no imports, erasable TS only.
// Not the task-resume checkpoint in checkpoint.ts. This one snapshots the files of a floor (git worktree).
// A snapshot is a commit built from a temporary index, so the user's branch, index and reflog get nothing. Refs live under refs/gideon/checkpoints/.
// Groundwork: nothing calls this yet. The caller logs the returned `event` in the run log (T1) and decides who may approve a restore.
// Rules: ignored paths and .gea/ are never captured; a repo over the size cap fails loudly, never a partial snapshot; restore refuses a dirty floor and refuses to run twice at once.
export type Git = (args: string[], env?: Record<string, string>) => Promise<string>;
export type Kind = "baseline" | "execution" | "verification" | "approved";
export const KINDS: Kind[] = ["baseline", "execution", "verification", "approved"];
export const REF_ROOT = "refs/gideon/checkpoints";
export const MAX_FILES = 20000;
export interface Checkpoint { ref: string; task: string; n: number; kind: Kind; commit: string; tree: string }
export interface Logged { type: "checkpoint.captured" | "checkpoint.restored"; payload: Record<string, string | number> }

const SAFE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const busy = new Set<string>();
const isKind = (k: unknown): k is Kind => typeof k === "string" && (KINDS as string[]).includes(k);

/** Tree hash of everything in the floor that git would track, built in a throwaway index. */
async function snapshotTree(git: Git, tmpIndex: string, maxFiles: number): Promise<string> {
  const env = { GIT_INDEX_FILE: tmpIndex };
  await git(["add", "-A", "--", ".", ":(exclude).gea"], env);
  const n = (await git(["ls-files", "-z"], env)).split("\0").filter(Boolean).length;
  if (n > maxFiles) throw new Error(`checkpoint refused: ${n} files is over the cap of ${maxFiles}`);
  return (await git(["write-tree"], env)).trim();
}

export async function capture(git: Git, o: { task: string; kind: Kind; tmpIndex: string; maxFiles?: number }): Promise<{ checkpoint: Checkpoint; event: Logged }> {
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

export async function list(git: Git, task: string): Promise<Checkpoint[]> {
  if (!SAFE.test(task)) return [];
  const out = await git(["for-each-ref", "--format=%(refname) %(objectname) %(tree)", `${REF_ROOT}/${task}/`]);
  const rows: Checkpoint[] = [];
  for (const line of out.split("\n")) {
    const [ref, commit, tree] = line.trim().split(" ");
    const m = ref?.match(/\/(\d{4})-([a-z]+)$/);
    if (m && isKind(m[2])) rows.push({ ref, task, n: Number(m[1]), kind: m[2], commit, tree });
  }
  return rows.sort((a, b) => a.n - b.n);
}

/** Files that differ between a checkpoint and the floor as it is now. */
export async function diff(git: Git, cp: Checkpoint, tmpIndex: string, maxFiles = MAX_FILES): Promise<string[]> {
  const now = await snapshotTree(git, tmpIndex, maxFiles);
  return (await git(["diff-tree", "-r", "--name-only", cp.tree, now])).split("\n").filter(Boolean);
}

/** Put the floor's files back to the checkpoint. HEAD and the branch do not move. Refuses a floor with uncaptured changes unless `approvedDirty` is true (the caller proves approval; this module cannot). */
export async function restore(git: Git, root: string, cp: Checkpoint, o: { tmpIndex: string; approvedDirty?: boolean; maxFiles?: number }): Promise<Logged> {
  if (busy.has(root)) throw new Error("restore refused: another restore is running on this floor");
  busy.add(root);
  try {
    const now = await snapshotTree(git, o.tmpIndex, o.maxFiles ?? MAX_FILES);
    // Dirty = changes that no checkpoint of this task holds yet. Restoring over saved work loses nothing.
    const latest = (await list(git, cp.task)).at(-1);
    if (now !== latest?.tree && !o.approvedDirty) {
      const changed = (await git(["diff-tree", "-r", "--name-only", latest?.tree ?? cp.tree, now])).split("\n").filter(Boolean).length;
      throw new Error(`restore refused: ${changed} file(s) changed since the last checkpoint; capture one or approve a restore over them first`);
    }
    await git(["read-tree", "--reset", "-u", cp.tree]);
    await git(["clean", "-fdq", "-e", ".gea"]);
    await git(["reset", "-q", "--mixed", "HEAD"]).catch(() => {});
    const after = await snapshotTree(git, o.tmpIndex, o.maxFiles ?? MAX_FILES);
    if (after !== cp.tree) throw new Error("restore failed: the floor does not match the checkpoint after restoring");
    return { type: "checkpoint.restored", payload: { task: cp.task, n: cp.n, kind: cp.kind, ref: cp.ref, tree: cp.tree } };
  } finally { busy.delete(root); }
}
