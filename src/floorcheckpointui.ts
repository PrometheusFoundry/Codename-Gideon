// The app's floor checkpoint call: floorcheckpoint.ts (tested, pure) with the real Tauri invoke and the run-log appender.
import { invoke } from "@tauri-apps/api/core";
import { floorCheckpoint as run, type Invoke } from "./floorcheckpoint";
import { appendRun } from "./runlogio";
import type { Kind } from "./wscheckpoint";

export const floorCheckpoint = (repo: string, root: string, name: string, kind: Kind) => run(invoke as unknown as Invoke, appendRun, repo, root, name, kind);
