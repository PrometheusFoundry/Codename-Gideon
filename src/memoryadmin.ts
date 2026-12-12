// The user's own memory decisions (Memory tab). Import this only from command.ts: no agent-facing code may reach it (tests/memoryadmin.test.ts).
import { call } from "./memoryio";
import type { UserAction } from "./memorycli";

export const memoryUserAction = (vault: string, action: UserAction, id: string, by: string) => call<string>("userAction", { vault, action, id, by });
export const userApproveProposal = (vault: string, id: string, edited?: string) => call<string>("approveProposal", { vault, id, edited });
/** The command palette's "Migrate patterns": Patterns.md entries become pattern memories. Dry run unless `write`. */
export const migratePatterns = (vault: string, write: boolean) => call<string>("migrate", { vault, write });
export const userRejectProposal = (vault: string, id: string) => call<string>("rejectProposal", { vault, id });
