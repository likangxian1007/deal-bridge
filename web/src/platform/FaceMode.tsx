// F17 面对面: one phone on the table between two people. Top half is rotated 180° for the person across.
// Each half has its own language and its own hold-to-talk button. Speech → /api/voice/face (NDJSON stream:
// asr → delta… → check → done); without the voice service it falls back to the browser's speech recognition
// + 言外's text translation, clearly labelled 「简化模式」.
// The faux-pas warning (warn) is only ever shown in the speaker's own half, never read aloud, never to the listener.
import { useEffect, useRef, useState } from 'react';
import { useStore, toast } from '../lib/store';
import { api, ApiError, logEvent } from '../lib/api';
import { LANGS, bcp47, cx, langNat, langZh } from '../lib/lex';
import { Icon, Seal } from '../ui/Icon';
import { Switch } from '../ui/Seg';

type Side = 'top' | 'bottom';
interface Turn {
  id: number;
  from: Side;
  source: string;
  translation: string;
  warn: string;
  status: 'listening' | 'thinking' | 'streaming' | 'done' | 'error';
  error?: string;
  srcLang: string;
  tgtLang: string;
}
type SRish = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};
const SRCtor = (): (new () => SRish) | null => (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;

const HOLD: Record<string, string> = { zh: '按住说中文', ko: '눌러서 말하기', en: 'Hold to talk', ja: '押して話す', es: 'Mantén para hablar', fr: 'Maintenir pour parler', de: 'Gedrückt halten', vi: 'Giữ để nói', th: 'กดค้างเพื่อพูด', ru: 'Удерживайте', ar: 'اضغط للتحدث' };
const RELEASE: Record<string, string> = { zh: '松开发送', ko: '떼면 전송', en: 'Release to send', ja: '離すと送信' };
const HINTS: Record<string, string> = { zh: '只有我能看到的提示', ko: '나만 보는 힌트', en: 'Hints only I can see', ja: '自分だけに見えるヒント' };
const SAID: Record<string, string> = { zh: '你说的', ko: '내가 한 말', en: 'You said', ja: 'あなたの発言' };
const REDO: Record<string, [string, string]> = { zh: ['重说', '照样说'], ko: ['다시 말하기', '그대로 보내기'], en: ['Say it again', 'Keep it'], ja: ['言い直す', 'このまま'] };
const WAIT: Record<string, string> = { zh: '对方正在说…', ko: '상대방이 말하는 중…', en: 'The other person is talking…', ja: '相手が話しています…' };
const IDLE: Record<string, string> = { zh: '按住下面的按钮说话，松开后对方会看到、听到翻译', ko: '아래 버튼을 누른 채 말하고, 손을 떼면 상대방에게 번역이 보이고 들립니다', en: 'Hold the button and talk; when you let go, the other person sees and hears the translation', ja: 'ボタンを押したまま話し、離すと相手に翻訳が表示・再生されます' };
const pick = (m: Record<string, string>, l: string) => m[l] ?? m.en;
const pick2 = (m: Record<string, [string, string]>, l: string) => m[l] ?? m.en;

// 0.1 s of silence: played inside the press gesture so iOS lets the translation audio play later
/** once the voice service answered 404/501 in this session, go straight to 简化模式 (no repeated failing requests) */
let serviceMissing = false;

const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

export function FaceMode({ convId, onClose }: { convId?: string; onClose: () => void }) {
  const meId = useStore((s) => s.meId)!;
  const users = useStore((s) => s.users);
  const conv = useStore((s) => (convId ? s.convs[convId] : undefined));
  const me = users[meId];
  const other = conv ? conv.memberIds.map((id: string) => users[id]).find((u) => u && u.id !== meId) : undefined;
  const myLang = me?.nativeLang ?? 'zh';
  const [langs, setLangs] = useState<Record<Side, string>>({ bottom: myLang, top: other?.nativeLang && other.nativeLang !== myLang ? other.nativeLang : myLang === 'ko' ? 'zh' : 'ko' });
  const names: Record<Side, string> = { bottom: me?.name ?? '我', top: other?.name ?? '' };
  const [hints, setHints] = useState<Record<Side, boolean>>({ top: false, bottom: false });
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState<Side | null>(null);
  const [degraded, setDegradedState] = useState(serviceMissing);
  const setDegraded = (v: boolean) => {
    serviceMissing = v;
    setDegradedState(v);
  };
  const [flash, setFlash] = useState<{ side: Side; warn: string; id: number } | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  // full screen + keep the screen awake while the phone sits on the table
  useEffect(() => {
    let lock: { release(): Promise<void> } | null = null;
    const take = async () => {
      try {
        lock = (await (navigator as any).wakeLock?.request('screen')) ?? null;
      } catch {
        lock = null;
      }
    };
    take();
    const vis = () => document.visibilityState === 'visible' && take();
    document.addEventListener('visibilitychange', vis);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', esc);
    logEvent('face.opened', { userId: meId, convId });
    return () => {
      document.removeEventListener('visibilitychange', vis);
      removeEventListener('keydown', esc);
      lock?.release().catch(() => {});
      audio.current?.pause();
      if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  const patch = (id: number, p: Partial<Turn>) => setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, ...p } : t)));

  /** inside the press gesture: unlock audio for later playback (iOS) */
  const unlock = () => {
    const a = audio.current ?? (audio.current = new Audio());
    try {
      a.src = SILENCE;
      a.play().then(() => a.pause(), () => {});
    } catch {
      /* not allowed: playback may need a tap later */
    }
    if (typeof speechSynthesis !== 'undefined') {
      try {
        speechSynthesis.cancel();
        speechSynthesis.speak(new SpeechSynthesisUtterance(''));
      } catch {
        /* ignore */
      }
    }
  };

  const speak = (text: string, lang: string, url?: string) => {
    if (url && audio.current) {
      audio.current.src = url;
      audio.current.play().catch(() => {});
      return;
    }
    if (typeof speechSynthesis === 'undefined' || !text) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = bcp47(lang);
    const v = speechSynthesis.getVoices().find((x) => x.lang.toLowerCase().startsWith(lang));
    if (v) u.voice = v;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  };

  const warnFor = (side: Side, warn: string) => {
    if (!warn) return;
    const id = Date.now();
    setFlash({ side, warn, id });
    window.setTimeout(() => setFlash((f) => (f?.id === id ? null : f)), 2000);
  };

  /** one finished recording: audio and (when the browser can) its own transcript */
  const submit = async (side: Side, blob: Blob | null, heard: string) => {
    const srcLang = langs[side];
    const tgtLang = langs[side === 'top' ? 'bottom' : 'top'];
    const id = nextId.current++;
    setTurns((ts) => [...ts.slice(-6), { id, from: side, source: heard, translation: '', warn: '', status: 'thinking', srcLang, tgtLang }]);

    let fallback = degraded || !blob;
    if (!fallback) {
      try {
        const fd = new FormData();
        fd.append('audio', blob!, 'face.webm');
        fd.append(
          'meta',
          JSON.stringify({ srcLang, tgtLang, speakerName: names[side] || undefined, listenerName: names[side === 'top' ? 'bottom' : 'top'] || undefined, mode: 'full', tts: true, save: false }),
        );
        const res = await fetch(`/api/voice/face?userId=${encodeURIComponent(meId)}${convId ? `&convId=${encodeURIComponent(convId)}` : ''}`, { method: 'POST', body: fd });
        if (!res.ok || !res.body) {
          if ([404, 501, 502, 503].includes(res.status)) {
            fallback = true;
            setDegraded(true);
          } else throw new Error(String(res.status));
        } else {
          await readStream(res.body, id, side, tgtLang);
        }
      } catch {
        fallback = true;
        setDegraded(true);
      }
    }
    if (!fallback) return;

    // 简化模式: the browser heard it, 言外 translates the text
    if (!heard.trim()) {
      patch(id, { status: 'error', error: SRCtor() ? '没听清，再说一次' : '这个浏览器不支持语音识别，请用 Chrome 或 Safari' });
      return;
    }
    try {
      const r = await api.externalReply({ userId: meId, draft: heard.trim(), targetLang: tgtLang });
      const translation = r.translation.draft;
      // the check is written for the signed-in user, so its hint only goes to them
      const warn = side === 'bottom' && (r.risk === 'medium' || r.risk === 'high') ? r.issues[0]?.problem ?? '' : '';
      patch(id, { source: heard.trim(), translation, warn, status: 'done' });
      warnFor(side, warn);
      speak(translation, tgtLang);
    } catch (e) {
      patch(id, { status: 'error', error: e instanceof ApiError && e.status === 0 ? '连不上服务器' : '这句没翻译出来，再说一次' });
    }
  };

  const readStream = async (body: ReadableStream<Uint8Array>, id: number, side: Side, tgtLang: string) => {
    const reader = body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let tr = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        let ev: any;
        try {
          ev = JSON.parse(line);
        } catch {
          continue;
        }
        if (ev.stage === 'asr') patch(id, { source: String(ev.text ?? ''), status: 'streaming' });
        else if (ev.stage === 'delta') {
          tr += String(ev.text ?? '');
          patch(id, { translation: tr, status: 'streaming' });
        } else if (ev.stage === 'check') {
          patch(id, { source: String(ev.source ?? ''), warn: String(ev.warn ?? '') });
          warnFor(side, String(ev.warn ?? ''));
        } else if (ev.stage === 'done') {
          const t = String(ev.translation ?? tr);
          patch(id, { source: String(ev.source ?? ''), translation: t, warn: String(ev.warn ?? ''), status: ev.empty ? 'error' : 'done', error: ev.empty ? '没听清，再说一次' : undefined });
          if (!ev.empty) speak(t, tgtLang, ev.audioUrl);
        } else if (ev.stage === 'error') patch(id, { error: String(ev.error ?? '') });
      }
    }
  };

  const otherOf = (s: Side): Side => (s === 'top' ? 'bottom' : 'top');

  return (
    <div ref={root} className="face" role="dialog" aria-modal="true" aria-label="面对面翻译">
      {(['top', 'bottom'] as Side[]).map((side) => (
        <Half
          key={side}
          side={side}
          lang={langs[side]}
          otherLang={langs[otherOf(side)]}
          name={names[side]}
          setLang={(l) => setLangs((s) => ({ ...s, [side]: l }))}
          hints={hints[side]}
          setHints={(v) => setHints((s) => ({ ...s, [side]: v }))}
          turns={turns}
          blocked={busy !== null && busy !== side}
          flash={flash?.side === side ? flash.warn : null}
          onPress={() => {
            unlock();
            setBusy(side);
          }}
          onDone={(blob, heard) => {
            setBusy(null);
            if (blob || heard) submit(side, blob, heard);
          }}
          onCancel={() => setBusy(null)}
          onRedo={() => {
            setFlash(null);
            setTurns((ts) => ts.slice(0, -1));
            audio.current?.pause();
            if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
          }}
          onKeep={() => setFlash(null)}
        />
      ))}
      <div className="face-mid">
        <span className={cx('face-mode', degraded && 'lite')} title={degraded ? '没有连上语音服务：用浏览器自带的识别和朗读，没有整理口癖，失礼提醒只给登录的人' : '语音服务已连接'}>
          {degraded ? (
            <>
              <Icon n="alert" />
              简化模式
            </>
          ) : (
            <>
              <Seal size="sm" />
              面对面
            </>
          )}
        </span>
        <button className="face-x" onClick={onClose} aria-label="退出面对面">
          <Icon n="close" />
          退出
        </button>
      </div>
    </div>
  );
}

