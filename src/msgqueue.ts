// Message queue for a mission (T3 Code plan, phase 02). Pure: no imports, erasable TS only.
// When GIDEON cannot take a message right now (still starting, or finishing a turn), the text waits here instead of being lost. The user can list, edit, move and remove waiting messages.
// The queue never sends anything: the mission drains it one message at a time, only when GIDEON can take it. A message leaves the queue only by being taken out for delivery, edited away to nothing, or removed by the user.
export interface Queued { id: string; text: string; at: number; fromUser: boolean }
export const MAX_QUEUE = 20;
export const MAX_TEXT = 20000;

export interface Queue {
  list(): Queued[];
  /** Adds at the end. Empty text, a full queue or an identical message already waiting are refused with a reason. */
  add(text: string, fromUser: boolean, at: number, id: string): { ok: true; item: Queued } | { ok: false; reason: string };
  /** Replaces the text of a waiting message. Empty text is refused (use remove). */
  edit(id: string, text: string): boolean;
  remove(id: string): boolean;
  /** Moves a waiting message by `delta` places (negative is earlier). Stays inside the queue. */
  move(id: string, delta: number): boolean;
  /** Takes the first message out for delivery. Nothing else changes. */
  take(): Queued | undefined;
  /** Puts a taken message back at the front, for a delivery that did not happen. */
  putBack(item: Queued): void;
  clear(): number;
}

export function createQueue(): Queue {
  let items: Queued[] = [];
  const idx = (id: string) => items.findIndex((i) => i.id === id);
  return {
    list: () => items.map((i) => ({ ...i })),
    add(text, fromUser, at, id) {
      const t = text.trim();
      if (!t) return { ok: false, reason: "there is no text to queue" };
      if (t.length > MAX_TEXT) return { ok: false, reason: `the message is over ${MAX_TEXT} characters` };
      if (items.length >= MAX_QUEUE) return { ok: false, reason: `${MAX_QUEUE} messages are already waiting` };
      if (items.some((i) => i.text === t)) return { ok: false, reason: "the same message is already waiting" };
      const item = { id, text: t, at, fromUser };
      items.push(item);
      return { ok: true, item: { ...item } };
    },
    edit(id, text) {
      const t = text.trim(), i = idx(id);
      if (i < 0 || !t || t.length > MAX_TEXT) return false;
      items[i] = { ...items[i], text: t };
      return true;
    },
    remove(id) { const i = idx(id); if (i < 0) return false; items.splice(i, 1); return true; },
    move(id, delta) {
      const i = idx(id);
      if (i < 0) return false;
      const j = Math.max(0, Math.min(items.length - 1, i + Math.trunc(delta)));
      if (j === i) return false;
      const [it] = items.splice(i, 1);
      items.splice(j, 0, it);
      return true;
    },
    take() { return items.shift(); },
    putBack(item) { if (idx(item.id) < 0) items.unshift(item); },
    clear() { const n = items.length; items = []; return n; },
  };
}
