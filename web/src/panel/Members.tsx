// 成员: who is here, how 言外 reads them, and the "以 X 的身份看" lens for the demo.
import { useState } from 'react';
import type { Conversation, User } from '../lib/types';
import { useStore, putConversation, toast } from '../lib/store';
import { api } from '../lib/api';
import { setUI, useUI } from '../lib/ui';
import { viewAs } from '../lib/session';
import { LEVEL_LABEL, RELATION_LABEL, CLOSENESS_LABEL, PERSONA_KIND_LABEL, DEPTH_BY_LEVEL, langZh, langNat, headline, levelOf } from '../lib/lex';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/overlay';

export function Members({ conv }: { conv: Conversation }) {
  const view = useUI((u) => u.panelView);
  if (view?.type === 'member') return <Detail conv={conv} userId={view.userId} />;
  return <List conv={conv} />;
}

function List({ conv }: { conv: Conversation }) {
  const meId = useStore((s) => s.meId)!;
  const users = useStore((s) => s.users);
  const online = useStore((s) => s.online);
  const [adding, setAdding] = useState(false);
  const ids = [meId, ...conv.memberIds.filter((x) => x !== meId)];
  const others = Object.values(users).filter((u) => !conv.memberIds.includes(u.id));
  return (
    <>
      <div className="p-h">
        {conv.kind === 'group' ? '群成员' : '对话双方'} <b>{conv.memberIds.length}</b>
        <span>言外 按每个人的语言和水平分别翻译</span>
      </div>
      {ids.map((id) => {
        const u = users[id];
        if (!u) return null;
        const rel = id === meId ? null : u.relations?.[meId] ? u.relations[meId] : users[meId]?.relations?.[id];
        const langs = Object.entries(u.levels ?? {}).filter(([l]) => l !== u.nativeLang);
        return (
          <button key={id} className="mcard" onClick={() => setUI({ panelView: { type: 'member', userId: id } })}>
            <Avatar u={u} online={online.includes(id)} />
            <span className="mcard-t">
              <b lang={u.nativeLang}>{u.name}</b>
              <small>
                母语{langZh(u.nativeLang)}
                {u.region ? ` · ${u.region}` : ''}
              </small>
              {headline(u) && <small className="occ">{headline(u)}</small>}
              {langs.length > 0 && (
                <span className="lv-mini">
                  {langs.map(([l, lv]) => (
                    <span key={l}>
                      {langZh(l)} {LEVEL_LABEL[lv]}
                    </span>
                  ))}
                </span>
              )}
            </span>
            {id === meId ? <span className="rel self">你</span> : rel ? <span className="rel">{RELATION_LABEL[rel.kind]}</span> : null}
            <Icon n="chevR" />
          </button>
        );
      })}
      {others.length > 0 && (
        <button className="btn sec block" style={{ marginTop: 6 }} onClick={() => setAdding(true)}>
          <Icon n="plus" />
          拉人进来
        </button>
      )}
      <Modal open={adding} onClose={() => setAdding(false)} title="拉谁进来？">
        <p>加进来之后，TA 会读到自己语言的版本；之前的消息也会按 TA 的情况补上翻译。</p>
        {others.map((u) => (
          <button
            key={u.id}
            className="mcard"
            onClick={async () => {
              setAdding(false);
              try {
                putConversation(await api.addMember(conv.id, u.id));
                toast({ text: `${u.name} 已加入` });
              } catch {
                toast({ text: '没加成功', tone: 'bad' });
              }
            }}
          >
            <Avatar u={u} />
            <span className="mcard-t">
              <b>{u.name}</b>
              <small>
                母语{langZh(u.nativeLang)} · {headline(u) || u.region}
              </small>
            </span>
            <Icon n="plus" />
          </button>
        ))}
      </Modal>
    </>
  );
}