function Half({
  side,
  lang,
  otherLang,
  name,
  setLang,
  hints,
  setHints,
  turns,
  blocked,
  flash,
  onPress,
  onDone,
  onCancel,
  onRedo,
  onKeep,
}: {
  side: Side;
  lang: string;
  otherLang: string;
  name: string;
  setLang: (l: string) => void;
  hints: boolean;
  setHints: (v: boolean) => void;
  turns: Turn[];
  blocked: boolean;
  flash: string | null;
  onPress: () => void;
  onDone: (blob: Blob | null, heard: string) => void;
  onCancel: () => void;
  onRedo: () => void;
  onKeep: () => void;
}) {
  const [rec, setRec] = useState(false);
  const [heard, setHeard] = useState('');
  const mr = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const sr = useRef<SRish | null>(null);
  const srText = useRef('');
  const srEnded = useRef<Promise<void>>(Promise.resolve());


  const last = turns[turns.length - 1];
  const mine = last?.from === side;

  const start = async (e: React.PointerEvent) => {
    if (blocked || rec) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    onPress();
    setRec(true);
    setHeard('');
    srText.current = '';
    chunks.current = [];
    // browser recognition runs alongside: it is the fallback transcript and live feedback
    const C = SRCtor();
    if (C) {
      try {
        const r = new C();
        r.lang = bcp47(lang);
        r.continuous = true;
        r.interimResults = true;
        let fin = '';
        r.onresult = (ev) => {
          let interim = '';
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const x = ev.results[i];
            if (x.isFinal) fin += x[0].transcript;
            else interim += x[0].transcript;
          }
          srText.current = fin + interim;
          setHeard(fin + interim);
        };
        srEnded.current = new Promise((res) => {
          r.onend = () => res();
          r.onerror = () => res();
        });
        r.start();
        sr.current = r;
      } catch {
        sr.current = null;
      }
    }
    try {
      const ms = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      stream.current = ms;
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m));
      const m = new MediaRecorder(ms, mime ? { mimeType: mime } : undefined);
      m.ondataavailable = (ev) => ev.data.size && chunks.current.push(ev.data);
      m.start(250);
      mr.current = m;
    } catch {
      if (!sr.current) {
        setRec(false);
        onCancel();
        toast({ text: '用不了麦克风：请允许浏览器使用麦克风；在微信里请点 ··· 用浏览器打开', tone: 'bad' });
      }
    }
  };

  const stop = async () => {
    if (!rec) return;
    setRec(false);
    const m = mr.current;
    let blob: Blob | null = null;
    if (m && m.state !== 'inactive') {
      blob = await new Promise<Blob | null>((res) => {
        m.onstop = () => res(chunks.current.length ? new Blob(chunks.current, { type: m.mimeType || 'audio/webm' }) : null);
        m.stop();
      });
    }
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    mr.current = null;
    if (sr.current) {
      sr.current.stop();
      await Promise.race([srEnded.current, new Promise((r) => setTimeout(r, 1500))]);
      sr.current = null;
    }
    onDone(blob && blob.size > 1200 ? blob : null, srText.current);
  };

  const [redo, keep] = pick2(REDO, lang);

  return (
    <section className={cx('face-half', side)} aria-label={side === 'top' ? '对面的人' : '我这边'} lang={lang}>
      <header className="face-h">
        <label className="face-lang">
          <span className="face-name">{name || langNat(lang)}</span>
          <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label={`${name || '这一边'}说的语言`}>
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {langNat(l)}
              </option>
            ))}
          </select>
        </label>
        <Switch on={hints} onChange={setHints} title={pick(HINTS, lang)} />
      </header>

      <div className="face-body" aria-live="polite">
        {rec ? (
          <p className="face-heard">{heard || '…'}</p>
        ) : !last ? (
          <p className="face-idle">{pick(IDLE, lang)}</p>
        ) : mine ? (
          <div className="face-mine">
            <span className="face-cap">{pick(SAID, lang)}</span>
            <p className="face-src">{last.source || '…'}</p>
            {last.status === 'error' && <p className="face-err">{last.error}</p>}
            {hints && last.warn && <p className="face-warn-note">{last.warn}</p>}
            {hints && last.translation && (
              <p className="face-back" lang={last.tgtLang}>
                → {last.translation}
              </p>
            )}
          </div>
        ) : last.status === 'error' ? (
          <p className="face-idle">{pick(WAIT, lang)}</p>
        ) : (
          <p className={cx('face-tr', last.status !== 'done' && 'streaming')} lang={last.tgtLang}>
            {last.translation || (last.status === 'thinking' ? '…' : '')}
          </p>
        )}
      </div>

      {flash && (
        <div className="face-flash" role="alert">
          <Icon n="alert" />
          <span className="face-flash-t">{flash}</span>
          <span className="face-flash-a">
            <button className="btn sm sec" onClick={onRedo}>
              {redo}
            </button>
            <button className="btn sm ghost" onClick={onKeep}>
              {keep}
            </button>
          </span>
        </div>
      )}

      <div className="face-foot">
        <button
          className={cx('face-talk', rec && 'rec')}
          disabled={blocked}
          onPointerDown={start}
          onPointerUp={stop}
          onPointerCancel={stop}
          onContextMenu={(e) => e.preventDefault()}
          aria-label={pick(HOLD, lang)}
        >
          <Icon n="mic" />
          <span>{rec ? pick(RELEASE, lang) : pick(HOLD, lang)}</span>
        </button>
        <small className="face-to">
          → {langNat(otherLang)} · {langZh(otherLang)}
        </small>
      </div>
    </section>
  );
}
