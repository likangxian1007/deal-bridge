// Hold to talk → transcribe (server ASR or the browser's SpeechRecognition) → 言外 tidies the words →
// 整理前 / 整理后 diff where every removed piece can be put back → the text goes into the composer
// (and still goes through the pre-send check). Nothing is sent from here.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { PolishLevel, Prosody, RemovedSpan } from '../lib/types';
import { api, logEvent, ApiError } from '../lib/api';
import { getState } from '../lib/store';
import { bcp47, cx } from '../lib/lex';
import { M, SP, reduced } from '../lib/motion';
import { Icon, Seal } from '../ui/Icon';
import { Seg } from '../ui/Seg';

export interface VoiceResult {
  raw: string;
  polished: string;
  removed: { text: string; reason?: string }[];
  removedSpans: RemovedSpan[];
  audioBlob: Blob | null;
  durationMs: number;
  style?: string;
  emotion?: string;
  prosody?: Prosody;
  level?: PolishLevel;
}

type Stage =
  | { k: 'idle' }
  | { k: 'rec'; t0: number; armed: boolean }
  | { k: 'busy'; what: string }
  | { k: 'review' }
  | { k: 'error'; msg: string };

const REASON: Record<RemovedSpan['reason'], string> = { filler: '口癖', 'false-start': '说错重来', repeat: '重复', other: '整理' };
const MAX_MS = 60_000;

