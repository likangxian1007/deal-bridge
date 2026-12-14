import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Conversation, User } from '../lib/types';
import { useStore, reconnectNow, isLocal, putConversation, toast } from '../lib/store';
import { useUI, setUI, openConv } from '../lib/ui';
import { viewAs, leave } from '../lib/session';
import { api } from '../lib/api';
import { convTitle, headline, hhmm, langZh, relTime, cx } from '../lib/lex';
import { M, SP } from '../lib/motion';
import { Avatar, GroupAvatar } from '../ui/Avatar';
import { Icon, Seal } from '../ui/Icon';
import { Modal } from '../ui/overlay';

export function Rail() {
  const meId = useStore((s) => s.meId)!;
  const users = useStore((s) => s.users);
  const convs = useStore((s) => s.convs);
  const messages = useStore((s) => s.messages);
  const online = useStore((s) => s.online);
  const conn = useStore((s) => s.conn);
  const convId = useUI((u) => u.convId);
  const page = useUI((u) => u.page);
  const seen = useUI((u) => u.seen);
  const [creating, setCreating] = useState(false);
  const me = users[meId];

  const list = useMemo(() => {
    const last = (c: Conversation) => messages[c.id]?.[messages[c.id].length - 1]?.createdAt ?? c.createdAt;
    return Object.values(convs).sort((a, b) => last(b) - last(a));
  }, [convs, messages]);

  // everyone who shares a conversation with the demo: the lens
  const people = useMemo(() => Object.values(users).filter((u) => !(u as User & { guest?: boolean }).guest).sort((a, b) => a.createdAt - b.createdAt), [users]);
  const lens = useRef<HTMLDivElement>(null);
  const ind = useRef<HTMLSpanElement>(null);
  const firstLens = useRef(true);
  useLayoutEffect(() => {
    const b = lens.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    const i = ind.current;
    if (!b || !i) return;
    i.style.width = b.offsetWidth + 'px';
    i.style.height = b.offsetHeight + 'px';
    const t = { x: b.offsetLeft, y: b.offsetTop };
    if (firstLens.current) M(i).set(t);
    else M(i).to(t, SP.snap);
    firstLens.current = false;
  }, [meId, people.length]);

  const pending = (me?.persona ?? []).filter((f) => f.status === 'pending').length;

  return (
    <nav className="rail" aria-label="会话">
      <div className="brand">
        <Seal size="lg" />
        <div className="brand-t">
          <b>言外</b>
          <span>说出口的，和没说出口的</span>
        </div>
      </div>

      {me?.guest && (
        <p className="lens-cap guest-cap">
          你是通过邀请链接加入的 <b lang={me.nativeLang}>{me.name}</b>
          <span> · 读{langZh(me.nativeLang)} · 临时身份只存在这个浏览器里</span>
        </p>
      )}
      <div className="sec-h" hidden={!!me?.guest}>
        以谁的身份看 <em>演示</em>
      </div>
      <div className="lens" ref={lens} role="radiogroup" aria-label="以谁的身份看" hidden={!!me?.guest}>
        <span className="lens-ind" ref={ind} aria-hidden="true" />
        {people.map((u) => (
          <button key={u.id} className="lens-b" role="radio" aria-checked={u.id === meId} onClick={() => viewAs(u.id)} title={`以 ${u.name} 的身份看`}>
            <Avatar u={u} />
            <span lang={u.nativeLang}>{u.name}</span>
          </button>
        ))}
      </div>
      {me && !me.guest && (
        <p className="lens-cap">
          现在是 <b lang={me.nativeLang}>{me.name}</b>
          <span>
            {' '}
            · 读{langZh(me.nativeLang)}
            {headline(me) ? ` · ${headline(me)}` : ''}
          </span>
        </p>
      )}

      <div className="sec-h">
        会话
        <button className="ib sm" aria-label="新建会话" title="新建会话" onClick={() => setCreating(true)}>
          <Icon n="plus" />
        </button>
      </div>
      <div className="convs">
        {list.length === 0 && <div className="empty-s">{conn === 'loading' ? '正在加载…' : '还没有会话。点右上角的 + 开一个。'}</div>}
        {list.map((c) => {
          const ms = messages[c.id] ?? [];
          const last = ms[ms.length - 1];
          const others = c.memberIds.filter((x) => x !== meId).map((x) => users[x]);
          const other = c.kind === 'dm' ? others[0] : undefined;
          const unread = !!last && last.authorId !== meId && last.createdAt > (seen[c.id] ?? 0) && c.id !== convId;
          const a = last ? users[last.authorId] : undefined;
          const preview = last
            ? `${last.authorId === meId ? '你' : a?.name ?? ''}：${last.sentVia === 'voice' ? '[语音] ' : ''}${last.authorId === meId || isLocal(last) ? last.original.text : last.renderings[meId]?.text || last.original.text}`
            : c.kind === 'group'
              ? `${c.memberIds.length} 人 · 还没有消息`
              : '还没有消息';
          return (
            <button
              key={c.id}
              className="conv"
              aria-current={c.id === convId && page === 'chat'}
              onClick={() => {
                openConv(c.id);
                setUI({ page: 'chat' });
              }}
            >
              {other ? <Avatar u={other} online={online.includes(other.id)} /> : <GroupAvatar users={[users[meId], ...others]} />}
              <span className="conv-t">
                <span className="conv-n">
                  <b>{convTitle(c, meId, users)}</b>
                  {c.settings.condition !== 'B' && <span className="conv-cond">{c.settings.condition}</span>}
                  <small>{last ? (Date.now() - last.createdAt < 86_400_000 ? hhmm(last.createdAt) : relTime(last.createdAt)) : ''}</small>
                </span>
                <span className="conv-p">{preview}</span>
              </span>
              {unread && <span className="unread" aria-label="有新消息" />}
            </button>
          );
        })}
      </div>

      <div className="rail-tools">
        <button className="rt" aria-current={page === 'external' ? 'page' : undefined} onClick={() => setUI({ page: page === 'external' ? 'chat' : 'external', pane: 'chat' })}>
          <span className="rt-i" aria-hidden="true">
            <Icon n="share" />
          </span>
          <span className="rt-t">
            在别的软件里聊？
            <small>微信、Kakao 的消息贴进来，读懂、帮你回</small>
          </span>
        </button>
        <button className="rt" onClick={() => setUI({ stage: { kind: 'face' } })}>
          <span className="rt-i" aria-hidden="true">
            <Icon n="mic" />
          </span>
          <span className="rt-t">
            面对面
            <small>一台手机放中间，各说各的语言</small>
          </span>
        </button>
      </div>

      <div className="rail-foot">
        <button className="me" aria-current={page === 'me' ? 'page' : undefined} onClick={() => setUI({ page: page === 'me' ? 'chat' : 'me', pane: 'chat' })}>
          <Avatar u={me} size="sm" />
          <span className="me-t">
            我 · <span lang={me?.nativeLang}>{me?.name}</span>
            <small>{pending ? <em>言外 有 {pending} 条关于你的理解待确认</em> : '言外眼中的你 · 语言水平 · 关系'}</small>
          </span>
          <Icon n="chevR" />
        </button>
        <div className={cx('conn', conn === 'reconnecting' || conn === 'connecting' ? 'warn' : conn === 'offline' || conn === 'error' ? 'bad' : '')}>
          <i />
          {conn === 'open' ? '已连接 · 实时同步' : conn === 'offline' ? '离线：消息会在连上后补发' : conn === 'error' ? '连不上服务器' : '正在连接…'}
          {(conn === 'offline' || conn === 'error') && <button onClick={reconnectNow}>重连</button>}
          {conn === 'open' && (
            <button onClick={leave} title="回到选身份页">
              换身份
            </button>
          )}
        </div>
      </div>
      <Modal open={creating} onClose={() => setCreating(false)} title="新建会话">
        <NewConv onDone={() => setCreating(false)} />
      </Modal>
    </nav>
  );
}

