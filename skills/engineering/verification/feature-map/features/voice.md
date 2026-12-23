---
id: voice
name: Voice
files: src/voice.ts, src/voicechat.ts, src/voicestate.ts, src/chirp.ts
tests: tests/voicechat.test.ts, tests/voicestate.test.ts
verify: node scripts/gea.mjs verify --profile quick --task voice
nav: 
---

# Voice

## Purpose

Local voice input and answers: the voice state machine, noise filter, what the voice brain may answer, and the app's sounds.

## Where it lives

- `src/voice.ts`
- `src/voicechat.ts`
- `src/voicestate.ts`
- `src/chirp.ts`

## How it works

src/voicestate.ts is a pure state machine with a duplicate guard; src/voicechat.ts limits what the local voice brain answers; src/voice.ts wires speech in the app; src/chirp.ts makes the sounds with Web Audio.

## How to access

Hold Space (when voice is on in Settings and no text field has focus) to talk; key M is the mute toggle handled in src/main.ts.

## Dependencies

Pure TypeScript modules under src/ (no DOM, no Tauri) unless noted; the app entry src/main.ts wires them to the UI. Rust twins live in src-tauri/gideon-core where a module says so.

## How to reproduce

Run `node --test --experimental-strip-types tests/voicestate.test.ts tests/voicechat.test.ts`. Real speech needs the app and a microphone and is not driven by gideon-verify.

## How to verify

`node scripts/gea.mjs verify --profile quick --task voice` runs type-check, lint and the tests this change impacts. Add `--profile standard` before a push. Covered by: `tests/voicechat.test.ts`, `tests/voicestate.test.ts`.

## Gotchas

- A passing unit test does not prove the screen works; the runtime check is separate.
- Do not mark this feature verified from an agent's own report; read the evidence record in `.gea/evidence/`.