function Detail({ conv, userId }: { conv: Conversation; userId: string }) {
  const meId = useStore((s) => s.meId)!;
  const users = useStore((s) => s.users);
  const u = users[userId];
  const me = users[meId];
  if (!u)
    return (
      <div className="empty-b">
        <b>找不到这个成员</b>
        <button className="btn sec" onClick={() => setUI({ panelView: null })}>
          返回
        </button>
      </div>
    );
  const isMe = u.id === meId;
  const facts = (u.persona ?? []).filter((f) => (isMe ? f.status === 'confirmed' : f.status === 'confirmed' && f.visibleTo === 'contacts'));
  const levels = Object.entries(u.levels ?? {});
  const myLevels = me ? levelOf(me, u.nativeLang) : 'none';
  const others = conv.memberIds.filter((x) => x !== u.id).map((x) => users[x]).filter(Boolean) as User[];
  return (
    <>
      <button className="p-back" onClick={() => setUI({ panelView: null })}>
        <Icon n="chevL" />
        成员
      </button>
      <div className="mhead">
        <Avatar u={u} size="lg" />
        <div style={{ minWidth: 0 }}>
          <b lang={u.nativeLang}>{u.name}</b>
          <small>
            母语{langZh(u.nativeLang)} · {langNat(u.nativeLang)}
            {u.region ? ` · ${u.region}` : ''}
          </small>
        </div>
      </div>
      {!isMe && (
        <button className="btn pri block" style={{ marginTop: 8 }} onClick={() => viewAs(u.id)}>
          <Icon n="eye" />以 {u.name} 的身份看
        </button>
      )}
      {isMe && (
        <button className="btn sec block" style={{ marginTop: 8 }} onClick={() => setUI({ page: 'me', pane: 'chat' })}>
          <Icon n="user" />
          打开「我」：言外眼中的你
        </button>
      )}

      <div className="p-h">言外 了解的 TA{isMe ? '（你确认过的）' : ''}</div>
      <div className="box">
        {facts.length === 0 ? (
          <div className="fact-ro" style={{ color: 'var(--ink-3)' }}>
            {isMe ? '你还没确认任何关于自己的信息。' : `${u.name} 没有公开关于自己的信息。言外 只用 TA 自己确认、愿意给联系人看的内容。`}
          </div>
        ) : (
          facts.map((f) => (
            <div key={f.id} className="fact-ro">
              <span className="fk">{PERSONA_KIND_LABEL[f.kind]}</span>
              <span lang={u.nativeLang}>{f.text}</span>
            </div>
          ))
        )}
      </div>

      <div className="p-h">语言水平</div>
      <div className="box">
        <div className="relrow">
          <span>{langZh(u.nativeLang)}</span>
          <span className="rel">母语</span>
        </div>
        {levels
          .filter(([l]) => l !== u.nativeLang)
          .map(([l, lv]) => (
            <div key={l} className="relrow">
              <span>
                {langZh(l)}
                <small>言外 给 TA 解释{langZh(l)}时：{DEPTH_BY_LEVEL[lv]}</small>
              </span>
              <span className="rel">{LEVEL_LABEL[lv]}</span>
            </div>
          ))}
      </div>

      {others.length > 0 && (
        <>
          <div className="p-h">TA 和其他人的关系</div>
          <div className="box">
            {others.map((o) => {
              const r = u.relations?.[o.id];
              return (
                <div key={o.id} className="relrow">
                  <Avatar u={o} size="sm" />
                  <span>
                    {o.id === meId ? '你' : o.name}
                    <small>{r ? CLOSENESS_LABEL[r.closeness] : '没有设置，言外按礼貌的默认语气'}</small>
                  </span>
                  <span className="rel">{r ? RELATION_LABEL[r.kind] : '未设置'}</span>
                </div>
              );
            })}
          </div>
        </>
      )}
      {!isMe && me && (
        <p className="d-foot" style={{ alignItems: 'flex-start' }}>
          <Icon n="globe" />
          <span>
            你的{langZh(u.nativeLang)}是「{LEVEL_LABEL[myLevels]}」，所以 TA 说的话会翻成你的语言，并且{DEPTH_BY_LEVEL[myLevels]}。在「我」里可以改。
          </span>
        </p>
      )}
    </>
  );
}
