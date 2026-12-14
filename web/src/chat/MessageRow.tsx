// One message as the current viewer sees it.
// Receivers: their own rendering, original folded underneath, private 朱批 markers.
// Author: the original, with "what each person reads" one click away.
import { memo, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { Conversation, Message, Rendering, User, RenderedKeyFact } from '../lib/types';
import { isLocal, resendLocal, discardLocal, toast, type AnyMessage } from '../lib/store';
import { api, logEvent, ApiError } from '../lib/api';
import { cx, hhmm, langNat, langTag, headline, guessLang, KEYFACT_KIND_LABEL, RELATION_LABEL, KIND_GLYPH } from '../lib/lex';
import { openPanel, setUI, getUI } from '../lib/ui';
import { land } from '../lib/flight';
import { M, SP, snapRects, playFlip } from '../lib/motion';
import { MarkedText } from './Marked';
import { Avatar } from '../ui/Avatar';
import { Icon, Seal } from '../ui/Icon';
import { Modal } from '../ui/overlay';
import { VoicePlayer } from '../voice/VoicePlayer';

export const features = (c?: Conversation) => (c?.settings.condition ?? 'B') === 'B';

/** toggle something inside a row and let the rows below glide instead of jumping */
function withFlip(from: HTMLElement | null, fn: () => void) {
  const list = from?.closest<HTMLElement>('.list') ?? null;
  const r = snapRects(list);
  flushSync(fn);
  playFlip(list, r, SP.snap);
}

function relWord(users: Record<string, User>, viewer: string, other: string) {
  const r = users[other]?.relations?.[viewer];
  return r ? `你的${RELATION_LABEL[r.kind]}` : '';
}

export const MessageRow = memo(function MessageRow({
  m,
  first,
  viewer,
  conv,
  users,
  replyTarget,
  fresh,
}: {
  m: AnyMessage;
  first: boolean;
  viewer: string;
  conv: Conversation;
  users: Record<string, User>;
  replyTarget?: AnyMessage;
  fresh: boolean;
}) {
  const own = m.authorId === viewer;
  const local = isLocal(m) ? m.local : null;
  const author = users[m.authorId];
  const r: Rendering | undefined = own ? undefined : m.renderings[viewer];
  const full = features(conv);
  const [orig, setOrig] = useState(false);
  const [fan, setFan] = useState(false);
  const [vers, setVers] = useState(false);
  const [editing, setEditing] = useState(false);
  const col = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const srcLang = m.original.lang || guessLang(m.original.text);

  // entrance: own local bubble lands from the composer; anything else that arrives live settles in
  useLayoutEffect(() => {
    if (!fresh || !col.current) return;
    if (local && bubble.current && land(local.clientId, bubble.current)) return;
    M(col.current).set({ y: 12, o: 0, s: 0.98 }).to({ y: 0, o: 1, s: 1 }, SP.card);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------------------------------------------------- body text
  let body: ReactNode;
  let state: ReactNode = null;
  let showOrigToggle = false;
  const retry = async () => {
    try {
      await api.retry(m.id);
      toast({ text: '已让言外重新翻译' });
    } catch (e) {
      toast({ text: e instanceof ApiError ? e.message : '重试失败', tone: 'bad' });
    }
  };
  if (own) {
    body = <span lang={srcLang}>{m.original.text}</span>;
  } else if (!r || r.status === 'pending') {
    body = (
      <span className="shimmer" aria-label="言外正在为你翻译">
        <i />
        <i />
      </span>
    );
    state = (
      <span className="rstate">
        <Seal />
        <span className="breathe-t">言外 正在按你的情况翻译</span>
      </span>
    );
    showOrigToggle = true;
  } else if (r.status === 'same-lang') {
    body = <MarkedText text={m.original.text} anns={r.annotations ?? []} m={m as Message} reader={viewer} lang={srcLang} hideMarks={!full} />;
  } else if (r.status === 'error') {
    body = <span lang={srcLang}>{m.original.text}</span>;
    state = (
      <span className="rstate bad">
        <Icon n="alert" />
        这句没翻译成功，先给你看原文
        <button className="ob strong" onClick={retry}>
          重试
        </button>
      </span>
    );
  } else {
    body = (
      <span key={(r.text ?? '') + (r.refining ? ':q' : ':f')} className="reink">
        <MarkedText text={r.text ?? ''} anns={r.annotations ?? []} m={m as Message} reader={viewer} lang={r.lang} hideMarks={!full} />
      </span>
    );
    showOrigToggle = true;
    if (r.refining)
      state = (
        <span className="rstate">
          <Seal />
          <span className="breathe">细化中</span>
        </span>
      );
    else if (r.fallback)
      state = (
        <span className="rstate warn">
          <Icon n="alert" />
          上下文翻译未完成，先看直译
          <button className="ob strong" onClick={retry}>
            重试
          </button>
        </span>
      );
  }

  // ---------------------------------------------------------------- author: delivery per recipient
  const recips = own ? (Object.keys(m.renderings).length ? Object.keys(m.renderings) : conv.memberIds.filter((id) => id !== m.authorId)) : [];
  const done = (x?: Rendering) => !!x && (x.status === 'same-lang' || (x.status === 'done' && !!x.text));
  const failedR = recips.filter((id) => m.renderings[id]?.status === 'error');
  const allDone = recips.length > 0 && recips.every((id) => done(m.renderings[id]));

  const toggleOrig = () => {
    withFlip(col.current, () => setOrig((o) => !o));
    if (!orig) logEvent('original.expanded', { userId: viewer, convId: m.convId, messageId: m.id }, { lang: srcLang });
  };

  const meta: ReactNode = own ? (
    <div className="meta">
      {local?.state === 'failed' ? (
        <>
          <span className="fail">
            <Icon n="alert" />
            没发出去
          </span>
          <button className="ob strong" onClick={() => resendLocal(local && (m as never))}>
            重试
          </button>
          <button className="ob" onClick={() => discardLocal(m as never)}>
            删除
          </button>
        </>
      ) : local ? (
        <span className="st">发送中</span>
      ) : (
        <>
          {full && recips.length > 0 && (
            <button className="ob" aria-expanded={fan} onClick={() => withFlip(col.current, () => setFan((f) => !f))}>
              {recips.length === 1 ? `${users[recips[0]]?.name ?? '对方'} 读到的版本` : `${recips.length} 人各自读到`}
              <Icon n="chev" className="chevi" />
            </button>
          )}
          {m.voice?.rawTranscript && m.voice.rawTranscript !== m.original.text && (
            <button className="ob" aria-expanded={orig} onClick={toggleOrig}>
              整理前
              <Icon n="chev" className="chevi" />
            </button>
          )}
          {m.versions?.length ? (
            <button className="ob" aria-expanded={vers} onClick={() => withFlip(col.current, () => setVers((v) => !v))}>
              已编辑
              <Icon n="chev" className="chevi" />
            </button>
          ) : null}
          <span className="sp" />
          {!allDone && failedR.length === 0 && (
            <span className="tl" aria-label="正在为每个人翻译">
              {recips.map((id) => (
                <i key={id} className={done(m.renderings[id]) ? 'on' : ''} title={users[id]?.name}>
                  {langTag(m.renderings[id]?.lang ?? users[id]?.nativeLang)}
                </i>
              ))}
            </span>
          )}
          {failedR.length > 0 && (
            <button className="ob strong" onClick={retry}>
              {failedR.length} 人没翻译成功 · 重试
            </button>
          )}
          {allDone && (
            <span className="st">
              <Icon n="check" />
              已送达
            </span>
          )}
        </>
      )}
      <time>{hhmm(m.createdAt)}</time>
    </div>
  ) : (
    <div className="meta">
      {showOrigToggle && (
        <button className="ob" aria-expanded={orig} onClick={toggleOrig}>
          原文 · {langNat(srcLang)}
          <Icon n="chev" className="chevi" />
        </button>
      )}
      {m.versions?.length ? (
        <button className="ob" aria-expanded={vers} onClick={() => withFlip(col.current, () => setVers((v) => !v))}>
          已编辑
          <Icon n="chev" className="chevi" />
        </button>
      ) : null}
      <span className="sp" />
      {full && (
        <button className="ob ask" onClick={() => openPanel('margin', { type: 'ask', messageId: m.id })}>
          <Icon n="ask" />
          问言外
        </button>
      )}
      <time>{hhmm(m.createdAt)}</time>
    </div>
  );

  // ---------------------------------------------------------------- key facts strip (both sides)
  const kf: RenderedKeyFact[] | null = own
    ? (() => {
        const first = recips.map((id) => m.renderings[id]?.keyFacts).find((x) => x?.length);
        if (first) return first;
        return m.keyFacts?.length ? m.keyFacts.map((k) => ({ ...k, target: '', ok: true })) : null;
      })()
    : r?.keyFacts?.length
      ? r.keyFacts
      : null;

  const replyAuthor = replyTarget ? users[replyTarget.authorId] : undefined;
  const replyText = replyTarget ? (replyTarget.authorId === viewer ? replyTarget.original.text : replyTarget.renderings[viewer]?.text || replyTarget.original.text) : '';

  return (
    <div className={cx('row', own ? 'out' : 'in', first && 'first')} data-k={m.id} data-mid={m.id}>
      <div className="avc">{first && !own && <Avatar u={author} />}</div>
      <div className="col" ref={col}>
        {first && !own && (
          <div className="who">
            <b>{author?.name ?? '已离开的成员'}</b>
            {relWord(users, viewer, m.authorId) && <span>{relWord(users, viewer, m.authorId)}</span>}
            {headline(author) && <span className="occ">{headline(author)}</span>}
          </div>
        )}
        <div className="bw">
          <div ref={bubble} className={cx('bubble', local?.state === 'failed' && 'failed', local?.state === 'sending' && 'sending')}>
            {replyTarget && (
              <button
                className="reply-q"
                onClick={() => setUI({ flash: { kind: 'message', id: replyTarget.id, at: Date.now() } })}
                aria-label={`回复 ${replyAuthor?.name ?? ''} 的消息，点一下跳过去`}
              >
                <b>{replyTarget.authorId === viewer ? '你' : replyAuthor?.name}</b>
                <span>{replyText}</span>
              </button>
            )}
            {m.sentVia === 'voice' && m.voice && !local && <VoicePlayer m={m as Message} r={r} own={own} viewer={viewer} author={author} />}
            <div className="tx" lang={own ? srcLang : r?.lang}>
              {body}
            </div>
            {state && <div className="meta">{state}</div>}
            {orig && !own && (
              <div className="orig-body reveal" lang={srcLang}>
                <span className="ol">原文 · {langNat(srcLang)}</span>
                {m.original.text}
              </div>
            )}
            {orig && own && m.voice?.rawTranscript && <RawDiff m={m as Message} />}
            {vers && m.versions?.length ? (
              <div className="orig-body reveal">
                <span className="ol">之前的版本（原文不可变，修改会留下记录）</span>
                {m.versions.map((v, i) => (
                  <div key={i}>
                    <time className="mono">{hhmm(v.createdAt)}</time> {v.text}
                  </div>
                ))}
              </div>
            ) : null}
            {meta}
          </div>
          {!local && <Tools m={m as Message} own={own} full={full} onEdit={() => setEditing(true)} viewer={viewer} text={own ? m.original.text : r?.text || m.original.text} />}
        </div>

        {!own && r?.personaNote && full && (
          <span className="pnote">
            <Icon n="user" />
            {r.personaNote}
          </span>
        )}
        {kf && <KeyFacts facts={kf} own={own} recipient={own && recips.length === 1 ? users[recips[0]] : undefined} />}
        {m.aiAssisted && !local && (
          <button className="tag-ai" onClick={() => toast({ text: own ? '这条用了言外的改写建议。是否让对方看到这个标识，由会话设置决定。' : '发送者采纳了言外的改写建议，意思由发送者确认过。' })}>
            <Seal />
            经 AI 调整语气
            {own && !conv.settings.discloseAiRewrite && <em>· 仅你可见</em>}
          </button>
        )}
        {m.senderNote && (
          <div className="slip pub">
            <div className="slip-h pub">
              <Icon n="pin" />
              {own ? '你' : author?.name} 附的说明
              <span className="sp" />
              <span className="pub-tag">全员可见</span>
            </div>
            <p lang={srcLang}>{m.senderNote}</p>
          </div>
        )}
        {m.sharedNotes?.map((n) => (
          <div key={n.annotation.id} className={cx('slip pub', 'k-' + n.annotation.kind)}>
            <div className="slip-h pub">
              <Avatar u={users[n.sharedBy]} size="xs" />
              {n.sharedBy === viewer ? '你' : users[n.sharedBy]?.name} 分享了言外的解释 · 「<span lang={srcLang}>{n.annotation.source || n.annotation.anchor}</span>」
              <span className="sp" />
              <span className="pub-tag">全员可见</span>
            </div>
            <p className="serif" lang={n.lang}>
              <span className="g" aria-hidden="true">
                {KIND_GLYPH[n.annotation.kind]}{' '}
              </span>
              {n.annotation.explanation.short}
            </p>
          </div>
        ))}
        {full && m.collected?.length ? (
          <button className="tag-dict" onClick={() => openPanel('glossary')}>
            <Seal />
            言外 新收录 <b>{m.collected.length}</b> 条：{m.collected.join(' · ')} →
          </button>
        ) : null}
        {own && fan && <Fan m={m as Message} recips={recips} users={users} conv={conv} />}
      </div>
      <Modal open={editing} onClose={() => setEditing(false)} title="修改这条消息">
        <EditForm m={m as Message} viewer={viewer} onDone={() => setEditing(false)} />
      </Modal>
    </div>
  );
});

function Tools({ m, own, full, onEdit, viewer, text }: { m: Message; own: boolean; full: boolean; onEdit: () => void; viewer: string; text: string }) {
  const b = (icon: Parameters<typeof Icon>[0]['n'], label: string, on: () => void) => (
    <button className="tb" title={label} aria-label={label} onClick={on}>
      <Icon n={icon} />
    </button>
  );
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ text: '已复制' });
    } catch {
      toast({ text: '浏览器没允许复制', tone: 'bad' });
    }
  };
  return (
    <div className="tools">
      {b('reply', '回复', () => {
        const u = getUI();
        setUI({ replyTo: { ...u.replyTo, [m.convId]: m.id } });
        document.querySelector<HTMLTextAreaElement>('.c-ta')?.focus();
      })}
      {!own && full && b('ask', '私下问言外', () => openPanel('margin', { type: 'ask', messageId: m.id }))}
      {b('copy', own ? '复制' : '复制译文', copy)}
      {own && b('pen', '修改', onEdit)}
      {void viewer}
    </div>
  );
}

