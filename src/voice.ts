import { invoke } from "@tauri-apps/api/core";
import type { Settings } from "./types";
import { runCli } from "./studios";
import { announce, askTier } from "./router";

// ---------- on-device speech to text ----------
// Whisper runs in the app (ONNX/WASM). The model downloads from Hugging Face on first use and is cached;
// microphone audio never leaves the machine.
let asr: Promise<(audio: Float32Array, opts?: object) => Promise<any>> | null = null;
let asrModel = "";
export function loadAsr(model: string, onProgress?: (msg: string) => void) {
  if (!asr || asrModel !== model) {
    asrModel = model;
    asr = import("@huggingface/transformers").then(({ pipeline }) =>
      pipeline("automatic-speech-recognition", model, {
        dtype: "q8",
        progress_callback: (p: any) => p.status === "progress" && onProgress?.(`Downloading voice model… ${Math.round(p.progress)}%`),
      }) as any);
    asr.catch(() => (asr = null));
  }
  return asr;
}

export async function transcribe(audio: Float32Array, model: string, onProgress?: (m: string) => void) {
  const run = await loadAsr(model, onProgress);
  onProgress?.("Transcribing…");
  const out = await run(audio, { task: "transcribe", chunk_length_s: 30 });
  return String(out?.text ?? "").trim();
}

/** Push-to-talk recorder producing 16 kHz mono samples, which is what Whisper wants. */
export class Recorder {
  private chunks: Float32Array[] = [];
  private stop?: () => void;
  get active() { return !!this.stop; }
  async start() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    const ac = new AudioContext({ sampleRate: 16000 });
    const src = ac.createMediaStreamSource(stream);
    // ponytail: ScriptProcessor is deprecated but universally available; move to an AudioWorklet if it ever goes away.
    const proc = ac.createScriptProcessor(4096, 1, 1);
    this.chunks = [];
    proc.onaudioprocess = (e) => this.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    src.connect(proc);
    proc.connect(ac.destination);
    this.stop = () => { proc.disconnect(); src.disconnect(); stream.getTracks().forEach((t) => t.stop()); ac.close(); };
  }
  finish() {
    this.stop?.();
    this.stop = undefined;
    const out = new Float32Array(this.chunks.reduce((n, c) => n + c.length, 0));
    let o = 0;
    for (const c of this.chunks) { out.set(c, o); o += c.length; }
    return out;
  }
}

// ---------- spoken replies ----------
// English replies use Kokoro, a small neural voice that runs on this computer (downloaded once from Hugging Face,
// ~90 MB). Until it's ready, and for French, the system voice of the reply's language speaks instead.
let tts: Promise<any> | null = null;
let ttsReady = false;
let playing: HTMLAudioElement | null = null;
function loadTts() {
  tts ??= import("kokoro-js")
    .then(({ KokoroTTS }) => KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "wasm" }))
    .then((t) => { ttsReady = true; return t; })
    .catch((e) => { tts = null; throw e; });
  return tts;
}
// ponytail: word-list language guess; good enough to pick English vs French, swap for a detector if more languages matter.
const french = (t: string) => /[àâçéèêëîïôûùüÿœ]/i.test(t) || (t.match(/\b(le|la|les|des|est|et|je|vous|une|pour|avec|dans|pas|sur)\b/gi)?.length ?? 0) >= 2;

// Gideon has one voice: female. Male Kokoro ids (am_*, bm_*) left in old settings map to Heart, and the
// system fallback only ever picks a female Windows voice; if none is installed it stays quiet rather than speak as a man.
const FEMALE_KOKORO = /^(af|bf)_/;
const FEMALE_SYSTEM = /\b(Aria|Jenny|Zira|Ava|Emma|Michelle|Ana|Sonia|Libby|Maisie|Hazel|Susan|Clara|Natasha|Catherine|Linda|Heather|Denise|Sylvie|Hortense|Julie|Eloise|Vivienne|Brigitte|Celeste|Coralie|Jacqueline|Josephine|Yvette|Chantal|Caroline)\b/i;
const femaleKokoro = (v: string) => (FEMALE_KOKORO.test(v) ? v : "af_heart");

// Only one utterance at a time: each speak() takes a turn number, and anything still generating from an older turn
// is dropped instead of playing over the new one. (Two overlapping calls, e.g. a reply plus a console announcement,
// used to play together: a male system voice while Kokoro was still loading, plus the female Kokoro voice.)
let turn = 0;
function stopAll() {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  if (playing) { playing.pause(); playing = null; }
}

function systemVoice(text: string, lang: string, mine: number) {
  if (!("speechSynthesis" in window) || mine !== turn) return;
  stopAll();
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith(lang) && FEMALE_SYSTEM.test(v.name));
  const voice = voices.find((v) => /natural|neural|online/i.test(v.name)) ?? voices[0];
  if (!voice) return; // no female system voice installed: silence beats a male voice
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  speechSynthesis.speak(u);
}

