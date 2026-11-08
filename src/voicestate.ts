// Voice state machine, noise filter and duplicate guard. Pure (no DOM, no tauri) so node tests can load it.
export type VoiceState = "off" | "idle" | "listening" | "transcribing" | "thinking" | "speaking" | "error";
export type VoiceEvent = "enable" | "disable" | "listen" | "transcribe" | "think" | "speak" | "done" | "fail";

/** Next state for an event. Off ignores everything but enable. Listening wins over speaking (barge-in), and a
 *  reply that arrives while the user is talking is not spoken over them. */
export function nextVoiceState(s: VoiceState, e: VoiceEvent): VoiceState {
  if (e === "enable") return s === "off" ? "idle" : s;
  if (s === "off") return "off";
  switch (e) {
    case "disable": return "off";
    case "listen": return "listening";
    case "fail": return "error";
    case "transcribe": return s === "listening" || s === "idle" || s === "error" ? "transcribing" : s;
    case "think": return s === "listening" ? s : "thinking";
    case "speak": return s === "listening" ? s : "speaking";
    case "done": return s === "listening" ? s : "idle";
  }
}

let state: VoiceState = "idle";
const subs = new Set<(s: VoiceState) => void>();
export const voiceState = () => state;
/** Subscribe to state changes; returns the unsubscribe function. */
export function onVoiceState(cb: (s: VoiceState) => void) { subs.add(cb); return () => { subs.delete(cb); }; }
export function voiceEvent(e: VoiceEvent) {
  const n = nextVoiceState(state, e);
  if (n === state) return;
  state = n;
  subs.forEach((cb) => { try { cb(n); } catch { /* a bad listener must not break voice */ } });
}

// Whisper emits these on silence or background noise (base model; "you" and "thank you." are its usual hallucinations).
const NOISE = new Set(["you", "thank you", "thanks for watching", "bye", "blank audio", "silence", "music"]);
const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
export function isNoiseTranscript(text: string) {
  const t = text.trim();
  if (!t) return true;
  if (/^[\[(*][^\])*]*[\])*]$/.test(t)) return true; // [BLANK_AUDIO], (silence), *music*
  return NOISE.has(norm(t)) || !norm(t);
}

/** Guard for voice submits: false for noise, or for the same text again within windowMs. */
export function makeTranscriptGuard(windowMs = 3000, now: () => number = Date.now) {
  let last = "", at = -Infinity;
  return (text: string) => {
    if (isNoiseTranscript(text)) return false;
    const k = norm(text), t = now();
    if (k === last && t - at < windowMs) return false;
    last = k; at = t;
    return true;
  };
}

/** Master switch for the UI (off = indicator hidden, all events ignored). */
export const setVoiceEnabled = (on: boolean) => voiceEvent(on ? "enable" : "disable");