function EditForm({ m, viewer, onDone }: { m: Message; viewer: string; onDone: () => void }) {
  const [text, setText] = useState(m.original.text);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!text.trim() || text.trim() === m.original.text) return onDone();
        setBusy(true);
        try {
          await api.edit(m.id, viewer, text.trim());
          onDone();
          toast({ text: '已修改，每个人的译文会重新生成' });
        } catch (x) {
          setErr(x instanceof ApiError ? x.message : '修改失败');
        } finally {
          setBusy(false);
        }
      }}
    >
      <p>原文不可变：修改会留下旧版本，所有人都能看到「已编辑」。言外会按新文字为每个人重新翻译。</p>
      <textarea className="inp" rows={4} value={text} onChange={(e) => setText(e.target.value)} data-autofocus aria-label="新的文字" />
      {err && <p className="err-t">{err}</p>}
      <div className="modal-a">
        <button type="button" className="btn ghost" onClick={onDone}>
          取消
        </button>
        <button className="btn pri" disabled={busy || !text.trim()}>
          {busy ? '保存中…' : '保存修改'}
        </button>
      </div>
    </form>
  );
}

function RawDiff({ m }: { m: Message }) {
  const raw = m.voice?.rawTranscript ?? '';
  const spans = [...(m.voice?.removedSpans ?? [])].filter((s) => s.start >= 0 && s.end <= raw.length && s.end > s.start).sort((a, b) => a.start - b.start);
  const out: ReactNode[] = [];
  let p = 0;
  spans.forEach((s, i) => {
    if (s.start < p) return;
    out.push(raw.slice(p, s.start));
    out.push(
      <span key={i} className="tk del" title={REASON[s.reason]}>
        {raw.slice(s.start, s.end)}
      </span>,
    );
    p = s.end;
  });
  out.push(raw.slice(p));
  return (
    <div className="orig-body reveal">
      <span className="ol">整理前（你实际说的）</span>
      {out}
    </div>
  );
}
export const REASON = { filler: '口癖', 'false-start': '说错重来', repeat: '重复', other: '整理用词' } as const;

