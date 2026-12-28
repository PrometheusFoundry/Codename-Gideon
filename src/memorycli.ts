// `gideon memory ...` runs in Rust (gideon-core, `memory` command in src-tauri/src/memory_cmd.rs). The help text stays here because main.ts prints it synchronously;
// the types describe the call shapes src/memoryio.ts and src/memoryadmin.ts send.

export interface MemoryCaller { vault: string; project: string /* "" = no project open: only global memory */; by: string; session?: string; model?: string }

export const MEMORY_HELP = `Durable memory (Obsidian vault, Gideon/Memory). Facts and lessons only: task progress goes in the task note.
  memory propose --type fact|decision|lesson|pattern|preference|instruction --subject <key> [--kind test|code|doc|web|agent] [--ref <evidence>] [--global] [--confidence high|medium|low] [--task ID] [--from YYYY-MM-DD] [--to YYYY-MM-DD] <claim...>
  memory correct <id> --kind test|code|doc --ref <evidence> <claim>   a corrected claim for that memory (stronger evidence replaces it, otherwise the user chooses)
  memory search <words>          the memories most relevant to these words, ranked, as GIDEON receives them with a task
  memory get <subject|id>        the current memory for a subject (or one note by id), with its status and sources
  memory list [--all]            this project's and global memories (default: hides superseded and retracted)
  memory conflicts               memories waiting for the user to choose between two claims
  memory compact                 this project's and global live memory as one compact YAML document (read it before a large task)
--kind user is the user's own word and cannot be claimed by an agent; --global memories stay "proposed" until the user approves them.
Evidence: --kind test with --ref "<command> <result>" or --kind code with --ref path:line makes a memory verified; without evidence it is inferred.
Preferences and instructions stay "proposed" until the user approves them. Never put secrets in a claim or ref.
Write claims in Simplified Technical English (ASD-STE100): one fact per sentence, active voice, 25 words or fewer per sentence, no semicolons, copy names, paths and ids exactly.`;

export type UserAction = "approve" | "retract" | "keep" | "keep-both" | "undo";
