// The app's floor checkpoint call: floorcheckpoint.ts (tested, pure) with the real Tauri invoke and the run-log appender.
// A snapshot of a big working tree can be slow, so the caller waits at most TIMEOUT_MS: after that the floor action goes on and a checkpoint.failed row says why.
import { invoke } from "@tauri-apps/api/core";
import { floorCheckpoint as run, type Invoke } from "./floorcheckpoint";
import { appendRun } from "./runlogio";
import type { Kind } from "./wscheckpoint";

export const TIMEOUT_MS = 30_000;

export const floorCheckpoint = async (repo: string, root: string, name: string, kind: Kind): Promise<void> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((r) => { timer = setTimeout(() => r("late"), TIMEOUT_MS); });
  const done = run(invoke as unknown as Invoke, appendRun, repo, root, name, kind).then(() => "done" as const);
  if ((await Promise.race([done, late])) === "late") await appendRun(repo, { kind: "event", task: `floor-${name}`, type: "checkpoint.failed", payload: { kind, error: `not finished after ${TIMEOUT_MS / 1000} s; the floor action went on` } });
  clearTimeout(timer);
};
