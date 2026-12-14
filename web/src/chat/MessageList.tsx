import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Conversation } from '../lib/types';
import { useStore, isLocal, type AnyMessage } from '../lib/store';
import { useUI, setUI } from '../lib/ui';
import { dayLabel } from '../lib/lex';
import { scrollToY, replay, M, SP } from '../lib/motion';
import { playLens } from '../lib/flight';
import { MessageRow, features } from './MessageRow';
import { HintSlip } from './HintSlip';
import { Icon } from '../ui/Icon';

const NEAR = 140;

export function MessageList({ conv }: { conv: Conversation }) {
  const meId = useStore((s) => s.meId)!;
  const users = useStore((s) => s.users);
  const msgs = useStore((s) => s.messages[conv.id]) ?? EMPTY;
  const insights = useStore((s) => s.insights);
  const typingMap = useStore((s) => s.typing[conv.id]);
  const conn = useStore((s) => s.conn);
  const flash = useUI((u) => u.flash);
  const sc = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const known = useRef<Set<string> | null>(null);
  const atBottom = useRef(true);
  const [unseen, setUnseen] = useState(0);
  const [, tick] = useState(0);
  const jumpRef = useRef<HTMLButtonElement>(null);

  // ids present when this conversation (or viewer) first rendered do not animate in
  const viewKey = conv.id + '|' + meId;
  const lastView = useRef('');
  if (lastView.current !== viewKey) {
    lastView.current = viewKey;
    known.current = null;
  }
  if (!known.current && msgs.length) known.current = new Set(msgs.map((m) => m.id));
  const isFresh = (id: string) => !!known.current && !known.current.has(id);
  useEffect(() => {
    if (!known.current) return;
    for (const m of msgs) known.current.add(m.id);
  });

  const hints = useMemo(
    () => Object.values(insights).filter((i) => i.convId === conv.id && i.userId === meId && i.kind === 'misunderstanding' && i.status !== 'dismissed' && i.status !== 'error'),
    [insights, conv.id, meId],
  );
  const hintsAfter = useMemo(() => {
    const map: Record<string, typeof hints> = {};
    for (const h of hints) (map[h.messageId ?? '_end'] ??= []).push(h);
    return map;
  }, [hints]);
  const knownHints = useRef<Set<string>>(new Set(hints.map((h) => h.id)));

  // ------------------------------------------------ scrolling
  const toBottom = (smooth: boolean) => {
    const el = sc.current;
    if (!el) return;
    if (smooth) scrollToY(el, el.scrollHeight);
    else el.scrollTop = el.scrollHeight;
  };
  useLayoutEffect(() => {
    toBottom(false);
    atBottom.current = true;
    setUnseen(0);
    playLens(list.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewKey]);

  const lastId = msgs[msgs.length - 1]?.id;
  const lastOwn = msgs[msgs.length - 1] && msgs[msgs.length - 1].authorId === meId;
  const prevLast = useRef(lastId);
  useLayoutEffect(() => {
    if (prevLast.current === lastId) return;
    prevLast.current = lastId;
    if (lastOwn || atBottom.current) requestAnimationFrame(() => toBottom(true));
    else setUnseen((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId]);
  // renderings / hints growing at the bottom: keep the bottom in view if the reader was there
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (atBottom.current) toBottom(false);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const onScroll = () => {
    const el = sc.current!;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR;
    if (near !== atBottom.current) {
      atBottom.current = near;
      if (near) setUnseen(0);
      tick((x) => x + 1);
    }
  };
  useLayoutEffect(() => {
    if (jumpRef.current) M(jumpRef.current).set({ y: 10, o: 0 }).to({ y: 0, o: 1 }, SP.card);
  }, [atBottom.current]);

  // ------------------------------------------------ flash a message (reply quotes, margin index)
  useEffect(() => {
    if (!flash || flash.kind !== 'message') return;
    const row = list.current?.querySelector<HTMLElement>(`[data-mid="${CSS.escape(flash.id)}"]`);
    if (!row) return;
    const sEl = sc.current!;
    const r = row.getBoundingClientRect(),
      sr = sEl.getBoundingClientRect();
    scrollToY(sEl, sEl.scrollTop + r.top - sr.top - sr.height / 3);
    const target = row.querySelector(`[data-ann="${CSS.escape((flash as { ann?: string }).ann ?? '')}"]`) ?? row.querySelector('.bubble');
    replay(target, target?.classList.contains('mk') ? 'flash' : 'nudge');
    setUI({ flash: null });
  }, [flash]);

  // ------------------------------------------------ render
  const typers = Object.entries(typingMap ?? {})
    .filter(([id, t]) => id !== meId && Date.now() - t < 4500)
    .map(([id]) => users[id]?.name ?? '有人');
  useEffect(() => {
    if (!typers.length) return;
    const h = window.setTimeout(() => tick((x) => x + 1), 4600);
    return () => clearTimeout(h);
  });

  if (conn === 'loading' && !msgs.length) return <Skeleton />;

  const rows: React.ReactNode[] = [];
  let prev: AnyMessage | undefined;
  for (const m of msgs) {
    const day = dayLabel(m.createdAt);
    const newDay = !prev || dayLabel(prev.createdAt) !== day;
    if (newDay) rows.push(<div key={'d' + m.id} className="day">{day}</div>);
    const first = newDay || !prev || prev.authorId !== m.authorId || m.createdAt - prev.createdAt > 6 * 60_000 || !!hintsAfter[prev.id];
    const reply = m.replyTo ? msgs.find((x) => x.id === m.replyTo) : undefined;
    rows.push(
      <MessageRow key={isLocal(m) ? m.local.clientId : (m as AnyMessage & { id: string }).id} m={m} first={first} viewer={meId} conv={conv} users={users} replyTarget={reply} fresh={isFresh(m.id)} />,
    );
    for (const h of hintsAfter[m.id] ?? []) {
      const msg = msgs.find((x) => x.id === h.messageId);
      const other = msg && msg.authorId !== meId ? users[msg.authorId] : users[conv.memberIds.find((x) => x !== meId) ?? ''];
      const fresh = !knownHints.current.has(h.id);
      knownHints.current.add(h.id);
      rows.push(<HintSlip key={'h' + h.id} i={h} other={other} fresh={fresh} />);
    }
    prev = m;
  }

  return (
    <div className="stage">
      <div className="scroller" ref={sc} onScroll={onScroll}>
        <div className="list" ref={list} role="log" aria-live="polite" aria-label="消息">
          {msgs.length === 0 ? (
            <div className="empty-chat">
              <b>还没有消息</b>
              <p>
                {features(conv)
                  ? '说第一句吧。每个人都会读到自己语言的版本；有可能冒犯或被误解的说法，言外会在发出前悄悄提醒你。'
                  : '说第一句吧。这个会话处在实验条件 ' + conv.settings.condition + '，只做逐句翻译。'}
              </p>
            </div>
          ) : (
            rows
          )}
          {typers.length > 0 && (
            <div className="typing-l" aria-live="off">
              <span className="dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              {typers.join('、')} 正在输入
            </div>
          )}
        </div>
      </div>
      {!atBottom.current && msgs.length > 0 && (
        <button ref={jumpRef} className="jump" onClick={() => toBottom(true)}>
          <Icon n="chev" />
          {unseen ? `${unseen} 条新消息` : '回到最新'}
        </button>
      )}
    </div>
  );
}

const EMPTY: AnyMessage[] = [];

function Skeleton() {
  return (
    <div className="stage">
      <div className="scroller">
        <div className="list skel" aria-label="正在加载消息">
          {[220, 300, 180, 260].map((w, i) => (
            <div key={i} className={'sk-row' + (i % 3 === 1 ? ' out' : '')}>
              <span className="sk-av" />
              <span className="sk-b" style={{ width: w }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

