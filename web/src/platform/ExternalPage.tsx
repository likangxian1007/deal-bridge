// F16 「在别的软件里聊？」: the conversation happens in WeChat / KakaoTalk; 言外 sits beside it.
// Read: paste (or screenshot) what they sent → translation, marks, subtext, how sure 言外 is.
// Write: draft a reply → pre-send check + key facts → copy it back. 言外 never sends anything itself.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Annotation, ExternalContact, ExternalInterpretResult, ExternalReplyResult } from '@shared/types';
import { useStore, toast } from '../lib/store';
import { useUI, setUI } from '../lib/ui';
import { api, ApiError, logEvent, type ContactInput } from '../lib/api';
import { ANNOTATION_LABEL, CLOSENESS_LABEL, KEYFACT_KIND_LABEL, LANGS, RELATION_LABEL, cx, langNat, langZh } from '../lib/lex';
import { M, SP } from '../lib/motion';
import { Icon, Seal } from '../ui/Icon';
import { Seg } from '../ui/Seg';
import { Modal } from '../ui/overlay';
import { Meter } from '../chat/Marked';
import { copyText, fileToDataUrl } from './util';

const CONTEXT_NOTE = { none: '只有这一句，没有前后文', some: '参考了一些前后文', rich: '参考了你们之前的往来' } as const;
const RISK = { none: '没发现问题', low: '有个小地方可以留意', medium: '可能有点不妥', high: '很可能让对方不舒服' } as const;

