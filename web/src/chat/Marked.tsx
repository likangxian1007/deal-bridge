// Text with 朱批 markers + the explanation popover they open.
import { Fragment, type KeyboardEvent, type MouseEvent } from 'react';
import type { Annotation, Message, User } from '../lib/types';
import { ANNOTATION_LABEL, KIND_GLYPH, DEPTH_BY_LEVEL, LEVEL_LABEL, langZh, levelOf, cx, guessLang } from '../lib/lex';
import { CONFIDENCE_LABEL } from '@shared/types';
import { api, logEvent, ApiError } from '../lib/api';
import { getState, useStore, toast } from '../lib/store';
import { openPanel, setUI } from '../lib/ui';
import { openPop, closePop, usePopKey } from '../ui/overlay';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';

export interface Placed {
  a: Annotation;
  start: number;
  end: number;
}

/** Validate offsets against the text; repair by searching the anchor; anything unplaceable becomes a chip. */
export function place(text: string, anns: Annotation[]): { placed: Placed[]; loose: Annotation[] } {
  const placed: Placed[] = [];
  const loose: Annotation[] = [];
  for (const a of anns) {
    let s = a.start,
      e = a.end;
    if (!(s >= 0 && e > s && text.slice(s, e) === a.anchor)) {
      const i = a.anchor ? text.indexOf(a.anchor) : -1;
      if (i >= 0) {
        s = i;
        e = i + a.anchor.length;
      } else {
        loose.push(a);
        continue;
      }
    }
    if (placed.some((p) => s < p.end && e > p.start)) {
      loose.push(a);
      continue;
    }
    placed.push({ a, start: s, end: e });
  }
  placed.sort((x, y) => x.start - y.start);
  return { placed, loose };
}

export const popKey = (m: Message, a: Annotation, asUser?: string) => `ex:${m.id}:${a.id}:${asUser ?? ''}`;

export function openExplain(anchor: HTMLElement, m: Message, a: Annotation, reader: string, asOther: boolean) {
  const st = getState();
  const me = st.users[st.meId!];
  const src = m.original.lang || guessLang(m.original.text);
  if (!asOther && me) logEvent('annotation.opened', { userId: me.id, convId: m.convId, messageId: m.id }, { kind: a.kind, level: levelOf(me, src), annotationId: a.id });
  openPop({
    key: popKey(m, a, asOther ? reader : undefined),
    anchor,
    cls: 'ex k-' + a.kind,
    label: `${ANNOTATION_LABEL[a.kind]}：${a.anchor}`,
    render: () => <Explain m={m} a={a} reader={reader} asOther={asOther} />,
  });
}

export function MarkedText({
  text,
  anns,
  m,
  reader,
  asOther = false,
  lang,
  hideMarks,
}: {
  text: string;
  anns: Annotation[];
  m: Message;
  reader: string;
  asOther?: boolean;
  lang?: string;
  hideMarks?: boolean;
}) {
  const openKey = usePopKey();
  if (hideMarks || !anns.length) return <>{text}</>;
  const { placed, loose } = place(text, anns);
  const out: React.ReactNode[] = [];
  let p = 0;
  const click = (a: Annotation) => (e: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>) => {
    if ('key' in e && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    openExplain(e.currentTarget, m, a, reader, asOther);
  };
  placed.forEach(({ a, start, end }) => {
    if (start > p) out.push(<Fragment key={'t' + p}>{text.slice(p, start)}</Fragment>);
    const on = openKey === popKey(m, a, asOther ? reader : undefined);
    out.push(
      <span
        key={a.id}
        className={cx('mk', 'k-' + a.kind, on && 'on')}
        data-ann={a.id}
        role="button"
        tabIndex={0}
        aria-label={`${text.slice(start, end)}：${ANNOTATION_LABEL[a.kind]}，点开看解释`}
        aria-expanded={on}
        onClick={click(a)}
        onKeyDown={click(a)}
      >
        {text.slice(start, end)}
        <sup aria-hidden="true">{KIND_GLYPH[a.kind]}</sup>
      </span>,
    );
    p = end;
  });
  if (p < text.length) out.push(<Fragment key={'t' + p}>{text.slice(p)}</Fragment>);
  return (
    <>
      <span lang={lang}>{out}</span>
      {loose.length > 0 && (
        <span className="mk-chips">
          {loose.map((a) => {
            const on = openKey === popKey(m, a, asOther ? reader : undefined);
            return (
              <button
                key={a.id}
                type="button"
                className={cx('mk-chip', 'k-' + a.kind, on && 'on')}
                data-ann={a.id}
                aria-expanded={on}
                onClick={(e) => {
                  e.stopPropagation();
                  openExplain(e.currentTarget, m, a, reader, asOther);
                }}
              >
                <span className="g" aria-hidden="true">
                  {KIND_GLYPH[a.kind]}
                </span>
                {a.anchor || a.source || a.title}
              </button>
            );
          })}
        </span>
      )}
    </>
  );
}

const CONF_N = { high: 3, medium: 2, low: 1 } as const;
export function Meter({ c }: { c: 'high' | 'medium' | 'low' }) {
  return (
    <span className="conf">
      <span className="meter" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <i key={i} className={i <= CONF_N[c] ? 'on' : ''} />
        ))}
      </span>
      {CONFIDENCE_LABEL[c]}
    </span>
  );
}

