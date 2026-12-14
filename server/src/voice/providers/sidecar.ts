// Voice provider backed by the local Python sidecar in /voice-service
// (SenseVoice + Whisper ASR with emotion and prosody, Edge TTS carrying the speaker's pace and emotion).
// Start it with `npm run voice` (or voice-service/start.bat). When it is not running, the app falls back
// to the browser's SpeechRecognition / speechSynthesis automatically.
import type { VoiceProvider, TranscribeResult } from '../provider.js';
import { store } from '../../store.js';
import { membersOf } from '../../coordinator/context.js';

/** Words the recogniser should expect in this conversation: members' names + glossary terms. */
function vocabFor(convId: string): string[] {
  const conv = store.conversation(convId);
  if (!conv) return [];
  const names = membersOf(conv).map((u) => u.name);
  const terms = (conv.glossary || []).filter((g) => !g.removed).map((g) => g.term);
  return [...new Set([...names, ...terms])].filter(Boolean).slice(0, 60);
}

const BASE = (process.env.VOICE_SIDECAR_URL || 'http://127.0.0.1:8790').replace(/\/$/, '');

let cache = { at: 0, ok: false };
async function reachable(): Promise<boolean> {
  if (Date.now() - cache.at < 5000) return cache.ok;
  let ok = false;
  try {
    const r = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(800) });
    ok = r.ok;
  } catch {
    ok = false;
  }
  cache = { at: Date.now(), ok };
  return ok;
}

export const sidecarProvider: VoiceProvider = {
  name: 'sidecar (SenseVoice + Whisper / Edge TTS)',
  available: reachable,
  cloning: false, // Edge TTS carries pace and emotion, not the speaker's timbre

  async transcribe(audio, mime, hints): Promise<TranscribeResult> {
    const q = new URLSearchParams({ langs: hints.langs.join(','), vocab: vocabFor(hints.convId).join(',') });
    const r = await fetch(`${BASE}/asr?${q}`, {
      method: 'POST',
      headers: { 'content-type': mime || 'application/octet-stream' },
      body: new Uint8Array(audio),
      signal: AbortSignal.timeout(60_000),
    });
    if (!r.ok) throw new Error(`sidecar asr ${r.status}: ${await r.text()}`);
    const j: any = await r.json();
    return {
      text: j.text ?? '',
      langs: j.langs,
      emotion: j.emotion ?? undefined,
      events: j.events ?? [],
      prosody: j.prosody
        ? { rate: j.prosody.rate, pitchHz: j.prosody.pitchHz, pitchVar: j.prosody.pitchVar, energy: j.prosody.energy, ...j.prosody }
        : undefined,
      // both recognisers' hypotheses; polish() reconciles them
      segments: j.hypotheses,
    };
  },

  async synthesize(text, lang, opts) {
    const r = await fetch(`${BASE}/tts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, lang, style: opts.style }),
      signal: AbortSignal.timeout(180_000),
    });
    if (!r.ok) throw new Error(`sidecar tts ${r.status}: ${await r.text()}`);
    return {
      audio: Buffer.from(await r.arrayBuffer()),
      mime: r.headers.get('content-type') || 'audio/mpeg',
      voicePreserved: r.headers.get('x-voice-preserved') === '1',
    };
  },

  async face(body, contentType, signal) {
    return fetch(`${BASE}/face`, {
      method: 'POST',
      headers: { 'content-type': contentType },
      body: new Uint8Array(body),
      signal: signal ?? AbortSignal.timeout(90_000),
    });
  },

  async file(name) {
    const r = await fetch(`${BASE}/files/${encodeURIComponent(name)}`, { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) return undefined;
    return { data: Buffer.from(await r.arrayBuffer()), mime: r.headers.get('content-type') || 'audio/mpeg' };
  },
};
