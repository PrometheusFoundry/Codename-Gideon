// Types for handofflib.mjs, so src/handoffcheck.ts can import it.
export const STATUS_WORDS: string[];
export const FIELDS: string[];
export function parseHandoff(text: string): Record<string, string>;
export function checkHandoff(text: string): { ok: boolean; errors: string[]; fields: Record<string, string> };
