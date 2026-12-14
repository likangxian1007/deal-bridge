// The chat column: header (who / which languages) + message stream + dock.
import { useEffect, useState } from 'react';
import { InviteSheet } from '../platform/InviteSheet';
import { ConfirmSheetView } from '../platform/ConfirmSheet';
import { features } from './MessageRow';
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
  const [sheet, setSheet] = useState<'invite' | 'confirm' | null>(null);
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

  // the header tag describes the counterpart from the viewer's side (design §6): kk → 服装品牌采购, 서연 → 面料供应商
  const headTag = (other && conv.memberRoles?.[other.id]) || (isTrade(conv) ? '跨境电商' : '');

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
              {headTag && <span className="biz-tag">{headTag}</span>}
            </b>
            <small>{sub}</small>
          </span>
        </button>
        <div className="head-act">
          {conv.settings.condition !== 'B' && <span className="cond-badge">实验条件 {conv.settings.condition}</span>}
          {!me?.guest && <LensMini />}
          <button
            className="ib head-more"
            title="邀请、确认单、面对面、现场字幕"
            aria-label="更多：邀请、确认单、面对面、现场字幕"
            aria-haspopup="menu"
            onClick={(e) =>
              openPop({
                key: 'head-more',
                anchor: e.currentTarget,
                cls: 'menu-pop',
                label: '会话操作',
                render: () => <HeadMenu conv={conv} onPick={(s) => (s === 'face' || s === 'captions' ? setUI({ stage: { kind: s, convId: conv.id } }) : setSheet(s))} />,
              })
            }
          >
            <Icon n="more" />
          </button>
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
      <InviteSheet conv={conv} open={sheet === 'invite'} onClose={() => setSheet(null)} />
      {canConfirm(conv) && <ConfirmSheetView conv={conv} open={sheet === 'confirm'} onClose={() => setSheet(null)} />}
    </main>
  );
}

/** F19 is a condition-B feature of trade conversations */
const canConfirm = (c: Conversation) => isTrade(c) && features(c);

type HeadPick = 'invite' | 'confirm' | 'face' | 'captions';
function HeadMenu({ conv, onPick }: { conv: Conversation; onPick: (p: HeadPick) => void }) {
  const items: { p: HeadPick; icon: IconName; t: string; d: string }[] = [
    { p: 'invite', icon: 'share', t: '邀请', d: '链接或二维码，对方免注册选好语言就能进来' },
    ...(canConfirm(conv) ? [{ p: 'confirm' as const, icon: 'coin' as IconName, t: '生成确认单', d: '把谈定的价格、数量、交期做成双语对照卡' }] : []),
    { p: 'face', icon: 'mic', t: '面对面', d: '一台手机放中间，上下分屏，各说各的语言' },
    { p: 'captions', icon: 'wave', t: '现场字幕', d: '线下开会：谁说话，大家各看自己语言的字幕' },
  ];
  return (
    <div className="menu head-menu" role="menu">
      {items.map((it) => (
        <button
          key={it.p}
          className="mi"
          role="menuitem"
          onClick={() => {
            closePop();
            onPick(it.p);
          }}
        >
          <Icon n={it.icon} />
          <span className="mi-t">
            <b>{it.t}</b>
            <small>{it.d}</small>
          </span>
        </button>
      ))}
    </div>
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
                  ? '左边是你参与的群聊和私聊。每个人都读到自己语言的版本；称呼和语气按你们的关系来，术语按各自的行业来，话里藏着的意思 言外 会在旁边批注。'
                  : '在左边点 + 新建一个，选一个人就是私聊，选多个人就是群。'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