type SR = {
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
const SRCtor = (): (new () => SR) | null => (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;

/** Insert restored removed spans back into the polished text, anchored on the raw context before them. */
function rebuild(raw: string, polished: string, spans: RemovedSpan[], restored: Set<number>): string {
  if (!restored.size) return polished;
  let out = polished;
  [...restored]
    .sort((a, b) => spans[a].start - spans[b].start)
    .forEach((i) => {
      const s = spans[i];
      let at = -1;
      for (let n = Math.min(8, s.start); n >= 2 && at < 0; n--) {
        const ctx = raw.slice(s.start - n, s.start).trim();
        if (ctx.length >= 2) {
          const j = out.indexOf(ctx);
          if (j >= 0) at = j + ctx.length;
        }
      }
      if (at < 0) at = s.start === 0 ? 0 : Math.round((s.start / Math.max(1, raw.length)) * out.length);
      out = out.slice(0, at) + s.text + out.slice(at);
    });
  return out;
}

export function HoldToTalk({
  convId,
  userId,
  onResult,
  floatEl,
  disabled,
}: {
  convId: string;
  userId: string;
  onResult: (r: VoiceResult) => void;
  floatEl: HTMLElement | null;
  disabled?: boolean;
}) {
  const [stage, setStage] = useState<Stage>({ k: 'idle' });
  const [heard, setHeard] = useState({ final: '', interim: '' });
  const [res, setRes] = useState<{ raw: string; polished: string; spans: RemovedSpan[]; removed: { text: string; reason?: string }[]; notes?: string } | null>(null);
  const [restored, setRestored] = useState<Set<number>>(new Set());
  const [level, setLevel] = useState<PolishLevel>('smooth');
  const [edit, setEdit] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const sr = useRef<SR | null>(null);
  const srDone = useRef<Promise<void>>(Promise.resolve());
  const finalText = useRef('');
  const blob = useRef<Blob | null>(null);
  const dur = useRef(0);
  const meta = useRef<{ emotion?: string; prosody?: Prosody }>({});
  const ac = useRef<AudioContext | null>(null);
  const bars = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const startY = useRef(0);
  const card = useRef<HTMLDivElement>(null);
  const holding = stage.k === 'rec';
  const caps = getState().voice;
  const me = getState().users[userId];

  const cleanup = () => {
    cancelAnimationFrame(raf.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    ac.current?.close().catch(() => {});
    ac.current = null;
  };
  useEffect(() => () => {
    cleanup();
    sr.current?.abort();
  }, []);
  useEffect(() => {
    if (stage.k !== 'rec') return;
    const h = window.setInterval(() => {
      const t = Date.now() - stage.t0;
      setElapsed(t);
      if (t > MAX_MS) stop(false);
    }, 200);
    return () => clearInterval(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage.k]);

  // card motion: rises from the composer, leaves downward
  const shown = stage.k !== 'idle';
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    if (shown) setMounted(true);
  }, [shown]);
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    if (shown) {
      if (M(el).st.o < 0.99 || !el.dataset.in) {
        el.dataset.in = '1';
        M(el).set({ y: 22, o: 0, s: 0.98 }).to({ y: 0, o: 1, s: 1 }, SP.card);
      }
    } else M(el).to({ y: 16, o: 0, s: 0.98 }, SP.close, () => setMounted(false));
  }, [shown, mounted]);

  const start = async () => {
    if (disabled || stage.k === 'rec' || stage.k === 'busy') return;
    setRes(null);
    setRestored(new Set());
    setEdit(null);
    setHeard({ final: '', interim: '' });
    finalText.current = '';
    blob.current = null;
    meta.current = {};
    const t0 = Date.now();
    setElapsed(0);
    setStage({ k: 'rec', t0, armed: false });
    let ms: MediaStream;
    try {
      ms = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e: any) {
      setStage({ k: 'error', msg: e?.name === 'NotAllowedError' ? '没有麦克风权限。在浏览器地址栏旁允许麦克风后再试。' : '找不到可用的麦克风。' });
      return;
    }
    stream.current = ms;
    // level meter
    try {
      const ctx = new AudioContext();
      ac.current = ctx;
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      ctx.createMediaStreamSource(ms).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const draw = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += (v - 128) ** 2;
        const rms = Math.sqrt(sum / buf.length) / 128;
        const kids = bars.current?.children;
        if (kids && !reduced()) {
          const n = kids.length;
          for (let i = 0; i < n; i++) {
            const shape = 0.35 + 0.65 * Math.sin((Math.PI * (i + 0.5)) / n);
            const jitter = 0.75 + 0.5 * Math.abs(Math.sin(performance.now() / 160 + i * 1.7));
            (kids[i] as HTMLElement).style.transform = `scaleY(${Math.max(0.08, Math.min(1, rms * 5.5 * shape * jitter)).toFixed(3)})`;
          }
        }
        raf.current = requestAnimationFrame(draw);
      };
      draw();
    } catch {
      /* meter is decoration only */
    }
    chunks.current = [];
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m));
    try {
      const mr = new MediaRecorder(ms, mime ? { mimeType: mime } : undefined);
      mr.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      mr.start(250);
      rec.current = mr;
    } catch {
      rec.current = null;
    }
    if (caps?.asr !== 'server') {
      const C = SRCtor();
      if (C) {
        const r = new C();
        r.lang = bcp47(me?.nativeLang);
        r.continuous = true;
        r.interimResults = true;
        r.onresult = (e) => {
          let fin = '',
            int = '';
          for (let i = 0; i < e.results.length; i++) {
            const x = e.results[i];
            if (x.isFinal) fin += x[0].transcript;
            else int += x[0].transcript;
          }
          finalText.current = fin;
          setHeard({ final: fin, interim: int });
        };
        srDone.current = new Promise((res) => {
          r.onend = () => res();
          r.onerror = () => res();
        });
        try {
          r.start();
          sr.current = r;
        } catch {
          sr.current = null;
        }
      }
    }
  };

  const stopRecorder = () =>
    new Promise<Blob | null>((res) => {
      const mr = rec.current;
      rec.current = null;
      if (!mr || mr.state === 'inactive') return res(chunks.current.length ? new Blob(chunks.current, { type: chunks.current[0].type }) : null);
      mr.onstop = () => res(chunks.current.length ? new Blob(chunks.current, { type: mr.mimeType || 'audio/webm' }) : null);
      mr.stop();
    });

  const polish = async (raw: string, lv: PolishLevel) => {
    if (lv === 'raw') {
      setRes({ raw, polished: raw, spans: [], removed: [] });
      setStage({ k: 'review' });
      return;
    }
    setStage({ k: 'busy', what: '言外 正在整理：去掉口癖和说错重来的部分' });
    try {
      const p = await api.polish({ convId, userId, raw, level: lv, emotion: meta.current.emotion, prosody: meta.current.prosody });
      setRes({ raw, polished: p.text || raw, spans: p.removedSpans ?? [], removed: p.removed ?? [], notes: p.notes });
    } catch (e) {
      // §11: polishing failing never loses what you said
      setRes({ raw, polished: raw, spans: [], removed: [], notes: e instanceof ApiError && e.status !== 0 ? '这次没整理成功，先给你原话' : '连不上 言外，先给你原话' });
    }
    setRestored(new Set());
    setEdit(null);
    setStage({ k: 'review' });
  };

  const stop = async (cancel: boolean) => {
    if (stage.k !== 'rec') return;
    const t = Date.now() - stage.t0;
    sr.current?.stop();
    const b = await stopRecorder();
    cleanup();
    if (cancel || t < 450) {
      sr.current?.abort();
      sr.current = null;
      setStage({ k: 'idle' });
      return;
    }
    dur.current = t;
    blob.current = b;
    logEvent('voice.recorded', { userId, convId }, { durationMs: t, asr: caps?.asr ?? 'browser' });
    let raw = '';
    if (caps?.asr === 'server' && b) {
      setStage({ k: 'busy', what: '正在转写' });
      try {
        const tr = await api.transcribe(userId, convId, b);
        raw = tr.text;
        meta.current = { emotion: tr.emotion, prosody: tr.prosody };
      } catch {
        raw = '';
      }
    } else {
      setStage({ k: 'busy', what: '正在收尾转写' });
      await Promise.race([srDone.current, new Promise((r) => setTimeout(r, 1500))]);
      raw = (finalText.current || heard.interim || heard.final).trim();
      sr.current = null;
    }
    if (!raw.trim()) {
      setStage({
        k: 'error',
        msg: !SRCtor() && caps?.asr !== 'server' ? '这个浏览器不支持语音转写。请用 Chrome 或 Edge，或者直接打字。' : '没听清你说了什么。离麦克风近一点，再按住说一次？',
      });
      return;
    }
    await polish(raw, level);
  };

  // pointer & keyboard: press = record, release = stop, slide up = cancel
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    startY.current = e.clientY;
    start();
  };
  const move = (e: React.PointerEvent) => {
    if (stage.k !== 'rec') return;
    const armed = startY.current - e.clientY > 70;
    if (armed !== stage.armed) setStage({ ...stage, armed });
  };
  const up = () => stage.k === 'rec' && stop(stage.armed);
  const keyDown = (e: React.KeyboardEvent) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      start();
    }
    if (e.key === 'Escape' && stage.k === 'rec') stop(true);
  };
  const keyUp = (e: React.KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      stop(false);
    }
  };

  const restore = (i: number) => {
    if (!res) return;
    const n = new Set(restored);
    if (n.has(i)) n.delete(i);
    else {
      n.add(i);
      logEvent('voice.restored_removed_span', { userId, convId }, { text: res.spans[i].text, reason: res.spans[i].reason });
    }
    setRestored(n);
    setEdit(null);
  };
  const finalTextOf = () => (res ? edit ?? rebuild(res.raw, res.polished, res.spans, restored) : '');
  const use = () => {
    if (!res) return;
    const kept = res.spans.filter((_, i) => !restored.has(i));
    onResult({
      raw: res.raw,
      polished: finalTextOf(),
      removed: kept.map((s) => ({ text: s.text, reason: s.reason })),
      removedSpans: kept,
      audioBlob: blob.current,
      durationMs: dur.current,
      emotion: meta.current.emotion,
      prosody: meta.current.prosody,
      level,
    });
    setStage({ k: 'idle' });
  };

  let cardBody: ReactNode = null;
  if (stage.k === 'rec')
    cardBody = (
      <>
        <div className="rec-h">
          <span className="rec-dot" aria-hidden="true" />
          <b>正在听</b>
          <span className="rec-time">{Math.floor(elapsed / 1000)}″ / 60″</span>
          <span className="sp" />
          <span className="priv-tag">{caps?.asr === 'server' ? '松手后转写' : `按${me?.nativeLang === 'zh' ? '中文' : '你的母语'}识别，混着说也行`}</span>
        </div>
        <div className="rec-tx" aria-live="polite">
          {heard.final}
          <span className="interim">{heard.interim}</span>
          {!heard.final && !heard.interim && <span className="interim">说吧，嗯啊、说错重来都没关系，言外 会帮你整理</span>}
        </div>
        <div className="rec-wave" ref={bars} aria-hidden="true">
          {Array.from({ length: 36 }, (_, i) => (
            <i key={i} />
          ))}
        </div>
        <div className="rec-hint">
          <span>{stage.armed ? '松开手指：取消这段录音' : '松开：结束并整理'}</span>
          <span>上滑取消 · Esc 取消</span>
        </div>
      </>
    );
  else if (stage.k === 'busy')
    cardBody = (
      <div className="rec-h" style={{ padding: '16px' }}>
        <Seal />
        <span className="breathe">{stage.what}</span>
      </div>
    );
  else if (stage.k === 'error')
    cardBody = (
      <>
        <div className="rec-h">
          <Icon n="alert" />
          <b>{stage.msg}</b>
        </div>
        <div className="rv-a">
          <span className="sp" />
          <button className="btn sm ghost" onClick={() => setStage({ k: 'idle' })}>
            关闭
          </button>
        </div>
      </>
    );
  else if (stage.k === 'review' && res) {
    const out: ReactNode[] = [];
    let p = 0;
    res.spans
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => s.start >= 0 && s.end <= res.raw.length && s.end > s.start)
      .sort((a, b) => a.s.start - b.s.start)
      .forEach(({ s, i }) => {
        if (s.start < p) return;
        out.push(res.raw.slice(p, s.start));
        const back = restored.has(i);
        out.push(
          <button
            key={i}
            type="button"
            className={cx('tk', back ? 'back' : 'del')}
            onClick={() => restore(i)}
            title={back ? '点一下重新删掉' : `${REASON[s.reason]} · 点一下放回去`}
            aria-label={back ? `已放回「${s.text}」，点一下重新删掉` : `被删掉的${REASON[s.reason]}「${s.text}」，点一下放回去`}
          >
            {res.raw.slice(s.start, s.end)}
            {!back && <sup>{REASON[s.reason]}</sup>}
          </button>,
        );
        p = s.end;
      });
    out.push(res.raw.slice(p));
    const counts = res.spans.reduce<Record<string, number>>((a, s) => ((a[s.reason] = (a[s.reason] ?? 0) + 1), a), {});
    cardBody = (
      <>
        <div className="rec-h">
          <Seal />
          <b>整理前 → 整理后</b>
          <span className="sp" />
          <Seg
            label="整理程度"
            value={level}
            onChange={(v) => {
              setLevel(v as PolishLevel);
              polish(res.raw, v as PolishLevel);
            }}
            options={[
              { v: 'raw', label: '原话' },
              { v: 'smooth', label: '顺一顺' },
              { v: 'concise', label: '精简' },
            ]}
          />
        </div>
        {res.spans.length > 0 && (
          <div className="rv-sum">
            {Object.entries(counts).map(([k, n]) => (
              <span key={k}>
                去掉{REASON[k as RemovedSpan['reason']]}
                <b>{n}</b>
              </span>
            ))}
            <span>点划掉的部分可以放回去</span>
          </div>
        )}
        <div className="lbl" style={{ padding: '0 16px 4px' }}>
          你说的
        </div>
        <div className="rv-diff" lang={me?.nativeLang}>
          {out}
        </div>
        <div className="lbl" style={{ padding: '0 16px 0' }}>
          放进输入框的文字（还可以改，发送前言外照常检查）
        </div>
        <textarea className="inp rv-edit" rows={2} value={finalTextOf()} onChange={(e) => setEdit(e.target.value)} lang={me?.nativeLang} aria-label="整理后的文字" />
        {res.notes && (
          <p className="rv-note">
            <Seal />
            <span>{res.notes}</span>
          </p>
        )}
        <div className="rv-a">
          <button className="btn sm ghost" onClick={() => setStage({ k: 'idle' })}>
            不要了
          </button>
          <span className="sp" />
          <span className="priv-tag">
            <Icon n="wave" />
            原声会一起发出，对方可以切换听
          </span>
          <button className="btn sm pri" onClick={use} disabled={!finalTextOf().trim()} data-autofocus>
            放进输入框
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        className={cx('ib c-tool mic', holding && 'holding')}
        aria-label="按住说话（空格键也可以按住）"
        title="按住说话"
        aria-pressed={holding}
        disabled={disabled}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => stop(true)}
        onKeyDown={keyDown}
        onKeyUp={keyUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        <Icon n="mic" />
      </button>
      {floatEl &&
        (shown || mounted) &&
        createPortal(
          <div ref={card} className={cx('card rec', stage.k === 'rec' && stage.armed && 'armed')} role="dialog" aria-label="按住说话">
            {cardBody}
          </div>,
          floatEl,
        )}
    </>
  );
}