function NewConv({ onDone }: { onDone: () => void }) {
  const meId = useStore((s) => s.meId)!;
  const users = useStore((s) => s.users);
  const [pick, setPick] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const others = Object.values(users).filter((u) => u.id !== meId);
  const group = pick.length > 1;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!pick.length) return;
        setBusy(true);
        try {
          const c = await api.createConversation({ title: group ? title.trim() || undefined : undefined, kind: group ? 'group' : 'dm', memberIds: pick, creatorId: meId });
          putConversation(c);
          openConv(c.id);
          setUI({ page: 'chat' });
          onDone();
        } catch {
          toast({ text: '没建成功', tone: 'bad' });
        } finally {
          setBusy(false);
        }
      }}
    >
      <p>选一个人就是私聊；选多个人就是群。每个人都会读到自己语言的版本。</p>
      {others.map((u) => (
        <label key={u.id} className="mcard" style={{ cursor: 'pointer' }}>
          <input type="checkbox" checked={pick.includes(u.id)} onChange={(e) => setPick((p) => (e.target.checked ? [...p, u.id] : p.filter((x) => x !== u.id)))} style={{ accentColor: 'var(--acc)' }} />
          <Avatar u={u} size="sm" />
          <span className="mcard-t">
            <b lang={u.nativeLang}>{u.name}</b>
            <small>
              母语{langZh(u.nativeLang)}
              {headline(u) ? ` · ${headline(u)}` : u.region ? ` · ${u.region}` : ''}
            </small>
          </span>
        </label>
      ))}
      {group && (
        <label className="field" style={{ marginTop: 8 }}>
          群名称
          <input className="inp" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="可以留空" maxLength={60} />
        </label>
      )}
      <div className="modal-a">
        <button type="button" className="btn ghost" onClick={onDone}>
          取消
        </button>
        <button className="btn pri" disabled={!pick.length || busy}>
          {group ? `建群（${pick.length + 1} 人）` : pick.length ? '开始私聊' : '选择成员'}
        </button>
      </div>
    </form>
  );
}
