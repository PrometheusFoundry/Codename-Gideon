// Gideon's own little sounds: soft, bubbly chirps in a cute "companion" style, made live with Web Audio.
// No sound files and nothing borrowed from another app; every note is synthesized here.
// Each chirp is a few sine "boops" that glide in pitch, with a soft attack, a touch of vibrato and a short tail.

export type Chirp = "greet" | "done" | "error" | "question" | "blip";

interface Boop { at: number; from: number; to: number; dur: number; gain?: number; wobble?: number }

// Times in seconds, pitches in Hz.
const CHIRPS: Record<Chirp, Boop[]> = {
  // "hi-hi!": two happy hops up, the second one higher
  greet: [
    { at: 0, from: 660, to: 990, dur: 0.12 },
    { at: 0.14, from: 880, to: 1320, dur: 0.18, wobble: 6 },
  ],
  // a little rising "ta-da": three bubbles up a major chord, then a sparkle
  done: [
    { at: 0, from: 784, to: 800, dur: 0.09 },
    { at: 0.1, from: 988, to: 1010, dur: 0.09 },
    { at: 0.2, from: 1175, to: 1568, dur: 0.22, wobble: 7 },
    { at: 0.3, from: 2350, to: 2640, dur: 0.08, gain: 0.35 },
  ],
  // "uh-oh": two soft notes falling, a bit wobbly
  error: [
    { at: 0, from: 520, to: 500, dur: 0.14, wobble: 4 },
    { at: 0.17, from: 440, to: 330, dur: 0.24, wobble: 5 },
  ],
  // "hm?": one note sliding up at the end, like a raised eyebrow
  question: [
    { at: 0, from: 600, to: 620, dur: 0.1 },
    { at: 0.12, from: 640, to: 1040, dur: 0.2, wobble: 5 },
  ],
  // a tiny tap before Gideon speaks
  blip: [{ at: 0, from: 1200, to: 1500, dur: 0.06, gain: 0.6 }],
};

const VOLUME = 0.12;
let ctx: AudioContext | null = null;

function context() {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function boop(ac: AudioContext, out: AudioNode, t0: number, b: Boop) {
  const osc = ac.createOscillator();
  const env = ac.createGain();
  const start = t0 + b.at, end = start + b.dur;
  osc.type = "sine";
  osc.frequency.setValueAtTime(b.from, start);
  osc.frequency.exponentialRampToValueAtTime(b.to, end);
  if (b.wobble) {
    const lfo = ac.createOscillator(), depth = ac.createGain();
    lfo.frequency.value = b.wobble * 3;
    depth.gain.value = b.to * 0.015;
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(start); lfo.stop(end + 0.05);
  }
  const peak = b.gain ?? 1;
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(peak, start + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, end + 0.04);
  osc.connect(env).connect(out);
  osc.start(start); osc.stop(end + 0.06);
}

/** Plays one chirp. Never throws: a sound must not break anything. */
export function chirp(name: Chirp) {
  try {
    const ac = context();
    const master = ac.createGain();
    master.gain.value = VOLUME;
    master.connect(ac.destination);
    const t0 = ac.currentTime + 0.02;
    CHIRPS[name].forEach((b) => boop(ac, master, t0, b));
  } catch { /* no audio available */ }
}

/** Says hi on launch. WebView2 may block audio until the first click, so the greeting waits for it if needed. */
export function greet() {
  let said = false;
  const say = () => { if (!said) { said = true; chirp("greet"); } };
  try { context().resume().then(say, () => {}); } catch { return; }
  setTimeout(() => { if (!said) addEventListener("pointerdown", say, { once: true }); }, 400);
}

/** Picks the chirp for a notification: failures, questions or "needs you", and finished work. */
export function chirpFor(text: string): Chirp | null {
  if (/fail|error|crash/i.test(text)) return "error";
  if (/question|waiting|needs|approve|\?/i.test(text)) return "question";
  if (/done|finished|complete|ready/i.test(text)) return "done";
  return null;
}
