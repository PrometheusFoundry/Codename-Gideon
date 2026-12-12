import { execSync } from "node:child_process";

// Lists a folder the user typed in.
export function listFolder(dir) {
  return execSync("ls -la " + dir, { encoding: "utf8" });
}
