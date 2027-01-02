import test from "node:test";
import assert from "node:assert/strict";
import { createQueue, MAX_QUEUE } from "../src/msgqueue.ts";

const fill = (q: ReturnType<typeof createQueue>, ...t: string[]) => t.forEach((x, i) => q.add(x, true, i, `m${i}`));

test("queue: messages leave in the order they arrived", () => {
  const q = createQueue(); fill(q, "a", "b", "c");
  assert.deepEqual([q.take()?.text, q.take()?.text, q.take()?.text, q.take()], ["a", "b", "c", undefined]);
});

test("queue: empty, duplicate and over-full adds are refused with a reason", () => {
  const q = createQueue();
  assert.equal(q.add("  ", true, 0, "x").ok, false);
  assert.equal(q.add("go", true, 0, "a").ok, true);
  const dup = q.add(" go ", true, 1, "b");
  assert.equal(dup.ok, false);
  for (let i = 0; i < MAX_QUEUE; i++) q.add(`n${i}`, true, i, `i${i}`);
  const full = q.add("one more", true, 9, "z");
  assert.ok(!full.ok && /already waiting/.test(full.reason));
  assert.equal(q.list().length, MAX_QUEUE);
});

test("queue: edit, remove and move change only what they name", () => {
  const q = createQueue(); fill(q, "a", "b", "c");
  assert.equal(q.edit("m1", "B2"), true);
  assert.equal(q.edit("m1", "   "), false);
  assert.equal(q.edit("nope", "x"), false);
  assert.equal(q.move("m2", -5), true);
  assert.deepEqual(q.list().map((i) => i.text), ["c", "a", "B2"]);
  assert.equal(q.move("m2", -5), false); // already first
  assert.equal(q.remove("m0"), true);
  assert.equal(q.remove("m0"), false);
  assert.deepEqual(q.list().map((i) => i.text), ["c", "B2"]);
});

test("queue: a taken message can be put back at the front once, and list() hands out copies", () => {
  const q = createQueue(); fill(q, "a", "b");
  const a = q.take()!;
  q.putBack(a); q.putBack(a);
  assert.deepEqual(q.list().map((i) => i.text), ["a", "b"]);
  q.list()[0].text = "hacked";
  assert.equal(q.list()[0].text, "a");
  assert.equal(q.clear(), 2);
});