export async function speak(text: string, voice = "af_heart") {
  if (!text) return;
  const mine = ++turn;
  stopAll();
  if (french(text)) return systemVoice(text, "fr", mine);
  if (voice === "system") return systemVoice(text, "en", mine);
  const ready = ttsReady;
  const t = loadTts();
  if (!ready) return systemVoice(text, "en", mine); // first time: the neural voice is still downloading
  try {
    const audio = await (await t).generate(text, { voice: femaleKokoro(voice) });
    if (mine !== turn) return; // a newer line started while this one was generating
    stopAll();
    const el = new Audio(URL.createObjectURL(audio.toBlob()));
    el.onended = () => URL.revokeObjectURL(el.src);
    playing = el;
    await el.play();
  } catch {
    systemVoice(text, "en", mine);
  }
}

/** Settings preview: waits for the neural voice instead of falling back, so you hear the one you picked. */
export async function previewVoice(voice: string) {
  if (voice !== "system") await loadTts();
  await speak("Hi, I'm Gideon. This is how I'll sound when I answer you.", voice);
}

// ---------- planner ----------
export interface PlanAction { type: string; [k: string]: any }
export interface Plan { reply: string; actions: PlanAction[] }

const ACTIONS = `{"type":"spawn","agent":"claude|codex|gemini|opencode|aider|copilot|grok|amp|goose|cline|cursor|droid|crush|codebuff|continue|kilocode|qwen|kimi|auggie|shell","count":1,"profile":null,"team":null,"role":null}
{"type":"tell","to":"<console title> | team:<name> | all","text":"<what to type into the agent>"}
{"type":"stop","to":"<console title> | team:<name> | all"}
{"type":"focus","to":"<console title>"}
{"type":"note","text":"..."}
{"type":"loop","to":"<console title>","prompt":"...","every":0,"until":"","max":10}
{"type":"handoff","from":"<console title>","to":"<console title>","note":""}
{"type":"team","to":"<console title>","team":"<name>","role":"<role or empty>"}
{"type":"resume_all"}
{"type":"layout"}`;

export async function plan(command: string, snapshot: object, s: Settings, cwd: string): Promise<Plan> {
  const prompt = `You control Gideon, a desktop board of coding-agent terminals. Turn the user's spoken command into actions.
Board snapshot: ${JSON.stringify(snapshot)}
User command: ${JSON.stringify(command)}
Allowed actions (JSON objects):
${ACTIONS}
Rules: only include actions the user asked for. Use console titles exactly as in the snapshot. "reply" is one short, friendly sentence that will be spoken aloud, in the user's language.
Respond with only this JSON and nothing else: {"reply": "...", "actions": [...]}`;
  let text: string;
  if (s.plannerEngine === "http") {
    announce(`${s.plannerModel} at ${s.plannerUrl}`);
    const res = await invoke<string>("http_post_json", {
      url: s.plannerUrl.replace(/\/+$/, "") + "/chat/completions", key: s.plannerKey,
      body: JSON.stringify({ model: s.plannerModel, temperature: 0, messages: [{ role: "user", content: prompt }] }),
    });
    text = JSON.parse(res).choices?.[0]?.message?.content ?? "";
  } else {
    text = await runCli(cwd, s.plannerCli, prompt);
  }
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  const p = JSON.parse(json) as Plan;
  return { reply: String(p.reply ?? ""), actions: Array.isArray(p.actions) ? p.actions : [] };
}

/** Start downloading the neural voice early (e.g. when you press the mic). */
export const warmVoice = () => { loadTts().catch(() => {}); };

// ---------- brain dump ----------
/** Turns a spoken ramble into a Markdown note: summary, tasks as checkboxes, ideas, open questions. */
export async function brainDump(said: string, s: Settings, cwd: string) {
  const prompt = `Below is a transcript of someone thinking out loud. Turn it into a tidy Markdown note.
Sections, skipping any that would be empty: "## Summary" (2-3 sentences), "## Tasks" (one "- [ ] " line per concrete action, verb first),
"## Ideas", "## Questions". Keep their wording and meaning; do not invent anything. Reply with only the Markdown.
Transcript: ${JSON.stringify(said)}`;
  const r = await askTier(s, s.dumpModel || "light", prompt, (m, p) => runCli(cwd, `claude -p --model ${m}`, p));
  // Small models often drop the checkboxes: make every bullet under "## Tasks" one.
  const md = r.text.trim().replace(/(^## Tasks\n)([\s\S]*?)(?=\n## |(?![\s\S]))/m, (_, h, body) => h + body.replace(/^[-*] (?!\[[ x]\])/gm, "- [ ] "));
  return { md, model: r.model, tasks: (md.match(/^- \[ \]/gm) ?? []).length };
}
