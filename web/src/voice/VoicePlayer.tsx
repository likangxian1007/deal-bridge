// Voice message playback. Receivers hear their own language by default (server TTS when available,
// else the browser's speechSynthesis), and can switch to the sender's original recording.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Message, Rendering, User } from '../lib/types';
import { bcp47, cx, langNat } from '../lib/lex';
import { logEvent } from '../lib/api';
import { Icon } from '../ui/Icon';
import { Seg } from '../ui/Seg';

function seedRand(s: string) {
  let h = 7;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return () => {
    h = (h * 1103515245 + 12345) & 0x7fffffff;
    return h / 0x7fffffff;
  };
}
function bars(id: string, n = 34) {
  const r = seedRand(id);
  return Array.from({ length: n }, (_, i) => {
    const env = Math.sin((Math.PI * (i + 0.5)) / n) * 0.55 + 0.45;
    return Math.max(0.14, Math.min(1, env * (0.35 + r() * 0.75)));
  });
}
const fmt = (ms?: number) => {
  if (!ms || !isFinite(ms)) return '0:00';
  const s = Math.max(1, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// one voice at a time across the whole app
let stopCurrent: (() => void) | null = null;

export function VoicePlayer({ m, r, own, viewer, author }: { m: Message; r?: Rendering; own: boolean; viewer: string; author?: User }) {
  const [src, setSrc] = useState<'tr' | 'orig'>(own || !r?.text || r.status === 'same-lang' ? 'orig' : 'tr');
  const [playing, setPlaying] = useState(false);
  const [prog, setProg] = useState(0);
  const audio = useRef<HTMLAudioElement | null>(null);
  const raf = useRef(0);
  const wb = useMemo(() => bars(m.id), [m.id]);
  const canTr = !own && !!r?.text && r.status !== 'same-lang';
  const origUrl = m.voice?.audioUrl;
  const trUrl = r?.tts?.audioUrl;
  const dur = m.voice?.durationMs;

  const stop = () => {
    cancelAnimationFrame(raf.current);
    audio.current?.pause();
    audio.current = null;
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    setPlaying(false);
    setProg(0);
  };
  useEffect(() => () => stop(), []);

  const play = () => {
    if (playing) {
      stop();
      return;
    }
    stopCurrent?.();
    stopCurrent = stop;
    logEvent('tts.played', { userId: viewer, convId: m.convId, messageId: m.id }, { source: src === 'tr' ? (trUrl ? 'server-tts' : 'browser-tts') : 'original' });
    const url = src === 'orig' ? origUrl : trUrl;
    if (url) {
      const a = new Audio(url);
      audio.current = a;
      const tick = () => {
        if (a.duration) setProg(a.currentTime / a.duration);
        raf.current = requestAnimationFrame(tick);
      };
      a.onended = stop;
      a.onerror = stop;
      a.play().then(() => {
        setPlaying(true);
        raf.current = requestAnimationFrame(tick);
      }, stop);
      return;
    }
    // no server audio: speak the rendering (or the original text) with the browser voice
    if (typeof speechSynthesis === 'undefined') return;
    const text = src === 'tr' ? r?.text ?? '' : m.original.text;
    const lang = src === 'tr' ? r?.lang : m.original.lang;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = bcp47(lang);
    const v = speechSynthesis.getVoices().find((x) => x.lang.toLowerCase().startsWith(u.lang.slice(0, 2).toLowerCase()));
    if (v) u.voice = v;
    u.rate = 1;
    u.onboundary = (e) => setProg(Math.min(1, (e.charIndex + (e.charLength || 1)) / Math.max(1, text.length)));
    u.onend = stop;
    u.onerror = stop;
    setPlaying(true);
    speechSynthesis.speak(u);
  };

  const label = own
    ? m.voice?.rawTranscript && m.voice.rawTranscript !== m.original.text
      ? '你的原声 · 文字已整理'
      : '你的原声'
    : src === 'tr'
      ? trUrl
        ? r?.tts?.voicePreserved
          ? `${langNat(r?.lang)} 语音 · 保留了 ${author?.name ?? '对方'} 的音色`
          : `${langNat(r?.lang)} 语音 · 未保留音色`
        : `${langNat(r?.lang)} 朗读 · 浏览器通用音色，未保留音色`
      : origUrl
        ? `${author?.name ?? '对方'} 的原声`
        : '原声录音不可用，朗读原文';

  return (
    <>
      <div className="vp">
        <button className="play" onClick={play} aria-label={playing ? '停止播放' : '播放语音'}>
          <Icon n={playing ? 'stop' : 'play'} />
        </button>
        <div className="wave" aria-hidden="true">
          <div className="wb">
            {wb.map((h, i) => (
              <i key={i} style={{ ['--h' as string]: h }} />
            ))}
          </div>
          <div className="wb fill" style={{ clipPath: `inset(0 ${(100 - prog * 100).toFixed(1)}% 0 0)` }}>
            {wb.map((h, i) => (
              <i key={i} style={{ ['--h' as string]: h }} />
            ))}
          </div>
        </div>
        <span className="dur">{fmt(dur)}</span>
      </div>
      <div className="vsrc">
        <span className={cx('vtag')}>
          <Icon n="wave" />
          {label}
        </span>
        {canTr && (
          <Seg
            label="听译音还是原声"
            value={src}
            options={[
              { v: 'tr', label: '译音' },
              { v: 'orig', label: '原声' },
            ]}
            onChange={(v) => {
              stop();
              setSrc(v as 'tr' | 'orig');
              if (v === 'orig') logEvent('tts.switched_to_original', { userId: viewer, convId: m.convId, messageId: m.id });
            }}
          />
        )}
      </div>
    </>
  );
}