export function ExternalPage() {
  const meId = useStore((s) => s.meId)!;
  const me = useStore((s) => s.users[s.meId!]);
  const shared = useUI((u) => u.shared);
  const [contacts, setContacts] = useState<ExternalContact[] | null>(null);
  const [cid, setCid] = useState<string>('');
  const [tab, setTab] = useState<'read' | 'reply'>('read');
  const [editing, setEditing] = useState<ExternalContact | 'new' | null>(null);
  const [theirMessage, setTheirMessage] = useState('');

  useEffect(() => {
    let live = true;
    api.contacts(meId).then(
      (cs) => {
        if (!live) return;
        setContacts(cs);
        setCid((c) => (c && cs.some((x) => x.id === c) ? c : ''));
      },
      () => live && setContacts([]),
    );
    return () => {
      live = false;
    };
  }, [meId]);

  const contact = contacts?.find((c) => c.id === cid);
  const saved = (c: ExternalContact) => {
    setContacts((cs) => [c, ...(cs ?? []).filter((x) => x.id !== c.id)]);
    setCid(c.id);
  };

  return (
    <section className="mepage xpage" aria-label="在别的软件里聊">
      <header className="chat-head">
        <button className="ib back" aria-label="返回会话列表" onClick={() => setUI({ page: 'chat', pane: 'list' })}>
          <Icon n="chevL" />
        </button>
        <div className="head-title" style={{ cursor: 'default' }}>
          <span className="xp-icon" aria-hidden="true">
            <Icon n="share" />
          </span>
          <span className="head-t">
            <b className="head-n">
              <span className="nm">在别的软件里聊？</span>
            </b>
            <small>微信、Kakao 里的消息贴进来，言外 帮你读懂、帮你回</small>
          </span>
        </div>
        <button className="btn sm ghost xp-backbtn" onClick={() => setUI({ page: 'chat' })}>
          回到对话
        </button>
      </header>
      <div className="scroller">
        <div className="me-wrap xp-wrap">
          <div className="xp-who">
            <div className="xp-who-h">
              <span className="lbl">对方是谁</span>
              <small>选一个人，言外 会记住你们的往来，越用越准</small>
            </div>
            <div className="xp-chips" role="radiogroup" aria-label="外部联系人">
              <button className="chip" role="radio" aria-checked={!cid} aria-pressed={!cid} onClick={() => setCid('')}>
                不指定
              </button>
              {contacts?.map((c) => (
                <button key={c.id} className="chip xp-chip" role="radio" aria-checked={cid === c.id} aria-pressed={cid === c.id} onClick={() => setCid(c.id)}>
                  <span className="xp-chip-n" lang={c.nativeLang}>
                    {c.name}
                  </span>
                  {c.nativeLang && <span className="xp-chip-l">{langZh(c.nativeLang)}</span>}
                </button>
              ))}
              <button className="chip xp-add" onClick={() => setEditing('new')}>
                <Icon n="plus" />
                新建联系人
              </button>
            </div>
            {contact && (
              <div className="xp-card">
                <span className="xp-card-t">
                  <b lang={contact.nativeLang}>{contact.name}</b>
                  <small>
                    {[
                      contact.nativeLang ? `母语${langZh(contact.nativeLang)}` : '语言未知',
                      contact.relation ? `你是 TA 的${RELATION_LABEL[contact.relation.kind]} · ${CLOSENESS_LABEL[contact.relation.closeness]}` : '',
                      contact.history?.length ? `记住了 ${contact.history.length} 条往来` : '还没有往来记录',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                  {contact.persona && <span className="xp-persona">{contact.persona}</span>}
                </span>
                <button className="btn sm ghost" onClick={() => setEditing(contact)}>
                  <Icon n="pen" />
                  编辑
                </button>
              </div>
            )}
          </div>

          <Seg
            full
            className="xp-tabs"
            label="读还是写"
            value={tab}
            options={[
              { v: 'read', label: '读懂 TA 的话' },
              { v: 'reply', label: '帮我回' },
            ]}
            onChange={(v) => setTab(v as 'read' | 'reply')}
          />

          <div hidden={tab !== 'read'}>
            <ReadPane
              meId={meId}
              contact={contact}
              shared={shared}
              onReply={(src) => {
                setTheirMessage(src);
                setTab('reply');
              }}
              onContactChanged={() => contact && api.contacts(meId).then(setContacts, () => {})}
            />
          </div>
          <div hidden={tab !== 'reply'}>
            <ReplyPane meId={meId} myLang={me?.nativeLang ?? 'zh'} contact={contact} theirMessage={theirMessage} setTheirMessage={setTheirMessage} />
          </div>

          <p className="xp-foot">
            <Icon n="lock" />
            言外 从不替你在别的软件里发消息，也不会读取你没贴进来的内容。联系人档案只有你自己看得到。
          </p>
        </div>
      </div>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? '新建联系人' : '编辑联系人'}>
        {editing && (
          <ContactForm
            meId={meId}
            initial={editing === 'new' ? null : editing}
            onSaved={(c) => {
              saved(c);
              setEditing(null);
            }}
            onDeleted={(id) => {
              setContacts((cs) => (cs ?? []).filter((x) => x.id !== id));
              setCid('');
              setEditing(null);
            }}
            onCancel={() => setEditing(null)}
          />
        )}
      </Modal>
    </section>
  );
}

// ---------------------------------------------------------------- read
function ReadPane({
  meId,
  contact,
  shared,
  onReply,
  onContactChanged,
}: {
  meId: string;
  contact?: ExternalContact;
  shared: { text: string; at: number } | null;
  onReply: (source: string) => void;
  onContactChanged: () => void;
}) {
  const [text, setText] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [context, setContext] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<ExternalInterpretResult | null>(null);
  const [problem, setProblem] = useState<{ kind: 'vision' | 'error'; msg: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const ocr = useStore((s) => s.ocr);
  const VISION_MSG = '现在的模型还读不了截图里的字。请把那段文字复制过来粘贴（手机上长按截图里的文字，一般可以直接选中复制）。';

  // text handed over by the system share sheet
  useEffect(() => {
    if (shared?.text) {
      setText(shared.text);
      setUI({ shared: null });
    }
  }, [shared]);

  const takeImage = async (f: File | null | undefined) => {
    if (!f || !f.type.startsWith('image/')) return;
    if (f.size > 8 * 1024 * 1024) {
      toast({ text: '截图太大了（超过 8 MB），裁一下再试', tone: 'bad' });
      return;
    }
    setImage(await fileToDataUrl(f));
    setProblem(ocr ? null : { kind: 'vision', msg: VISION_MSG });
  };

  const go = async () => {
    if (!text.trim() && !image) return;
    // no OCR on this server: say so right away instead of sending the picture for a guaranteed 422
    if (image && !text.trim() && !ocr) {
      setProblem({ kind: 'vision', msg: VISION_MSG });
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const r = await api.interpret({ userId: meId, contactId: contact?.id, text: text.trim() || undefined, imageDataUrl: image ?? undefined, context: context.trim() || undefined });
      setRes(r);
      if (contact) onContactChanged();
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) setProblem({ kind: 'vision', msg: VISION_MSG });
      else if (e instanceof ApiError && e.status === 413) setProblem({ kind: 'error', msg: '太长了：一次最多 4000 字，挑最要紧的几句贴进来。' });
      else setProblem({ kind: 'error', msg: e instanceof ApiError && e.status === 0 ? '连不上服务器，稍后再试' : '言外 这次没解读出来，再试一次' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="xp-pane">
      <label className="field">
        TA 发来的消息
        <textarea
          className="inp xp-ta"
          rows={4}
          value={text}
          maxLength={4000}
          placeholder="从微信、Kakao 里长按复制，粘贴到这里。也可以直接粘贴截图。"
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/'));
            if (f) {
              e.preventDefault();
              takeImage(f);
            }
          }}
        />
      </label>
      <div className="xp-row">
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => takeImage(e.target.files?.[0])} />
        <button className="btn sm sec" type="button" onClick={() => file.current?.click()}>
          <Icon n="plus" />
          上传截图
        </button>
        {image && (
          <span className="xp-thumb">
            <img src={image} alt="待解读的截图" />
            <button className="ib xs" aria-label="去掉截图" onClick={() => setImage(null)}>
              <Icon n="close" />
            </button>
          </span>
        )}
      </div>
      <label className="field">
        背景（可选）
        <input className="inp" value={context} maxLength={300} onChange={(e) => setContext(e.target.value)} placeholder="例如：这是我们第三次谈价，上次 TA 嫌贵" />
      </label>
      <div className="xp-go">
        <button className="btn zhu" disabled={busy || (!text.trim() && !image)} onClick={go}>
          {busy ? '言外 正在读…' : '帮我读懂'}
        </button>
      </div>
      {problem && (
        <div className={cx('xp-problem', problem.kind)} role="alert">
          <Icon n={problem.kind === 'vision' ? 'eyeOff' : 'alert'} />
          <span>{problem.msg}</span>
        </div>
      )}
      {busy && <div className="xp-sk" aria-busy="true" />}
      {res && !busy && <InterpretCard r={res} onReply={() => onReply(res.source)} />}
    </div>
  );
}

function marked(text: string, anns: Annotation[]) {
  const spans = anns.filter((a) => a.start >= 0 && a.end > a.start && a.end <= text.length).sort((a, b) => a.start - b.start);
  const out: React.ReactNode[] = [];
  let at = 0;
  spans.forEach((a, i) => {
    if (a.start < at) return;
    if (a.start > at) out.push(text.slice(at, a.start));
    out.push(
      <mark key={i} className={cx('xp-mark', `k-${a.kind}`)} title={a.title}>
        {text.slice(a.start, a.end)}
      </mark>,
    );
    at = a.end;
  });
  out.push(text.slice(at));
  return out;
}

function InterpretCard({ r, onReply }: { r: ExternalInterpretResult; onReply: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current) M(ref.current).set({ y: 10, o: 0 }).to({ y: 0, o: 1 }, SP.card);
  }, [r]);
  const bad = r.keyFacts.some((k) => !k.ok);
  return (
    <div ref={ref} className="card xp-res" aria-live="polite">
      <div className="xp-res-h">
        <Seal size="md" />
        <b>言外 的解读</b>
        <Meter c={r.confidence} />
        <span className={cx('pill', r.contextLevel === 'none' ? 'warn' : 'zhu', 'xp-ctx')}>{CONTEXT_NOTE[r.contextLevel]}</span>
      </div>
      <p className="xp-tr" lang={r.lang}>
        {marked(r.translation, r.annotations)}
      </p>
      {r.gist && (
        <p className="xp-gist">
          <span className="lbl">TA 想说的</span>
          {r.gist}
        </p>
      )}
      {r.missingContext && (
        <p className="xp-miss">
          <Icon n="ask" />
          <span>
            {r.missingContext}
            <small>贴上前后几句会更准。</small>
          </span>
        </p>
      )}
      {r.annotations.length > 0 && (
        <ul className="xp-anns">
          {r.annotations.map((a) => (
            <li key={a.id} className="xp-ann">
              <span className={cx('xp-kind', `k-${a.kind}`)}>{ANNOTATION_LABEL[a.kind]}</span>
              <span className="xp-ann-t">
                <b>
                  {a.title}
                  {a.source && <span className="xp-src">「{a.source}」</span>}
                </b>
                <span>{a.explanation.short}</span>
                {a.readings && a.readings.length > 1 && (
                  <span className="xp-readings">
                    {a.readings.map((rd, i) => (
                      <span key={i}>
                        {i === 0 ? '最可能：' : '也可能：'}
                        {rd.meaning}
                      </span>
                    ))}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {r.keyFacts.length > 0 && (
        <div className={cx('kf', bad && 'has-bad')} role="group" aria-label="关键信息核对">
          <div className="kf-h">
            <Icon n="coin" />
            关键信息 · 原文 → 译文
          </div>
          {r.keyFacts.map((f, i) => (
            <div key={i} className={cx('kf-row', !f.ok && 'bad')}>
              <span className="kf-k">{KEYFACT_KIND_LABEL[f.kind] ?? f.kind}</span>
              <span className="kf-v">{f.source || f.value}</span>
              {f.target ? <span className="kf-arrow">→</span> : <span />}
              <span className="kf-t">{f.target}</span>
              {!f.ok && (
                <span className="kf-warn">
                  <Icon n="alert" />
                  译文里没对上这一项，请以原文为准
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      <details className="xp-orig">
        <summary>
          原文 · {langNat(r.sourceLang)}
          {r.ocr ? ' · 从截图识别' : ''}
        </summary>
        <p lang={r.sourceLang}>{r.source}</p>
      </details>
      <div className="xp-res-a">
        {r.replyHint && (
          <span className="xp-hint">
            <span className="lbl">可以这样回</span>
            {r.replyHint}
          </span>
        )}
        <button className="btn sec" onClick={onReply}>
          <Icon n="reply" />
          帮我回这句
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- reply
function ReplyPane({
  meId,
  myLang,
  contact,
  theirMessage,
  setTheirMessage,
}: {
  meId: string;
  myLang: string;
  contact?: ExternalContact;
  theirMessage: string;
  setTheirMessage: (s: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const [context, setContext] = useState('');
  const [target, setTarget] = useState('ko');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<ExternalReplyResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const needLang = !contact?.nativeLang;

  const go = async () => {
    if (!draft.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      setRes(
        await api.externalReply({
          userId: meId,
          contactId: contact?.id,
          draft: draft.trim(),
          theirMessage: theirMessage.trim() || undefined,
          context: context.trim() || undefined,
          targetLang: needLang ? target : undefined,
        }),
      );
    } catch (e) {
      setErr(e instanceof ApiError && e.status === 0 ? '连不上服务器，稍后再试' : '言外 这次没检查出来。你写的话照样可以自己复制过去。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="xp-pane">
      <label className="field">
        回复的是哪句（可选）
        <textarea className="inp xp-ta sm" rows={2} value={theirMessage} maxLength={2000} onChange={(e) => setTheirMessage(e.target.value)} placeholder="把 TA 的那句贴过来，言外 能更准地判断语气" />
      </label>
      <label className="field">
        你想说的话（用{langZh(myLang)}写就行）
        <textarea className="inp xp-ta" rows={4} value={draft} maxLength={2000} onChange={(e) => setDraft(e.target.value)} placeholder="例如：价格可以再商量，但 300 个起订量真的做不了" />
      </label>
      <div className="xp-row wrap">
        {needLang && (
          <label className="field xp-lang">
            翻译成
            <select className="inp" value={target} onChange={(e) => setTarget(e.target.value)}>
              {LANGS.filter((l) => l !== myLang).map((l) => (
                <option key={l} value={l}>
                  {langNat(l)}（{langZh(l)}）
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field xp-ctxf">
          背景（可选）
          <input className="inp" value={context} maxLength={300} onChange={(e) => setContext(e.target.value)} placeholder="例如：第一次合作，TA 比我年长" />
        </label>
      </div>
      <div className="xp-go">
        <button className="btn zhu" disabled={busy || !draft.trim()} onClick={go}>
          {busy ? '言外 正在检查…' : '检查并翻译'}
        </button>
      </div>
      {err && (
        <div className="xp-problem error" role="alert">
          <Icon n="alert" />
          <span>{err}</span>
        </div>
      )}
      {busy && <div className="xp-sk" aria-busy="true" />}
      {res && !busy && <ReplyCard r={res} meId={meId} contact={contact} onRetry={go} />}
    </div>
  );
}

/** Show what will be copied, with any fragment left in the source language marked 〔未译：…〕. */
function OutText({ text, untranslated }: { text: string; untranslated: string[] }) {
  if (!untranslated.length) return <>{text}</>;
  const alts = untranslated.map((u) => u.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')).join('|');
  const re = new RegExp('(' + alts + ')', 'g');
  return (
    <>
      {text.split(re).map((part, i) =>
        untranslated.includes(part) ? (
          <mark key={i} className="xp-untr" lang="zh">
            〔未译：{part}〕
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

/**
 * 帮我回 · 写 result (docs/ui/spec.md §6.1). The check, the 普通机翻 vs 言外 comparison, "X 会读到" and the copy
 * button all read the same `out` string of one server result, so they can never disagree.
 */
function ReplyCard({ r, meId, contact, onRetry }: { r: ExternalReplyResult; meId: string; contact?: ExternalContact; onRetry: () => void }) {
  const contactId = contact?.id;
  const [view, setView] = useState<'draft' | 'rewrite'>('draft');
  const commits = [...(r.meaningCheck?.newCommitments ?? []), ...(r.meaningCheck?.keyFactsChanged ?? [])];
  const [ok, setOk] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current) M(ref.current).set({ y: 10, o: 0 }).to({ y: 0, o: 1 }, SP.card);
    setView('draft');
    setOk(false);
  }, [r]);
  const useRewrite = view === 'rewrite' && !!r.translation.rewrite;
  // the one text everything below shows and copies
  const out = useRewrite ? r.translation.rewrite! : r.translation.draft;
  const missing = useRewrite ? r.translation.rewriteMissing ?? [] : r.translation.draftMissing;
  const untranslated = (useRewrite ? r.translation.rewriteUntranslated : r.translation.draftUntranslated) ?? [];
  const contrasts = (useRewrite ? r.contrasts?.rewrite : r.contrasts?.draft) ?? [];
  const needsConfirm = useRewrite && commits.length > 0 && !ok;
  const cantCopy = !out.trim() || untranslated.length > 0;
  const who = contact?.name ?? 'TA';

  return (
    <div ref={ref} className="card xp-res" aria-live="polite">
      <div className="xp-res-h">
        <Seal size="md" />
        <b>发出去之前</b>
        <span className={cx('pill', r.risk === 'none' ? 'ok' : r.risk === 'low' ? 'zhu' : r.risk === 'medium' ? 'warn' : 'bad')}>{RISK[r.risk]}</span>
      </div>
      {r.issues.length > 0 && (
        <ul className="xp-issues">
          {r.issues.map((i, n) => (
            <li key={n}>
              <b>「{i.span}」</b>
              <span>
                {i.problem}
                <small>{i.why}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
      {r.rewrite && (
        <Seg
          full
          label="用哪个版本"
          value={view}
          options={[
            { v: 'draft', label: '按我写的' },
            { v: 'rewrite', label: '用 言外 的建议' },
          ]}
          onChange={(v) => setView(v as 'draft' | 'rewrite')}
        />
      )}
      {useRewrite && <p className="xp-rw">{r.rewrite}</p>}
      {useRewrite && commits.length > 0 && (
        <label className="xp-commit">
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />
          <span>
            <b>建议里出现了你原来没说的条件：</b>
            {commits.join('；')}
            <small>确认这是你愿意答应的，才能复制这一版。</small>
          </span>
        </label>
      )}
      <div className="xp-out">
        <div className="xp-to">
          <span className="xp-av" aria-hidden="true" lang={contact?.nativeLang}>
            {[...who][0]}
          </span>
          <span className="xp-to-t">
            <b>
              <span lang={contact?.nativeLang}>{who}</span> 会读到（{langZh(r.translation.lang)}）
            </b>
            {r.register && (
              <small>
                口吻：{r.register.label}
                {r.register.why ? ` · ${r.register.why}` : ''}
              </small>
            )}
          </span>
        </div>
        <p lang={r.translation.lang}>
          <OutText text={out} untranslated={untranslated} />
        </p>
        {contrasts.length > 0 && (
          <dl className="xp-cmp" aria-label="普通机翻和 言外 的对照">
            <div className="xp-cmp-h" aria-hidden="true">
              <span>你写的</span>
              <span>普通机翻</span>
              <span>言外译为</span>
            </div>
            {contrasts.map((c) => (
              <div key={c.span} className="xp-cmp-r">
                <dt>{c.span}</dt>
                <dd className="plain" lang={r.translation.lang}>
                  <s>{c.plain}</s>
                </dd>
                <dd className="ours" lang={r.translation.lang}>
                  {c.ours}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {missing.length > 0 && (
          <span className="kf-warn">
            <Icon n="alert" />
            译文里没找到这些数字：{missing.join('、')}，复制前请核对
          </span>
        )}
      </div>
      {cantCopy && (
        <div className="xp-problem" role="status">
          <Icon n="alert" />
          <span>
            {untranslated.length
              ? `有一段没译出来（${untranslated.map((u) => `「${u}」`).join('')}）。复制出去会夹着中文，${who} 读不懂，所以这次不给复制。`
              : '这次没拿到译文，所以不给复制。'}
            <button className="ob" onClick={onRetry}>
              重新检查
            </button>
          </span>
        </div>
      )}
      <div className="xp-res-a">
        <span className="xp-hint muted">复制后回到微信或 Kakao，粘贴、发送都由你来。</span>
        <button
          className="btn zhu"
          disabled={needsConfirm || cantCopy}
          onClick={async () => {
            const done = await copyText(out);
            if (done) {
              logEvent('external.reply_copied', { userId: meId }, { contactId, text: out, version: useRewrite ? 'rewrite' : 'draft', lang: r.translation.lang, risk: r.risk });
              toast({ text: '已复制：回到聊天软件里粘贴发送' });
            } else toast({ text: '复制不了，请长按译文手动复制', tone: 'bad' });
          }}
        >
          <Icon n="copy" />
          复制{who === 'TA' ? '' : `给 ${who} 的`}译文
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- contact form
function ContactForm({
  meId,
  initial,
  onSaved,
  onDeleted,
  onCancel,
}: {
  meId: string;
  initial: ExternalContact | null;
  onSaved: (c: ExternalContact) => void;
  onDeleted: (id: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [lang, setLang] = useState(initial?.nativeLang ?? '');
  const [kind, setKind] = useState<string>(initial?.relation?.kind ?? '');
  const [close, setClose] = useState<string>(initial?.relation?.closeness ?? 'formal');
  const [persona, setPersona] = useState(initial?.persona ?? '');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="xp-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        const b: ContactInput = {
          name: name.trim(),
          nativeLang: lang || undefined,
          relation: kind ? { kind: kind as 'senior' | 'peer' | 'junior', closeness: close as 'formal' | 'friendly' | 'close' } : null,
          persona: persona.trim(),
        };
        try {
          onSaved(initial ? await api.patchContact(meId, initial.id, b) : await api.createContact(meId, b));
        } catch {
          toast({ text: '没保存成功', tone: 'bad' });
        } finally {
          setBusy(false);
        }
      }}
    >
      <p>只有你自己看得到。言外 用它来判断该多客气、术语该怎么译。</p>
      <label className="field">
        怎么称呼 TA
        <input className="inp" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="例如 首尔的金社长" data-autofocus />
      </label>
      <label className="field">
        TA 的母语
        <select className="inp" value={lang} onChange={(e) => setLang(e.target.value)}>
          <option value="">不确定（言外 从消息里判断）</option>
          {LANGS.map((l) => (
            <option key={l} value={l}>
              {langNat(l)}（{langZh(l)}）
            </option>
          ))}
        </select>
      </label>
      <div className="field">
        你是 TA 的
        <Seg
          full
          label="你是 TA 的"
          value={kind}
          options={[
            { v: '', label: '不设' },
            { v: 'senior', label: RELATION_LABEL.senior },
            { v: 'peer', label: RELATION_LABEL.peer },
            { v: 'junior', label: RELATION_LABEL.junior },
          ]}
          onChange={setKind}
        />
      </div>
      {kind && (
        <div className="field">
          熟悉程度
          <Seg
            full
            label="熟悉程度"
            value={close}
            options={(['formal', 'friendly', 'close'] as const).map((v) => ({ v, label: CLOSENESS_LABEL[v] }))}
            onChange={setClose}
          />
        </div>
      )}
      <label className="field">
        TA 是做什么的（可选）
        <textarea className="inp" rows={2} value={persona} maxLength={300} onChange={(e) => setPersona(e.target.value)} placeholder="例如：首尔网店的采购，第一次合作" />
      </label>
      <div className="modal-a">
        {initial && (
          <button
            type="button"
            className="btn danger xp-del"
            onClick={async () => {
              try {
                await api.deleteContact(meId, initial.id);
                onDeleted(initial.id);
              } catch {
                toast({ text: '没删掉', tone: 'bad' });
              }
            }}
          >
            <Icon n="trash" />
            删除
          </button>
        )}
        <button type="button" className="btn ghost" onClick={onCancel}>
          取消
        </button>
        <button className="btn pri" disabled={!name.trim() || busy}>
          保存
        </button>
      </div>
    </form>
  );
}
