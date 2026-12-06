// Shared by the parity generators: write a fixture and refuse lone surrogates (Rust strings cannot hold them).
import { mkdirSync, writeFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function writeFixture(rel: string, data: unknown) {
  const url = new URL(`../fixtures/parity/${rel}`, import.meta.url);
  const text = JSON.stringify(data, null, 1) + "\n";
  if (!text.isWellFormed()) throw new Error(`${rel}: output holds a lone surrogate`);
  mkdirSync(fileURLToPath(new URL(".", url)), { recursive: true });
  writeFileSync(url, text);
  return statSync(url).size;
}
export const wellFormed = <T>(x: T): T => { if (!JSON.stringify(x ?? null).isWellFormed()) throw new Error("lone surrogate in " + JSON.stringify(x).slice(0, 80)); return x; };
