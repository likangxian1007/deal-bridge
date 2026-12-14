// The dock: composer + pre-send check + voice. Sending never waits on 言外 longer than it has to,
// and never fails because 言外 failed.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Conversation, PrecheckResult, User, VoiceInfo } from '../lib/types';
import { useStore, sendMessage, sendTyping, isLocal, toast } from '../lib/store';
import { useUI, setDraft, setUI, getUI } from '../lib/ui';
import { api, logEvent } from '../lib/api';
import { armFlight } from '../lib/flight';
import { M, SP } from '../lib/motion';
import { cx, langNat } from '../lib/lex';
import { startCheck, peek, abortOthers, risky, type CheckState } from './precheck';
import { CheckCard, type CheckChoice } from './CheckCard';
import { HoldToTalk, type VoiceResult } from '../voice/HoldToTalk';
import { features } from '../chat/MessageRow';
import { Icon, Seal } from '../ui/Icon';

const DEBOUNCE = 800;
/** how long a send waits for an in-flight check before going out unchecked */
const SEND_WAIT = 6000;

interface Pending {
  voice?: { info: VoiceInfo; blob: Blob | null; raw: string };
}

export function Composer({ conv }: { conv: Conversation }) {
  const meId = useStore((s) => s.meId)!;
  const users = useStore((s) => s.users);
  const conn = useStore((s) => s.conn);
  const draft = useUI((u) => u.drafts[conv.id] ?? '');
  const replyId = useUI((u) => u.replyTo[conv.id]);
  const fillTick = useUI((u) => u.fillTick);
  const reply = useStore((s) => (replyId ? s.messages[conv.id]?.find((m) => m.id === replyId) : undefined));
  const full = features(conv);
  const doCheck = full && conv.settings.precheck;
  const recipients = conv.memberIds.filter((id) => id !== meId).map((id) => users[id]).filter(Boolean) as User[];

  const [check, setCheck] = useState<CheckState>({ s: 'idle' });
  const [card, setCard] = useState<{ r: PrecheckResult; mode: 'check' | 'preview' } | null>(null);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [glow, setGlow] = useState(false);
  const pending = useRef<Pending>({});
  const ta = useRef<HTMLTextAreaElement>(null);
  const floatRef = useRef<HTMLDivElement>(null);
  const [floatEl, setFloatEl] = useState<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const shownAt = useRef<{ draft: string; r: PrecheckResult } | null>(null);
  const editedFrom = useRef<{ draft: string; r: PrecheckResult } | null>(null);
  const composer = useRef<HTMLDivElement>(null);

  // reset per conversation
  useEffect(() => {
    setCheck({ s: 'idle' });
    setCard(null);
    setNote(null);
    pending.current = {};
    editedFrom.current = null;
  }, [conv.id, meId]);

  // autosize
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(168, el.scrollHeight) + 'px';
  }, [draft]);

  // 言外 filled the draft (hint / ask): focus and glow once
  const lastFill = useRef(fillTick);
  useEffect(() => {
    if (fillTick === lastFill.current) return;
    lastFill.current = fillTick;
    if (getUI().convId !== conv.id) return;
    ta.current?.focus();
    const el = ta.current;
    if (el) el.selectionStart = el.selectionEnd = el.value.length;
    setGlow(false);
    requestAnimationFrame(() => setGlow(true));
  }, [fillTick, conv.id]);

  // debounced pre-check while typing
  useEffect(() => {
    const d = draft.trim();
    if (!doCheck || !d || card) {
      if (!d) setCheck({ s: 'idle' });
      return;
    }
    const cached = peek(conv.id, meId, d);
    if (cached?.r) {
      setCheck({ s: 'done', draft: d, r: cached.r });
      return;
    }
    setCheck((c) => (c.s === 'done' && c.draft === d ? c : { s: 'idle' }));
    const h = window.setTimeout(() => {
      abortOthers(conv.id, meId, d);
      const e = startCheck(conv.id, meId, d);
      setCheck({ s: 'checking', draft: d });
      e.p.then(
        (r) => setCheck((c) => (c.s === 'checking' && c.draft === d ? { s: 'done', draft: d, r } : c)),
        () => setCheck((c) => (c.s === 'checking' && c.draft === d ? e.err ?? { s: 'failed', draft: d, why: 'error' } : c)),
      );
    }, DEBOUNCE);
    return () => clearTimeout(h);
  }, [draft, doCheck, conv.id, meId, card]);

  // card motion
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (card && el) M(el).set({ y: 26, o: 0, s: 0.97 }).to({ y: 0, o: 1, s: 1 }, SP.card);
  }, [card]);
  const closeCard = (then?: () => void) => {
    const el = cardRef.current;
    if (!el) {
      setCard(null);
      then?.();
      return;
    }
    M(el).to({ y: 18, o: 0, s: 0.98 }, SP.close, () => {
      setCard(null);
      then?.();
    });
  };

  // ------------------------------------------------ send
  const doSend = useCallback(
    (text: string, extra: { aiAssisted?: boolean; evalData?: Record<string, unknown> } = {}) => {
      const t = text.trim();
      if (!t) return;
      const from = composer.current?.getBoundingClientRect();
      const v = pending.current.voice;
      const inp = {
        convId: conv.id,
        text: t,
        replyTo: replyId,
        senderNote: note?.trim() || undefined,
        aiAssisted: extra.aiAssisted,
        sentVia: (v ? 'voice' : 'typed') as 'voice' | 'typed',
        voice: v ? { ...v.info, cleanedText: t } : undefined,
      };
      const go = (audioUrl?: string) => {
        const cid = sendMessage({ ...inp, voice: inp.voice ? { ...inp.voice, audioUrl } : undefined });
        if (from) armFlight(cid, from, t);
        if (v) logEvent('voice.sent', { userId: meId, convId: conv.id }, { durationMs: v.info.durationMs, removed: v.info.removedSpans?.length ?? 0, hasAudio: !!audioUrl });
      };
      pending.current = {};
      setDraft(conv.id, '');
      setNote(null);
      setUI((u) => ({ replyTo: { ...u.replyTo, [conv.id]: undefined } }));
      setCheck({ s: 'idle' });
      editedFrom.current = null;
      if (v?.blob) {
        api.upload(meId, conv.id, v.blob).then(
          (r) => go(r.audioUrl),
          () => {
            toast({ text: '原声上传失败，这条先只发文字', tone: 'bad' });
            go();
          },
        );
      } else go();
      ta.current?.focus();
    },
    [conv.id, meId, note, replyId],
  );

  const evalBase = (r: PrecheckResult) => ({
    draft: r.draft,
    risk: r.risk,
    issues: r.issues,
    recipients: [...new Set(r.issues.flatMap((i) => i.affects ?? []))],
    rewrite: r.rewrite,
    backTranslation: r.rewritePreview,
    draftPreview: r.draftPreview,
    meaningCheck: r.meaningCheck,
  });

  const showCard = (r: PrecheckResult) => {
    shownAt.current = { draft: r.draft, r };
    logEvent('presend.shown', { userId: meId, convId: conv.id }, evalBase(r));
    setCard({ r, mode: 'check' });
  };

  const submit = async () => {
    const d = draft.trim();
    if (!d || sending) return;
    if (conn !== 'open') {
      // still queue it: the store marks it failed and offers retry
    }
    // the sender rewrote after "我自己改": the final text is what we record
    const finish = (extra: Parameters<typeof doSend>[1] = {}) => {
      if (editedFrom.current) {
        logEvent('presend.edited', { userId: meId, convId: conv.id }, { ...evalBase(editedFrom.current.r), finalText: d });
        editedFrom.current = null;
      }
      doSend(d, extra);
    };
    if (!doCheck) return finish();
    let r: PrecheckResult | undefined = check.s === 'done' && check.draft === d ? check.r : peek(conv.id, meId, d)?.r;
    if (!r) {
      const e = peek(conv.id, meId, d) ?? startCheck(conv.id, meId, d);
      setSending(true);
      setCheck({ s: 'checking', draft: d });
      try {
        r = await Promise.race([e.p, new Promise<undefined>((res) => setTimeout(() => res(undefined), SEND_WAIT))]);
      } catch {
        r = undefined;
      } finally {
        setSending(false);
      }
      if (!r) {
        // §11: a slow or failed check never blocks the message
        setCheck({ s: 'failed', draft: d, why: e.err?.why ?? 'error' });
        return finish();
      }
      setCheck({ s: 'done', draft: d, r });
    }
    if (risky(r) && !(editedFrom.current && editedFrom.current.draft === d)) return showCard(r);
    finish();
  };

  const choose = (c: CheckChoice) => {
    const r = card?.r;
    if (!r) return;
    if (card?.mode === 'preview') {
      closeCard(() => ta.current?.focus());
      return;
    }
    const base = evalBase(r);
    if (c === 'accept' && r.rewrite) {
      logEvent('presend.accepted', { userId: meId, convId: conv.id }, { ...base, finalText: r.rewrite, newCommitmentsConfirmed: r.meaningCheck?.newCommitments ?? [] });
      editedFrom.current = null;
      closeCard();
      doSend(r.rewrite, { aiAssisted: true });
    } else if (c === 'as_is') {
      logEvent('presend.sent_as_is', { userId: meId, convId: conv.id }, { ...base, finalText: r.draft });
      editedFrom.current = null;
      closeCard();
      doSend(r.draft);
    } else if (c === 'edit') {
      editedFrom.current = { draft: '\u0000', r };
      closeCard(() => {
        ta.current?.focus();
        const el = ta.current;
        if (el) el.selectionStart = el.selectionEnd = el.value.length;
      });
    } else {
      logEvent('presend.cancelled', { userId: meId, convId: conv.id }, base);
      closeCard(() => ta.current?.focus());
    }
  };

  // "我自己改" then the person changes the text: the edited draft skips a second card only if it is now safe
  useEffect(() => {
    if (!editedFrom.current) return;
    const d = draft.trim();
    if (check.s === 'done' && check.draft === d && !risky(check.r)) editedFrom.current = { ...editedFrom.current, draft: d };
  }, [check, draft]);

  const preview = async () => {
    const d = draft.trim();
    if (!d) return;
    const e = peek(conv.id, meId, d) ?? startCheck(conv.id, meId, d);
    setCheck({ s: 'checking', draft: d });
    try {
      const r = await e.p;
      setCheck({ s: 'done', draft: d, r });
      setCard({ r, mode: 'preview' });
    } catch {
      setCheck({ s: 'failed', draft: d, why: e.err?.why ?? 'error' });
      toast({ text: '言外 这会儿没法预览，你仍然可以直接发送', tone: 'bad' });
    }
  };

  const onVoice = (v: VoiceResult) => {
    pending.current.voice = {
      blob: v.audioBlob,
      raw: v.raw,
      info: {
        durationMs: v.durationMs,
        rawTranscript: v.raw,
        cleanedText: v.polished,
        removedSpans: v.removedSpans,
        emotion: v.emotion,
        prosody: v.prosody,
        level: v.level,
      },
    };
    setDraft(conv.id, v.polished);
    requestAnimationFrame(() => ta.current?.focus());
  };

  // ------------------------------------------------ status pill
  const d = draft.trim();
  let status: React.ReactNode = null;
  if (doCheck && d && !card) {
    if (check.s === 'checking' && check.draft === d)
      status = (
        <div className="status-in">
          <Seal />
          <span className="st-t breathe">言外 正在看这句话{recipients.length === 1 ? `在 ${recipients[0].name} 那边` : '在每个人那边'}会怎么读</span>
        </div>
      );
    else if (check.s === 'done' && check.draft === d) {
      if (risky(check.r))
        status = (
          <div className="status-in risk">
            <Icon n="alert" />
            <span className="st-t">{check.r.issues[0]?.problem ?? '这句话可能会被读出别的意思'}</span>
            <button className="btn sm sec" onClick={() => showCard(check.r)}>
              看看
            </button>
          </div>
        );
      else
        status = (
          <div className="status-in ok">
            <Icon n="check" />
            <span className="st-t">已检查</span>
          </div>
        );
    } else if (check.s === 'failed' && check.draft === d && check.why !== 'disabled')
      status = (
        <div className="status-in">
          <Icon n="alert" />
          <span className="st-t">言外 这次没检查成功，不影响发送</span>
        </div>
      );
  }
  const statusRef = useRef<HTMLDivElement>(null);
  const statusKey = status ? (check.s === 'done' ? (risky((check as { r: PrecheckResult }).r) ? 'risk' : 'ok') : check.s) : '';
  useLayoutEffect(() => {
    const el = statusRef.current?.firstElementChild as HTMLElement | null;
    if (el) M(el).set({ y: 8, o: 0, s: 0.96 }).to({ y: 0, o: 1, s: 1 }, SP.card);
  }, [statusKey]);

  const busy = sending || (check.s === 'checking' && check.draft === d);
  const replyAuthor = reply ? users[reply.authorId] : undefined;
  const offline = conn === 'offline' || conn === 'reconnecting' || conn === 'error';

  return (
    <div className="dock">
      <div
        className="float"
        ref={(el) => {
          floatRef.current = el;
          if (el !== floatEl) setFloatEl(el);
        }}
      >
        {card && (
          <div ref={cardRef}>
            <CheckCard r={card.r} mode={card.mode} recipients={recipients} onChoose={choose} onSend={() => closeCard(() => submit())} />
          </div>
        )}
      </div>
      {!card && status && (
        <div className="status" ref={statusRef} aria-live="polite">
          {status}
        </div>
      )}
      {reply && (
        <div className="reply-bar">
          <Icon n="reply" />
          <span>
            回复 <b>{reply.authorId === meId ? '你自己' : replyAuthor?.name}</b>：{reply.authorId === meId ? reply.original.text : reply.renderings[meId]?.text || reply.original.text}
          </span>
          <button className="ib xs" aria-label="取消回复" onClick={() => setUI((u) => ({ replyTo: { ...u.replyTo, [conv.id]: undefined } }))}>
            <Icon n="close" />
          </button>
        </div>
      )}
      {note !== null && (
        <div className="note-bar">
          <Icon n="pin" />
          <input
            autoFocus
            value={note}
            maxLength={200}
            onChange={(e) => setNote(e.target.value)}
            placeholder="附一句说明，比如「这里我是在开玩笑」"
            aria-label="附带说明（所有人可见）"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                ta.current?.focus();
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                setNote(null);
                ta.current?.focus();
              }
            }}
          />
          <span className="pub-tag">全员可见</span>
          <button className="ib xs" aria-label="不附说明" onClick={() => setNote(null)}>
            <Icon n="close" />
          </button>
        </div>
      )}
      <div ref={composer} className={cx('composer', busy && 'busy', glow && 'glow')} onAnimationEnd={() => setGlow(false)}>
        {full && recipients.length > 0 && (
          <button className="ib c-tool" aria-label="发送前先看看对方会读到什么" title="对方会看到什么" onClick={preview} disabled={!d}>
            <Icon n="eye" />
          </button>
        )}
        <button className="ib c-tool" aria-label="附一句说明" title="附一句说明（全员可见）" aria-pressed={note !== null} onClick={() => setNote((n) => (n === null ? '' : null))}>
          <Icon n="pin" />
        </button>
        <div className="c-field">
          <textarea
            ref={ta}
            className="c-ta"
            rows={1}
            value={draft}
            lang={users[meId]?.nativeLang}
            placeholder={
              offline
                ? '连接断开了，正在重连。现在写的会在连上后发出'
                : recipients.length === 1
                  ? `给 ${recipients[0].name} 写点什么（TA 会读到${langNat(recipients[0].nativeLang)}）`
                  : '用你最顺手的语言说。每个人都会读到自己语言的版本'
            }
            aria-label="写消息"
            onChange={(e) => {
              setDraft(conv.id, e.target.value);
              if (!e.target.value) pending.current = {};
              sendTyping(conv.id);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
              if (e.key === 'Escape' && replyId) setUI((u) => ({ replyTo: { ...u.replyTo, [conv.id]: undefined } }));
            }}
          />
        </div>
        <HoldToTalk convId={conv.id} userId={meId} onResult={onVoice} floatEl={floatEl} disabled={!!card} />
        <button className="send" onClick={submit} disabled={!d || sending} data-empty={!d} aria-label={busy ? '言外 检查中，点一下仍会发送' : '发送'}>
          <Icon n="send" />
        </button>
      </div>
    </div>
  );
}

export const _local = isLocal;
