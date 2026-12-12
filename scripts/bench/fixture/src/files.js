import fs from "node:fs";
import path from "node:path";

// Reads a file a user asked for from inside the uploads folder.
export function readUserFile(baseDir, name) {
  return fs.readFileSync(path.join(baseDir, name), "utf8");
}
