// Voice: hold-to-talk clean-up (R7) and voice-to-voice (R8).
// Without a registered provider the browser does ASR (SpeechRecognition) and TTS (speechSynthesis).
import express, { type Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { chatJSON } from '../llm.js';
import { logEvent, newId, store } from '../store.js';
import { broadcastMessage } from '../hub.js';
import { onRendered } from '../coordinator/index.js';
import { langName, memoryBlock, membersOf, relationLine } from '../coordinator/context.js';
import { hotwordsFrom } from '../coordinator/persona.js';
import { POLISH_SYSTEM, levelInstruction } from './polish-prompt.js';
import type { VoiceProvider } from './provider.js';
import type { Message, PolishLevel, Prosody, RemovedSpan, VoiceCapabilities } from '../../../shared/types.js';

const providers: VoiceProvider[] = [];
export function registerVoiceProvider(p: VoiceProvider) {
  providers.push(p);
}

const audioDir = () => path.join(config.dataDir, 'audio');

async function activeProvider(cap: 'transcribe' | 'synthesize' | 'face'): Promise<VoiceProvider | undefined> {
  for (const p of providers) {
    if (!p[cap]) continue;
    try {
      if (!p.available || (await p.available())) return p;
    } catch {
      /* unreachable provider */
    }
  }
  return undefined;
}

export async function capabilities(): Promise<VoiceCapabilities> {
  const asr = await activeProvider('transcribe');
  const tts = await activeProvider('synthesize');
  return {
    asr: asr ? 'server' : 'browser',
    tts: tts ? 'server' : 'browser',
    voiceClone: Boolean(tts?.cloning ?? tts),
    polish: true,
    provider: asr?.name || tts?.name,
  };
}

/** Map removed fragments back to offsets in the raw transcript, in order. */
export function locateRemoved(raw: string, removed: { text: string; reason?: string }[]): RemovedSpan[] {
  const spans: RemovedSpan[] = [];
  let cursor = 0;
  for (const r of removed) {
    if (!r?.text) continue;
    let i = raw.indexOf(r.text, cursor);
    if (i < 0) i = raw.indexOf(r.text);
    if (i < 0) continue;
    const reason = (['filler', 'false-start', 'repeat', 'other'] as const).includes(r.reason as any) ? (r.reason as RemovedSpan['reason']) : 'other';
    spans.push({ start: i, end: i + r.text.length, text: r.text, reason });
    cursor = i + r.text.length;
  }
  return spans.sort((a, b) => a.start - b.start);
}

export async function polish(args: {
  convId: string;
  userId: string;
  raw: string;
  level?: PolishLevel;
  emotion?: string;
  prosody?: Prosody;
  /** other recognisers' transcripts of the same audio, to fix mishearings */
  alternatives?: string[];
  /** non-speech sounds heard (laughter ...) */
  events?: string[];
}) {
  const conv = store.conversation(args.convId);
  const speaker = store.user(args.userId);
  if (!conv || !speaker) throw new Error('unknown conversation or user');
  const others = membersOf(conv).filter((u) => u.id !== speaker.id);
  const user = [
    // the cleaned text goes back to the speaker only, so their own private facts may help
    memoryBlock(conv, { focus: [args.raw, ...(args.alternatives ?? [])].join('\n'), privateFor: [speaker.id] }),
    '',
    `## Speaker`,
    `${speaker.name}, native ${langName(speaker.nativeLang)}. ${conv.kind === 'dm' ? 'One-to-one chat.' : 'Group chat.'}`,
    others.map((o) => relationLine(speaker, o)).join('\n'),
    args.emotion ? `Detected emotion: ${args.emotion}` : '',
    args.events?.length ? `Sounds in the recording: ${args.events.join(', ')}` : '',
    levelInstruction(args.level),
    '',
    `## Raw transcript`,
    args.raw,
    ...(args.alternatives ?? [])
      .filter((a) => a && a !== args.raw)
      .map((a) => `\n## Another recogniser heard\n${a}`),
  ]
    .filter(Boolean)
    .join('\n');
  const out = await chatJSON<{
    text: string;
    removed?: { text: string; reason?: string }[];
    fixed?: { from: string; to: string; why?: string }[];
    notes?: string | null;
  }>({
    system: POLISH_SYSTEM,
    user,
    model: config.llm.fastModel,
    effort: 'off',
    maxTokens: 1500,
  });
  return {
    text: (out.text || args.raw).trim(),
    removed: out.removed ?? [],
    removedSpans: locateRemoved(args.raw, out.removed ?? []),
    fixed: (out.fixed ?? []).filter((f) => f?.from && f?.to && f.from !== f.to),
    notes: out.notes || undefined,
  };
}

/** After renderings are ready, synthesize each recipient's native-language audio for voice messages. */
async function synthesizeForMessage(m: Message) {
  if (m.sentVia !== 'voice') return;
  const p = await activeProvider('synthesize');
  if (!p?.synthesize) return; // browser speechSynthesis fallback on the client
  const refPath = m.voice?.audioUrl ? path.join(audioDir(), path.basename(m.voice.audioUrl)) : undefined;
  const style = JSON.stringify({ emotion: m.voice?.emotion, prosody: m.voice?.prosody });
  await Promise.all(
    Object.values(m.renderings).map(async (r) => {
      const text = r.status === 'done' ? r.text : r.status === 'same-lang' ? m.original.text : undefined;
      if (!text) return;
      try {
        const out = await p.synthesize!(text, r.lang, {
          speakerUserId: m.authorId,
          referenceAudioPath: refPath && fs.existsSync(refPath) ? refPath : undefined,
          style,
        });
        const ext = out.mime.includes('wav') ? 'wav' : out.mime.includes('ogg') ? 'ogg' : 'mp3';
        const file = `tts-${m.id}-${r.recipientId}.${ext}`;
        fs.writeFileSync(path.join(audioDir(), file), out.audio);
        r.tts = { audioUrl: `/audio/${file}`, voicePreserved: Boolean(out.voicePreserved), style: m.voice?.emotion };
      } catch (e: any) {
        console.error('[tts]', e?.message);
      }
    }),
  );
  store.touch();
  broadcastMessage(m);
}

export function voiceRouter(): Router {
  onRendered(synthesizeForMessage);
  const r = express.Router();

  r.get('/capabilities', async (_req, res) => res.json(await capabilities()));

  // raw audio body; query: userId, convId
  r.post('/transcribe', express.raw({ type: () => true, limit: '25mb' }), async (req, res) => {
    const p = await activeProvider('transcribe');
    if (!p?.transcribe) return res.status(501).json({ error: 'no server ASR provider; use browser recognition' });
    const convId = String(req.query.convId || '');
    const userId = String(req.query.userId || '');
    const conv = store.conversation(convId);
    const langs = conv ? [...new Set(membersOf(conv).map((u) => u.nativeLang))] : [];
    const hotwords = hotwordsFrom(store.user(userId)?.persona ?? [], conv?.glossary ?? []);
    try {
      const out = await p.transcribe(req.body as Buffer, String(req.headers['content-type'] || 'audio/webm'), { langs, userId, convId, hotwords });
      res.json(out);
    } catch (e: any) {
      res.status(502).json({ error: e?.message || String(e) });
    }
  });

  r.post('/polish', express.json(), async (req, res) => {
    try {
      const { convId, userId, raw, level, emotion, prosody, alternatives, events } = req.body ?? {};
      if (!raw) return res.status(400).json({ error: 'raw is required' });
      res.json(await polish({ convId, userId, raw, level, emotion, prosody, alternatives, events }));
    } catch (e: any) {
      res.status(502).json({ error: e?.message || String(e) });
    }
  });

  // store the original recording; returns audioUrl
  r.post('/upload', express.raw({ type: () => true, limit: '25mb' }), (req, res) => {
    const mime = String(req.headers['content-type'] || 'audio/webm');
    const ext = mime.includes('wav') ? 'wav' : mime.includes('ogg') ? 'ogg' : mime.includes('mp4') || mime.includes('m4a') ? 'm4a' : mime.includes('mpeg') ? 'mp3' : 'webm';
    const file = `rec-${newId()}.${ext}`;
    fs.writeFileSync(path.join(audioDir(), file), req.body as Buffer);
    logEvent({ name: 'voice.recorded', userId: String(req.query.userId || ''), convId: String(req.query.convId || '') });
    res.json({ audioUrl: `/audio/${file}` });
  });

  // (re)synthesize one recipient's audio on demand
  r.post('/tts', express.json(), async (req, res) => {
    const { messageId } = req.body ?? {};
    const m = store.findMessage(String(messageId));
    if (!m) return res.status(404).json({ error: 'message not found' });
    const p = await activeProvider('synthesize');
    if (!p) return res.status(501).json({ error: 'no server TTS provider; use browser speechSynthesis' });
    await synthesizeForMessage(m);
    res.json({ ok: true });
  });

  // F17 face-to-face: multipart (audio + meta JSON) in, NDJSON stream out. See voice-service/README.md.
  r.post('/face', express.raw({ type: () => true, limit: '25mb' }), async (req, res) => {
    const p = await activeProvider('face');
    if (!p?.face) return res.status(501).json({ error: 'face mode needs the voice sidecar (npm run voice)' });
    const ctrl = new AbortController();
    res.on('close', () => ctrl.abort()); // client went away: stop the upstream LLM/TTS work
    let up: Response;
    try {
      up = await p.face(req.body as Buffer, String(req.headers['content-type'] || ''), ctrl.signal);
    } catch (e: any) {
      return res.status(502).json({ error: e?.message || String(e) });
    }
    if (!up.ok || !up.body) {
      return res.status(up.status === 501 ? 501 : up.status || 502).type(up.headers.get('content-type') || 'text/plain').send(await up.text());
    }
    res.status(200);
    res.setHeader('content-type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('cache-control', 'no-cache');
    res.setHeader('x-accel-buffering', 'no');
    res.flushHeaders();
    // pass lines through as they arrive; point sidecar file URLs at this server's proxy route
    const rewrite = (line: string) =>
      line.includes('"/files/') ? line.replace(/"\/files\/([\w.-]+)"/g, '"/api/voice/face/files/$1"') : line;
    const decoder = new TextDecoder();
    let buf = '';
    try {
      for await (const chunk of up.body as unknown as AsyncIterable<Uint8Array>) {
        buf += decoder.decode(chunk, { stream: true });
        let i: number;
        while ((i = buf.indexOf('\n')) >= 0) {
          res.write(rewrite(buf.slice(0, i)) + '\n');
          buf = buf.slice(i + 1);
        }
      }
      buf += decoder.decode();
      if (buf.trim()) res.write(rewrite(buf) + '\n');
    } catch (e: any) {
      if (!ctrl.signal.aborted) res.write(JSON.stringify({ stage: 'error', error: e?.message || String(e) }) + '\n');
    }
    logEvent({ name: 'voice.face', userId: String(req.query.userId || ''), convId: String(req.query.convId || '') });
    res.end();
  });

  // TTS files produced by the sidecar for face mode
  r.get('/face/files/:name', async (req, res) => {
    const p = await activeProvider('face');
    if (!p?.file) return res.status(501).end();
    const f = await p.file(path.basename(String(req.params.name))).catch(() => undefined);
    if (!f) return res.status(404).end();
    res.type(f.mime).send(f.data);
  });

  return r;
}