function Explain({ m, a, reader, asOther }: { m: Message; a: Annotation; reader: string; asOther: boolean }) {
  const users = useStore((s) => s.users);
  const conv = useStore((s) => s.convs[m.convId]);
  const meId = useStore((s) => s.meId)!;
  const live = useStore((s) => s.messages[m.convId]?.find((x) => x.id === m.id)) as Message | undefined;
  const msg = live ?? m;
  const ann = msg.renderings[reader]?.annotations.find((x) => x.id === a.id) ?? a;
  const rd = users[reader];
  const src = msg.original.lang || guessLang(msg.original.text);
  const lv = rd ? levelOf(rd, src) : 'none';
  const author = users[msg.authorId];
  const shared = msg.sharedNotes?.find((n) => n.annotation.id === ann.id);
  const entry = ann.glossaryId ? conv?.glossary.find((g) => g.id === ann.glossaryId && !g.removed) : conv?.glossary.find((g) => !g.removed && g.term.toLowerCase() === (ann.source || '').toLowerCase());
  const readings = ann.readings ?? [];
  const share = async () => {
    try {
      await api.share(msg.id, meId, ann.id);
      toast({ text: conv?.kind === 'group' ? '已分享给群里所有人' : `已分享给 ${author?.name ?? '对方'}` });
    } catch (e) {
      toast({ text: e instanceof ApiError ? `分享失败：${e.message}` : '分享失败', tone: 'bad' });
    }
  };
  return (
    <>
      <div className="ex-h">
        <span className="ex-g" aria-hidden="true">
          {KIND_GLYPH[ann.kind]}
        </span>
        <span className="ex-cat">{ANNOTATION_LABEL[ann.kind]}</span>
        <span className="sp" />
        {asOther ? (
          <span className="as">
            <Avatar u={rd} size="xs" />
            {rd?.name} 会看到的解释
          </span>
        ) : (
          <span className="priv-tag">
            <Icon n="eyeOff" />
            只有你看得到
          </span>
        )}
        <button className="ib xs" onClick={() => closePop()} aria-label="关闭解释">
          <Icon n="close" />
        </button>
      </div>
      <div className="ex-term">
        <b lang={src}>{ann.source || ann.anchor}</b>
        {ann.explanation.pronunciation && <span className="read">{ann.explanation.pronunciation}</span>}
      </div>
      {ann.anchor && ann.source && ann.anchor !== ann.source && (
        <div className="ex-tr">
          译文里写作「<span lang={rd?.nativeLang}>{ann.anchor}</span>」
        </div>
      )}
      {ann.title && ann.title !== ann.source && ann.title !== ann.anchor && <div className="ex-title">{ann.title}</div>}
      <p className="ex-body serif" lang={rd?.nativeLang}>
        {ann.explanation.short}
      </p>
      {ann.explanation.detail && (
        <div className="ex-x">
          <b>细说</b>
          <span>{ann.explanation.detail}</span>
        </div>
      )}
      {ann.explanation.example && (
        <div className="ex-x">
          <b>例子</b>
          <span>{ann.explanation.example}</span>
        </div>
      )}
      {readings.length > 0 && (
        <div className="readings">
          {readings.map((r, i) => (
            <div key={i} className={cx('rd', i === 0 && 'main')}>
              <span className="rl">{i === 0 ? '最可能的意思' : '也可能是'}</span>
              <span className="serif">{r.meaning}</span>
              <Meter c={r.confidence} />
            </div>
          ))}
        </div>
      )}
      {entry && (
        <button
          className="ex-dict"
          onClick={() => {
            closePop();
            openPanel('glossary');
            setUI({ flash: { kind: 'entry', id: entry.id, at: Date.now() } });
          }}
        >
          <Icon n="book" />
          <span>
            <b>{conv?.kind === 'group' ? '群词典' : '词典'}</b> · {entry.meanings[rd?.nativeLang ?? 'zh'] ?? Object.values(entry.meanings)[0] ?? entry.term}
          </span>
          <em>
            {entry.lockedBy && <Icon n="lock" />}
            {entry.lockedBy ? `${users[entry.lockedBy]?.name ?? '成员'} 锁定` : entry.preset ? '预置术语' : entry.source === 'ai' ? '言外收录' : '成员添加'}
          </em>
        </button>
      )}
      <div className="ex-lv">
        <Icon n="sliders" />
        <span>
          按{asOther ? ` ${rd?.name} ` : '你'}的{langZh(src)}水平「{LEVEL_LABEL[lv]}」→ {DEPTH_BY_LEVEL[lv]}
          {rd?.explainDepthOverride ? `（${rd.explainDepthOverride === 'more' ? '已调成更详细' : '已调成更简短'}）` : ''}
        </span>
      </div>
      {!asOther && (
        <div className="ex-a">
          {shared ? (
            <span className="shared-by">
              已由 {shared.sharedBy === meId ? '你' : users[shared.sharedBy]?.name} 分享 · {conv?.kind === 'group' ? '全组可见' : '对方可见'}
            </span>
          ) : (
            <button className="btn sm sec" onClick={share}>
              <Icon n="share" />
              {conv?.kind === 'group' ? '分享给群' : `分享给 ${author?.name ?? '对方'}`}
            </button>
          )}
          {msg.authorId !== meId && (
            <button
              className="btn sm ghost"
              onClick={() => {
                closePop();
                openPanel('margin', { type: 'ask', messageId: msg.id });
              }}
            >
              <Icon n="ask" />
              再问言外
            </button>
          )}
        </div>
      )}
    </>
  );
}

export function readerOf(u: User | undefined) {
  return u?.id ?? '';
}
