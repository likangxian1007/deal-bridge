// 页边: everything 言外 has privately noted for you in this conversation, and the 问言外 thread.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Conversation, Insight, Message } from '../lib/types';
import { useStore, putInsight, toast } from '../lib/store';
import { api, ApiError } from '../lib/api';
import { setUI, fillDraft, useUI } from '../lib/ui';
import { ANNOTATION_LABEL, KIND_GLYPH, hhmm, cx } from '../lib/lex';
import { M, SP } from '../lib/motion';
import { features } from '../chat/MessageRow';
import { Icon, Seal } from '../ui/Icon';
import { Avatar } from '../ui/Avatar';

export function Margin({ conv }: { conv: Conversation }) {
  const view = useUI((u) => u.panelView);
  if (!features(conv))
    return (
      <div className="empty-b">
        <b>这个会话只做逐句翻译</b>
        <p>实验条件 {conv.settings.condition}：不显示批注、不做发送前检查，也不能问言外。可以在「设置」里切换。</p>
      </div>
    );
  if (view?.type === 'ask') return <Ask conv={conv} messageId={view.messageId} />;
  return <Index conv={conv} />;
}

function Index({ conv }: { conv: Conversation }) {
  const meId = useStore((s) => s.meId)!;
  const msgs = useStore((s) => s.messages[conv.id]) ?? [];
  const insights = useStore((s) => s.insights);
  const users = useStore((s) => s.users);
  const notes = useMemo(() => {
    const out: { m: Message; a: Message['renderings'][string]['annotations'][number] }[] = [];
    for (const m of msgs as Message[]) {
      if (m.authorId === meId) continue;
      for (const a of m.renderings[meId]?.annotations ?? []) out.push({ m, a });
    }
    return out.reverse();
  }, [msgs, meId]);
  const mine = Object.values(insights)
    .filter((i) => i.convId === conv.id && i.userId === meId)
    .sort((a, b) => b.createdAt - a.createdAt);
  const hints = mine.filter((i) => i.kind === 'misunderstanding' && i.status !== 'dismissed');
  const asks = mine.filter((i) => i.kind === 'ask');
  return (
    <>
      <div className="p-intro">
        <Seal size="md" />
        <div>
          <b>页边</b>
          <p>
            <Icon n="eyeOff" /> 言外 只写给你的批注都在这里。别人看不到，除非你主动分享。
          </p>
        </div>
      </div>
      <button className="btn sec block" style={{ marginTop: 12 }} onClick={() => setUI({ panelView: { type: 'ask' } })}>
        <Icon n="ask" />
        问言外一个问题
      </button>
      {hints.length > 0 && (
        <>
          <div className="p-h">
            可能的误会 <b>{hints.length}</b>
          </div>
          <div className="idx">
            {hints.map((h) => (
              <button key={h.id} className="idx-i hintx" onClick={() => h.messageId && setUI({ flash: { kind: 'message', id: h.messageId, at: Date.now() } })}>
                <span className="idx-g">意</span>
                <span className="idx-t">
                  <b>{h.answer}</b>
                  <small>{h.status === 'inserted' ? '已填入澄清' : '在对话里，点一下跳过去'}</small>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      <div className="p-h">
        批注 <b>{notes.length}</b>
        <span>点一下回到原句</span>
      </div>
      {notes.length === 0 ? (
        <div className="empty-s">还没有批注。别人话里有称呼和敬语、行业术语、委婉的拒绝或者网络用语的时候，言外会按你的语言水平在那句话下面画线。</div>
      ) : (
        <div className="idx">
          {notes.map(({ m, a }) => (
            <button
              key={m.id + a.id}
              className={cx('idx-i', 'k-' + a.kind)}
              onClick={() => setUI({ flash: { kind: 'message', id: m.id, at: Date.now(), ann: a.id } as never })}
            >
              <span className="idx-g">{KIND_GLYPH[a.kind]}</span>
              <span className="idx-t">
                <b>{a.source || a.anchor}</b>
                <small>{a.explanation.short}</small>
              </span>
              <span className="idx-m">
                <Avatar u={users[m.authorId]} size="xs" />
                <em>{ANNOTATION_LABEL[a.kind]}</em>
              </span>
            </button>
          ))}
        </div>
      )}
      {asks.length > 0 && (
        <>
          <div className="p-h">
            问过言外 <b>{asks.length}</b>
          </div>
          <div className="idx">
            {asks.map((q) => (
              <button key={q.id} className="idx-i" onClick={() => setUI({ panelView: { type: 'ask', messageId: q.messageId } })}>
                <span className="idx-g">问</span>
                <span className="idx-t">
                  <b>{q.question}</b>
                  <small>{q.status === 'pending' ? '言外 还在想' : q.status === 'error' ? '没答上来' : q.answer}</small>
                </span>
                <span className="idx-m">{hhmm(q.createdAt)}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

const QUICK = ['这句话到底什么意思？', '对方是不是不高兴了？', '我该怎么回比较好？', '这里有没有我没读出来的言外之意？'];

function Ask({ conv, messageId }: { conv: Conversation; messageId?: string }) {
  const meId = useStore((s) => s.meId)!;
  const users = useStore((s) => s.users);
  const msg = useStore((s) => (messageId ? (s.messages[conv.id]?.find((m) => m.id === messageId) as Message | undefined) : undefined));
  const insights = useStore((s) => s.insights);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const inp = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const thread = Object.values(insights)
    .filter((i) => i.kind === 'ask' && i.convId === conv.id && i.userId === meId && (messageId ? i.messageId === messageId : !i.messageId))
    .sort((a, b) => a.createdAt - b.createdAt);
  const author = msg ? users[msg.authorId] : undefined;
  useEffect(() => {
    inp.current?.focus({ preventScroll: true });
  }, [messageId]);
  const lastKey = thread.map((t) => t.id + t.status).join();
  useLayoutEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [lastKey]);
  const ask = async (question: string) => {
    const t = question.trim();
    if (!t || busy) return;
    setBusy(true);
    setQ('');
    try {
      putInsight(await api.ask({ convId: conv.id, userId: meId, question: t, messageId }));
    } catch (e) {
      setQ(t);
      toast({ text: e instanceof ApiError && e.status === 403 ? '这个会话关闭了问言外' : '没问出去，检查一下网络再试', tone: 'bad' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button className="p-back" onClick={() => setUI({ panelView: null })}>
        <Icon n="chevL" />
        页边
      </button>
      <div className="slip-h" style={{ marginBottom: 2 }}>
        <Seal />
        问言外
        <span className="sp" />
        <span className="priv-tag">
          <Icon n="eyeOff" />
          仅你可见
        </span>
      </div>
      {msg && (
        <button className="quote" onClick={() => setUI({ flash: { kind: 'message', id: msg.id, at: Date.now() } })}>
          <span className="qh">
            <Avatar u={author} size="xs" />
            {msg.authorId === meId ? '你' : author?.name} 说的
          </span>
          <span lang={msg.renderings[meId]?.lang}>{msg.authorId === meId ? msg.original.text : msg.renderings[meId]?.text || msg.original.text}</span>
        </button>
      )}
      <div className="thread">
        {thread.length === 0 && (
          <div className="empty-s">{msg ? '对这句话有什么拿不准的？问的内容只有你看得到，对方不会知道。' : '关于这个对话，有什么想私下问的？比如「刚才大家是不是在等我表态」。'}</div>
        )}
        {thread.map((i) => (
          <AskPair key={i.id} i={i} conv={conv} />
        ))}
        <div ref={end} />
      </div>
      {thread.length === 0 && (
        <div className="chips" style={{ marginTop: 12 }}>
          {QUICK.slice(0, msg ? 4 : 3).map((t) => (
            <button key={t} className="chip" onClick={() => ask(t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      <form
        className="ask-in"
        onSubmit={(e) => {
          e.preventDefault();
          ask(q);
        }}
      >
        <input ref={inp} value={q} onChange={(e) => setQ(e.target.value)} placeholder="问言外：这句话到底什么意思？" aria-label="问言外" maxLength={300} />
        <button className="send" disabled={!q.trim() || busy} data-empty={!q.trim()} aria-label="提问">
          <Icon n="send" />
        </button>
      </form>
    </>
  );
}

function AskPair({ i, conv }: { i: Insight; conv: Conversation }) {
  const a = useRef<HTMLDivElement>(null);
  const prev = useRef(i.status);
  useLayoutEffect(() => {
    if (prev.current === 'pending' && i.status !== 'pending' && a.current) M(a.current).set({ y: 6, o: 0 }).to({ y: 0, o: 1 }, SP.card);
    prev.current = i.status;
  }, [i.status]);
  return (
    <>
      <div className="q">{i.question}</div>
      {i.status === 'pending' ? (
        <div className="a typing" aria-live="polite">
          <span className="dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          言外 在看上下文
        </div>
      ) : (
        <div ref={a} className={cx('a', i.status === 'error' && 'err')}>
          <span className="ah">
            <Seal />
            言外
          </span>
          <p className="serif">{i.status === 'error' ? i.answer || '这次没答上来，换个问法再试试？' : i.answer}</p>
          {i.suggestion && i.status !== 'error' && (
            <>
              <div className="sug" style={{ marginTop: 0, width: '100%' }}>
                <div className="sug-l">可以这样回</div>
                <div className="sug-t">{i.suggestion}</div>
                {i.suggestionPreview && <div className="sug-g">对方会读到：{i.suggestionPreview}</div>}
              </div>
              <button
                className="btn sm sec"
                onClick={() => {
                  fillDraft(conv.id, i.suggestion!);
                  api.patchInsight(i.id, 'inserted').then(putInsight, () => {});
                }}
              >
                <Icon n="pen" />
                填入输入框
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}
