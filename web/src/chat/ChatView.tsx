// The chat column: header (who / which languages) + message stream + dock.
import { useEffect } from 'react';
import type { Conversation, User } from '../lib/types';
import { useStore, getState } from '../lib/store';
import { useUI, setUI, openPanel, type PanelTab } from '../lib/ui';
import { viewAs } from '../lib/session';
import { CLOSENESS_LABEL, RELATION_LABEL, convTitle, langNat, langZh, cx } from '../lib/lex';
import { MessageList } from './MessageList';
import { Composer } from '../compose/Composer';
import { Avatar, GroupAvatar } from '../ui/Avatar';
import { Icon, Seal, type IconName } from '../ui/Icon';
import { openPop, closePop } from '../ui/overlay';

const HEAD_TABS: { tab: PanelTab; icon: IconName; label: string }[] = [
  { tab: 'members', icon: 'users', label: '成员：言外对每个人的理解' },
  { tab: 'glossary', icon: 'book', label: '词典' },
  { tab: 'settings', icon: 'sliders', label: '设置' },
];

/** a conversation with preset trade terms is a cross-border e-commerce chat */
export const isTrade = (c: Conversation) => c.glossary.some((g) => g.preset && !g.removed);

export function ChatView({ conv, wide }: { conv: Conversation; wide: boolean }) {
  const meId = useStore((s) => s.meId)!;
  const users = useStore((s) => s.users);
  const online = useStore((s) => s.online);
  const panelTab = useUI((u) => u.panelTab);
  const panelOpen = useUI((u) => u.panelOpen);
  const lastAt = useStore((s) => {
    const l = s.messages[conv.id];
    return l?.length ? l[l.length - 1].createdAt : 0;
  });

  // reading the conversation clears its unread dot
  useEffect(() => {
    if (lastAt) setUI((u) => (u.seen[conv.id] === lastAt ? {} : { seen: { ...u.seen, [conv.id]: lastAt } }));
  }, [conv.id, lastAt]);

  const others = conv.memberIds.filter((x) => x !== meId).map((x) => users[x]).filter(Boolean) as User[];
  const other = conv.kind === 'dm' ? others[0] : undefined;
  const me = users[meId];
  const langs = [...new Set(conv.memberIds.map((id) => users[id]?.nativeLang).filter(Boolean) as string[])];

  let sub: string;
  if (other) {
    const rel = me?.relations?.[other.id];
    sub = [
      rel ? `TA 是你的${RELATION_LABEL[rel.kind === 'senior' ? 'junior' : rel.kind === 'junior' ? 'senior' : 'peer']} · ${CLOSENESS_LABEL[rel.closeness]}` : '',
      `读${langZh(other.nativeLang)}`,
      other.region,
    ]
      .filter(Boolean)
      .join(' · ');
  } else {
    sub = `${conv.memberIds.length} 人 · ${langs.map((l) => langNat(l)).join(' / ')} · 言外在场`;
  }

  const openHeadInfo = () => {
    if (other) openPanel('members', { type: 'member', userId: other.id });
    else openPanel('members', null);
  };

  return (
    <main className="chat" aria-label={convTitle(conv, meId, users)}>
      <header className="chat-head">
        <button className="ib back" aria-label="返回会话列表" onClick={() => setUI({ pane: 'list' })}>
          <Icon n="chevL" />
        </button>
        <button className="head-title" onClick={openHeadInfo} aria-label={other ? '查看对方档案' : '查看成员档案'}>
          {other ? <Avatar u={other} online={online.includes(other.id)} /> : <GroupAvatar users={[me, ...others]} />}
          <span className="head-t">
            <b className="head-n">
              <span className="nm" lang={other?.nativeLang}>
                {convTitle(conv, meId, users)}
              </span>
              {isTrade(conv) && <span className="biz-tag">跨境电商</span>}
            </b>
            <small>{sub}</small>
          </span>
        </button>
        <div className="head-act">
          {conv.settings.condition !== 'B' && <span className="cond-badge">实验条件 {conv.settings.condition}</span>}
          <LensMini />
          {wide &&
            HEAD_TABS.map((t) => (
              <button
                key={t.tab}
                className="ib tabbtn"
                title={t.label}
                aria-label={t.label}
                aria-pressed={panelTab === t.tab}
                onClick={() => setUI({ panelTab: t.tab, panelView: null })}
              >
                <Icon n={t.icon} />
              </button>
            ))}
          {!wide && (
            <button
              className="ib panel-tog"
              title="页边、词典、成员、设置"
              aria-label="打开侧栏"
              aria-pressed={panelOpen}
              onClick={() => (panelOpen ? setUI({ panelOpen: false }) : openPanel(panelTab))}
            >
              <Icon n="margin" />
            </button>
          )}
        </div>
      </header>
      <MessageList conv={conv} />
      <Composer conv={conv} />
    </main>
  );
}

/** phones: the view-as switch lives in the header, since the rail is a separate screen */
function LensMini() {
  const meId = useStore((s) => s.meId)!;
  const me = useStore((s) => s.users[s.meId!]);
  return (
    <button
      className="lens-mini"
      aria-label={`以谁的身份看：现在是 ${me?.name ?? ''}，点一下切换`}
      onClick={(e) =>
        openPop({
          key: 'lens',
          anchor: e.currentTarget,
          cls: 'menu-pop',
          label: '以谁的身份看',
          render: () => <LensMenu current={meId} />,
        })
      }
    >
      <Avatar u={me} size="sm" />
      <Icon n="chev" />
    </button>
  );
}

function LensMenu({ current }: { current: string }) {
  const people = Object.values(getState().users)
    .filter((u) => !u.guest)
    .sort((a, b) => a.createdAt - b.createdAt);
  return (
    <div className="menu lens-list" role="menu">
      <div className="p-h lens-list-h">
        <b>以谁的身份看</b>
        <span>同一条消息，每个人读到的不一样</span>
      </div>
      {people.map((u) => (
        <button
          key={u.id}
          className={cx('mi', u.id === current && 'cur')}
          role="menuitemradio"
          aria-checked={u.id === current}
          onClick={() => {
            closePop();
            viewAs(u.id);
          }}
        >
          <Avatar u={u} size="sm" />
          <span className="mi-t">
            <b lang={u.nativeLang}>{u.name}</b>
            <small>
              母语{langZh(u.nativeLang)}
              {u.region ? ` · ${u.region}` : ''}
            </small>
          </span>
          {u.id === current && <Icon n="check" />}
        </button>
      ))}
    </div>
  );
}

/** no conversation selected yet (or none exist) */
export function ChatEmpty() {
  const n = useStore((s) => Object.keys(s.convs).length);
  return (
    <main className="chat" aria-label="会话">
      <div className="stage">
        <div className="scroller">
          <div className="list">
            <div className="empty-chat">
              <Seal size="lg" />
              <b>{n ? '选一个会话开始' : '还没有会话'}</b>
              <p>
                {n
                  ? '左边是你参与的群聊和私聊。每个人都读到自己语言的版本；说法里藏着的梗、术语和言外之意，言外 会在旁边批注。'
                  : '在左边点 + 新建一个，选一个人就是私聊，选多个人就是群。'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