function KeyFacts({ facts, own, recipient }: { facts: RenderedKeyFact[]; own: boolean; recipient?: User }) {
  const bad = facts.some((f) => !f.ok);
  return (
    <div className={cx('kf', bad && 'has-bad')} role="group" aria-label="关键信息核对">
      <div className="kf-h">
        <Icon n="coin" />
        <span className="kf-ht">
          关键信息 · 原文{facts.some((f) => f.target) ? ' → 译文' : ''}
          {recipient && own ? ` · ${recipient.name} 读到的` : ''}
        </span>
        <span className="pub-tag">双方可见</span>
      </div>
      {facts.map((f, i) => (
        <div key={i} className={cx('kf-row', !f.ok && 'bad')}>
          <span className="kf-k">{KEYFACT_KIND_LABEL[f.kind] ?? f.kind}</span>
          <span className="kf-v">{f.source || f.value}</span>
          {f.target ? <span className="kf-arrow">→</span> : <span />}
          <span className="kf-t">{f.target || (f.source !== f.value ? f.value : '')}</span>
          {!f.ok && (
            <span className="kf-warn">
              <Icon n="alert" />
              译文里没对上这一项，请以原文为准
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

function Fan({ m, recips, users, conv }: { m: Message; recips: string[]; users: Record<string, User>; conv: Conversation }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    ref.current?.querySelectorAll<HTMLElement>('.fan-c').forEach((el, i) => {
      M(el)
        .set({ y: -8 - i * 4, o: 0, s: 0.985 })
        .to({ y: 0, o: 1, s: 1 }, SP.card);
    });
  }, []);
  return (
    <div className="fan" ref={ref}>
      {recips.map((id) => {
        const u = users[id];
        const r = m.renderings[id];
        const n = r?.annotations?.length ?? 0;
        return (
          <div key={id} className="fan-c">
            <div className="fan-h">
              <Avatar u={u} size="xs" />
              <b>{u?.name ?? id}</b>
              <span>
                {m.sentVia === 'voice' ? '听到' : '读到'} {langNat(r?.lang ?? u?.nativeLang)}
              </span>
              {r?.register && <span className="reg">{r.register}</span>}
            </div>
            <div className="fan-t" lang={r?.lang}>
              {!r || r.status === 'pending' ? (
                <span className="shimmer">
                  <i />
                  <i />
                </span>
              ) : r.status === 'error' ? (
                <span className="rstate bad">
                  <Icon n="alert" />
                  翻译失败：{r.error ?? '模型没有返回'}
                </span>
              ) : r.status === 'same-lang' ? (
                <>
                  {m.original.text}
                  <span className="rstate"> · 同语言，原样送达</span>
                </>
              ) : (
                <MarkedText text={r.text ?? ''} anns={r.annotations ?? []} m={m} reader={id} asOther lang={r.lang} hideMarks={!features(conv)} />
              )}
            </div>
            {r?.registerNote && (
              <div className="fan-f">
                <Seal />
                <span>{r.registerNote}</span>
              </div>
            )}
            {r?.personaNote && (
              <div className="fan-f">
                <Icon n="user" />
                <span>{r.personaNote}</span>
              </div>
            )}
            {r?.status === 'done' && (
              <div className="fan-f">
                <span className="g">注</span>
                <span>{n ? `言外给 TA 标了 ${n} 处（点标记看 TA 看到的解释）` : '没有需要为 TA 标注的地方'}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
