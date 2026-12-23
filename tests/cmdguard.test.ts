// Tests for the warn-only Bash command text check. Run: node --test --experimental-strip-types tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCommand } from "../src/cmdguard.ts";

const rules = (c: unknown, roots?: string[]) => checkCommand(c, roots).map((f) => f.rule);
const clean = ["git status", "echo x >> .paddock/patterns.md", "git stash list", "git stash show -p", "git restore --staged x", "rm file.txt", "rm -rf node_modules", "git push origin branch",
  "echo hi > out.txt", "git add src/a.ts", "git checkout main", "git checkout -b feat", "git clean -n", "git reset --soft HEAD~1", "echo 'a > b'", "ls | grep x", "mv a.txt b.txt", "rm -rf ./build && git status",
  "find . -name '*.log' -delete", "find ~ -name x -print", "chmod -R u+w ./dist", "shred -u ./tmp.bin", "dd if=a of=./b.img"];
for (const c of clean) test(`clean: ${c}`, () => assert.deepEqual(rules(c), []));

const hits: [string, string][] = [
  ["git checkout -- src/a.ts", "shared-tree-git"], ["git checkout .", "shared-tree-git"], ["git restore src/a.ts", "shared-tree-git"], ["git restore --staged --worktree x", "shared-tree-git"],
  ["git stash", "shared-tree-git"], ["git stash pop", "shared-tree-git"], ["git clean -fd", "shared-tree-git"], ["git reset --hard HEAD", "shared-tree-git"],
  ["git add -A", "shared-tree-git"], ["git add --all", "shared-tree-git"], ["git add .", "shared-tree-git"], ["git -C repo add .", "shared-tree-git"],
  ["git push --force", "force-push"], ["git push -f origin x", "force-push"], ["git push --force-with-lease", "force-push"], ["git push origin +main", "force-push"],
  ["rm -rf /", "recursive-delete"], ["rm -rf ~", "recursive-delete"], ["rm -fr $HOME", "recursive-delete"], ["rm -r *", "recursive-delete"], ["rm --recursive ~/.claude/x", "recursive-delete"],
  ["rm -rf '/home/u/Obsidian Vault/notes'", "recursive-delete"], ["rm -R ~/.paddock", "recursive-delete"],
  ["rd /s /q C:\\", "recursive-delete"], ["rmdir /s %USERPROFILE%", "recursive-delete"], ["del /s %APPDATA%\\com.paddock.app\\x", "recursive-delete"],
  ["Remove-Item -Recurse -Force C:\\Users\\a\\AppData\\Roaming\\com.paddock.app", "recursive-delete"],
  ["echo x > ~/.paddock/log", "protected-write"], ["mv a.md \"Obsidian Vault/a.md\"", "protected-write"],
  ["Move-Item a.md %APPDATA%\\com.paddock.app\\a.md", "protected-write"], ["truncate -s 0 ~/.claude/settings.json", "protected-write"], ["Clear-Content C:\\Users\\m\\.paddock\\f.txt", "protected-write"],
  ["echo x 1>'/tmp/Obsidian Vault/a'", "protected-write"],
  ["shred -u ~/.claude/settings.json", "destructive-verb"], ["find ~ -name '*.tmp' -delete", "destructive-verb"], ["find ~/.paddock -exec rm {} \\;", "destructive-verb"],
  ["chmod -R 000 ~", "destructive-verb"], ["dd if=/dev/zero of=/dev/sda", "destructive-verb"], ["dd if=x of=~/.paddock/a", "destructive-verb"], ["sudo shred /", "destructive-verb"],
];
for (const [c, r] of hits) test(`flags ${r}: ${c}`, () => assert.ok(rules(c).includes(r), `${c} -> ${rules(c)}`));

test("chained commands are each checked", () => {
  assert.deepEqual(rules("git status && git push -f; echo ok | git stash\ngit add ."), ["force-push", "shared-tree-git", "shared-tree-git"]);
});
test("extra protected roots", () => {
  assert.deepEqual(rules("rm -rf data/secret", ["data/secret"]), ["recursive-delete"]);
  assert.deepEqual(rules("rm -rf data/secret"), []);
});
test("findings carry a detail", () => assert.ok(checkCommand("git push -f")[0].detail.length > 0));
test("non-string input returns []", () => { for (const v of [undefined, null, 5, {}, ["git push -f"]]) assert.deepEqual(checkCommand(v), []); });
test("never throws on odd text", () => { assert.deepEqual(checkCommand("'unterminated \"x"), []); assert.deepEqual(checkCommand("", [null as unknown as string]), []); });
