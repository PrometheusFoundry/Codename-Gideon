/** Unsaved text per path. A failed write stays queued and is retried on the next flush; a success clears its entry only if the text was not edited meanwhile. */
export function pendingSaver(write: (path: string, text: string) => Promise<unknown>) {
  const q = new Map<string, string>();
  return {
    set: (path: string, text: string) => void q.set(path, text),
    size: () => q.size,
    /** Writes everything queued; resolves to the first error message, or "" when nothing is outstanding. */
    async flush() {
      let err = "";
      for (const [path, text] of [...q]) {
        try { await write(path, text); if (q.get(path) === text) q.delete(path); }
        catch (e) { err ||= String(e).slice(0, 80); }
      }
      return err;
    },
  };
}
