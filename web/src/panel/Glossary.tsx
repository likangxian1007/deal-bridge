// 词典: the conversation's shared glossary. Members' edits lock an entry; 言外 may then only suggest.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AnnotationKind, Conversation, GlossaryEntry, User } from '../lib/types';
import { useStore, putConversation, toast } from '../lib/store';
import { api, ApiError } from '../lib/api';
import { useUI, setUI } from '../lib/ui';
import { ANNOTATION_LABEL, KIND_GLYPH, KIND_ORDER, langTag, langZh, relTime, cx } from '../lib/lex';
import { snapRects, playFlip, SP, replay } from '../lib/motion';
import { features } from '../chat/MessageRow';
import { Icon, Seal } from '../ui/Icon';
import { Modal } from '../ui/overlay';

type Filter = 'all' | AnnotationKind | 'locked' | 'preset';

export function Glossary({ conv }: { conv: Conversation }) {
  const meId = useStore((s) => s.meId)!;
  const users = useStore((s) => s.users);
  const flash = useUI((u) => u.flash);
  const [q, setQ] = useState('');
  const [f, setF] = useState<Filter>('all');
  const [form, setForm] = useState<{ entry?: GlossaryEntry } | null>(null);
  const [hist, setHist] = useState<string | null>(null);
  const [del, setDel] = useState<GlossaryEntry | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const langs = useMemo(() => [...new Set(conv.memberIds.map((id) => users[id]?.nativeLang).filter(Boolean) as string[])], [conv.memberIds, users]);
  const me = users[meId];

  const entries = conv.glossary.filter((g) => !g.removed);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: entries.length, locked: entries.filter((g) => g.lockedBy).length, preset: entries.filter((g) => g.preset).length };
    for (const g of entries) c[g.kind] = (c[g.kind] ?? 0) + 1;
    return c;
  }, [entries]);
  const shown = entries
    .filter((g) => (f === 'all' ? true : f === 'locked' ? !!g.lockedBy : f === 'preset' ? !!g.preset : g.kind === f))
    .filter((g) => {
      const t = q.trim().toLowerCase();
      if (!t) return true;
      return g.term.toLowerCase().includes(t) || Object.values(g.meanings).some((m) => m.toLowerCase().includes(t)) || (g.note ?? '').toLowerCase().includes(t);
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);

  // list FLIP when the set or order changes (filter, search, live updates)
  const order = shown.map((g) => g.id + ':' + g.version).join();
  const rects = useRef(snapRects(null));
  useLayoutEffect(() => {
    playFlip(list.current, rects.current, SP.snap);
  }, [order]);
  const snap = () => {
    rects.current = snapRects(list.current);
  };

  useEffect(() => {
    if (!flash || flash.kind !== 'entry') return;
    setF('all');
    setQ('');
    requestAnimationFrame(() => {
      const el = list.current?.querySelector<HTMLElement>(`[data-k="${CSS.escape(flash.id)}"]`);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      replay(el, 'hl');
    });
    setUI({ flash: null });
  }, [flash]);

  if (!features(conv))
    return (
      <div className="empty-b">
        <b>这个会话没有共享词典</b>
        <p>实验条件 {conv.settings.condition} 下不收录、不标注词条。</p>
      </div>
    );

  const remove = async (g: GlossaryEntry) => {
    setDel(null);
    snap();
    putConversation({ ...conv, glossary: conv.glossary.map((x) => (x.id === g.id ? { ...x, removed: true } : x)) });
    try {
      await api.deleteGlossary(conv.id, g.id, meId);
      toast({
        text: `已删除「${g.term}」`,
        action: {
          label: '撤销',
          run: async () => {
            try {
              await api.restoreGlossary(conv.id, g.id);
            } catch {
              toast({ text: '没撤销成功', tone: 'bad' });
            }
          },
        },
      });
    } catch {
      putConversation(conv);
      toast({ text: '删除失败', tone: 'bad' });
    }
  };

  const filters: { v: Filter; label: string }[] = [
    { v: 'all', label: '全部' },
    ...KIND_ORDER.filter((k) => counts[k]).map((k) => ({ v: k as Filter, label: ANNOTATION_LABEL[k] })),
    ...(counts.preset ? [{ v: 'preset' as Filter, label: '预置' }] : []),
    { v: 'locked', label: '人工锁定' },
  ];

  return (
    <>
      <div className="d-top">
        <label className="search">
          <Icon n="search" />
          <input value={q} onChange={(e) => (snap(), setQ(e.target.value))} placeholder="搜词条或释义" aria-label="搜索词典" />
          {q && (
            <button className="ib xs" onClick={() => (snap(), setQ(''))} aria-label="清空搜索">
              <Icon n="close" />
            </button>
          )}
        </label>
        <button className="btn sm pri" onClick={() => setForm({})}>
          <Icon n="plus" />
          新词条
        </button>
      </div>
      <div className="chips filt" role="group" aria-label="按类型筛选">
        {filters.map((x) => (
          <button key={x.v} className="chip" aria-pressed={f === x.v} onClick={() => (snap(), setF(x.v))}>
            {x.label}
            {counts[x.v] ? <span className="mono" style={{ opacity: 0.6 }}>{counts[x.v]}</span> : null}
          </button>
        ))}
      </div>
      {form && !form.entry && <EntryForm conv={conv} langs={langs} me={me} onDone={() => setForm(null)} onBefore={snap} />}
      <div className="dlist" ref={list}>
        {shown.length === 0 && !form && (
          <div className="empty-s">
            {entries.length === 0
              ? '词典还是空的。聊天里出现的行业术语、专有名词和网络用语，言外会自动收进来；你也可以手动加，加过的词条会人工锁定。'
              : '没有符合条件的词条。'}
          </div>
        )}
        {shown.map((g) =>
          form?.entry?.id === g.id ? (
            <div key={g.id} data-k={g.id}>
              <EntryForm conv={conv} langs={langs} me={me} entry={g} onDone={() => setForm(null)} onBefore={snap} />
            </div>
          ) : (
            <Row
              key={g.id}
              g={g}
              conv={conv}
              users={users}
              meId={meId}
              langs={langs}
              hist={hist === g.id}
              onHist={() => (snap(), setHist((h) => (h === g.id ? null : g.id)))}
              onEdit={() => setForm({ entry: g })}
              onDelete={() => setDel(g)}
            />
          ),
        )}
      </div>
      <p className="d-foot">
        <Icon n="lock" />
        人改过的词条会锁定，言外不再覆盖，只会给建议。
      </p>
      <Modal open={!!del} onClose={() => setDel(null)} title={`删除「${del?.term ?? ''}」？`}>
        <p>群里所有人的词典里都会少掉这一条，言外以后也不会再按它来解释。删除后几秒内可以撤销。</p>
        <div className="modal-a">
          <button className="btn ghost" onClick={() => setDel(null)} data-autofocus>
            取消
          </button>
          <button className="btn danger" onClick={() => del && remove(del)}>
            删除
          </button>
        </div>
      </Modal>
    </>
  );
}

function Row({
  g,
  conv,
  users,
  meId,
  langs,
  hist,
  onHist,
  onEdit,
  onDelete,
}: {
  g: GlossaryEntry;
  conv: Conversation;
  users: Record<string, User>;
  meId: string;
  langs: string[];
  hist: boolean;
  onHist: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const fresh = g.source === 'ai' && !g.lockedBy && Date.now() - g.createdAt < 10 * 60_000;
  const myLang = users[meId]?.nativeLang;
  const order = [myLang, ...langs.filter((l) => l !== myLang), ...Object.keys(g.meanings).filter((l) => !langs.includes(l) && l !== myLang)].filter(Boolean) as string[];
  const ms = order.filter((l) => g.meanings[l]);
  const revert = async (v: number) => {
    try {
      await api.revertGlossary(conv.id, g.id, meId, v);
      toast({ text: `已恢复到 v${v}（会生成新版本，旧记录保留）` });
    } catch (e) {
      toast({ text: e instanceof ApiError ? e.message : '恢复失败', tone: 'bad' });
    }
  };
  const acceptSug = async () => {
    if (!g.suggestion) return;
    try {
      await api.patchGlossary(conv.id, g.id, { userId: meId, baseVersion: g.version, meanings: g.suggestion.meanings, note: g.suggestion.note ?? g.note });
      toast({ text: '已采纳言外的建议' });
    } catch (e) {
      toast({ text: e instanceof ApiError && e.status === 409 ? '有人刚改过，刷新后再看' : '没保存成功', tone: 'bad' });
    }
  };
  const dropSug = async () => {
    try {
      await api.patchGlossary(conv.id, g.id, { userId: meId, baseVersion: g.version });
    } catch {
      toast({ text: '没保存成功', tone: 'bad' });
    }
  };
  return (
    <div className={cx('drow', 'k-' + g.kind, fresh && 'fresh')} data-k={g.id}>
      <div className="d-main">
        <div className="d-term">
          <b lang={g.lang}>{g.term}</b>
          <span className="d-type">
            <span className="g">{KIND_GLYPH[g.kind]}</span>
            {ANNOTATION_LABEL[g.kind]}
          </span>
          {g.preset && <span className="d-type">预置</span>}
          {fresh && <span className="new">新</span>}
        </div>
        {ms.length > 0 ? (
          <div className="d-def">
            {ms.map((l) => (
              <span key={l} className="ml" lang={l}>
                <i>{langTag(l)}</i>
                <span>{g.meanings[l]}</span>
              </span>
            ))}
          </div>
        ) : (
          <div className="d-def">还没有释义</div>
        )}
        {g.note && <div className="d-note">{g.note}</div>}
        <div className={cx('d-src', g.lockedBy && 'locked')}>
          {g.lockedBy ? (
            <>
              <Icon n="lock" />
              {g.lockedBy === meId ? '你' : users[g.lockedBy]?.name ?? '成员'} 改过 · 人工锁定
            </>
          ) : g.preset ? (
            <>预置的行业术语</>
          ) : g.source === 'ai' ? (
            <>
              <Seal />
              言外 从对话里收录
            </>
          ) : (
            <>{users[g.createdBy]?.name ?? '成员'} 添加</>
          )}
          <span>· v{g.version}</span>
          <span>· {relTime(g.updatedAt)}</span>
        </div>
        {g.suggestion && (
          <div className="d-sug">
            <div className="slip-h" style={{ marginBottom: 2 }}>
              <Seal />
              言外 建议更新（词条已锁定，不会自动改）
            </div>
            {Object.entries(g.suggestion.meanings).map(([l, m]) => (
              <div key={l} lang={l}>
                <span className="mono" style={{ fontSize: 11, color: 'var(--ink-3)' }}>
                  {langTag(l)}
                </span>{' '}
                {m}
              </div>
            ))}
            <div className="slip-a">
              <button className="btn sm sec" onClick={acceptSug}>
                采纳
              </button>
              <button className="btn sm ghost" onClick={dropSug}>
                保持现在的
              </button>
            </div>
          </div>
        )}
        {hist && (
          <div className="d-hist reveal">
            {g.history.length === 0 && <div className="d-hist-i">只有当前版本（言外收录后还没人改过）</div>}
            {[...g.history].reverse().map((h) => (
              <div key={h.version} className="d-hist-i">
                <span className="v">v{h.version}</span>
                <span className="tx3">
                  {h.term} · {Object.entries(h.meanings).map(([l, m]) => `${langTag(l)} ${m}`).join(' / ')}
                  <small>
                    {users[h.editedBy]?.name ?? (h.editedBy === 'ai' ? '言外' : '成员')} · {relTime(h.at)}
                  </small>
                </span>
                {h.version !== g.version && (
                  <button className="btn sm ghost" onClick={() => revert(h.version)}>
                    恢复
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="d-act">
        <button className="ib xs" onClick={onEdit} aria-label={`编辑「${g.term}」`} title="编辑">
          <Icon n="pen" />
        </button>
        <button className="ib xs" onClick={onHist} aria-label={`「${g.term}」的修改记录`} aria-pressed={hist} title="修改记录">
          <Icon n="history" />
        </button>
        <button className="ib xs" onClick={onDelete} aria-label={`删除「${g.term}」`} title="删除">
          <Icon n="trash" />
        </button>
      </div>
    </div>
  );
}

function EntryForm({ conv, langs, me, entry, onDone, onBefore }: { conv: Conversation; langs: string[]; me?: User; entry?: GlossaryEntry; onDone: () => void; onBefore: () => void }) {
  const [term, setTerm] = useState(entry?.term ?? '');
  const [kind, setKind] = useState<AnnotationKind>(entry?.kind ?? 'term');
  const [meanings, setMeanings] = useState<Record<string, string>>(() => ({ ...(entry?.meanings ?? {}) }));
  const [note, setNote] = useState(entry?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [conflict, setConflict] = useState<GlossaryEntry | null>(null);
  const [exists, setExists] = useState<GlossaryEntry | null>(null);
  const base = useRef(entry?.version);
  const allLangs = [...new Set([...langs, ...Object.keys(meanings)])];

  const save = async (force?: boolean) => {
    if (!term.trim()) return setErr('词条不能为空');
    setBusy(true);
    setErr('');
    const clean = Object.fromEntries(Object.entries(meanings).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]));
    try {
      onBefore();
      if (entry) await api.patchGlossary(conv.id, entry.id, { userId: me!.id, baseVersion: force ? undefined : base.current, term: term.trim(), meanings: clean, note: note.trim(), kind });
      else await api.addGlossary(conv.id, { userId: me!.id, term: term.trim(), kind, meanings: clean, note: note.trim() || undefined, lang: me?.nativeLang ?? 'zh' });
      onDone();
      toast({ text: entry ? '已保存，词条已人工锁定' : '已加入词典，词条已人工锁定' });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.body?.current) {
        if (entry) setConflict(e.body.current);
        else setExists(e.body.current);
      } else setErr(e instanceof ApiError ? e.message : '保存失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="dform"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onDone())}
    >
      <div className="row2">
        <label className="field">
          词条
          <input className="inp" value={term} onChange={(e) => setTerm(e.target.value)} autoFocus placeholder="例如 信保、克重、수고하셨습니다" lang={entry?.lang ?? me?.nativeLang} />
        </label>
        <label className="field">
          类型
          <select className="inp" value={kind} onChange={(e) => setKind(e.target.value as AnnotationKind)}>
            {KIND_ORDER.map((k) => (
              <option key={k} value={k}>
                {ANNOTATION_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {allLangs.map((l) => (
        <label key={l} className="field">
          {langZh(l)}释义
          <textarea
            className="inp"
            rows={1}
            lang={l}
            value={meanings[l] ?? ''}
            onChange={(e) => setMeanings((m) => ({ ...m, [l]: e.target.value }))}
            placeholder={l === me?.nativeLang ? '用你的话说它是什么意思' : '可以留空，言外会补上建议'}
          />
        </label>
      ))}
      <label className="field">
        备注（可选）
        <input className="inp" value={note} onChange={(e) => setNote(e.target.value)} placeholder="比如：只在我们课题里这么用" />
      </label>
      {conflict && (
        <div className="conflict" role="alert">
          <b>你编辑的时候，{conflict.lockedBy ? '有人' : '言外'}刚改过这个词条（现在是 v{conflict.version}）。</b>
          <div className="cmp">
            <div>
              <small>对方的版本</small>
              {conflict.term} · {Object.entries(conflict.meanings).map(([l, m]) => `${langTag(l)} ${m}`).join(' / ')}
            </div>
            <div>
              <small>你的版本</small>
              {term} · {Object.entries(meanings).filter(([, v]) => v.trim()).map(([l, m]) => `${langTag(l)} ${m}`).join(' / ')}
            </div>
          </div>
          <div className="slip-a" style={{ marginTop: 4 }}>
            <button
              type="button"
              className="btn sm sec"
              onClick={() => {
                // merge: theirs as base, my non-empty fields on top
                setMeanings({ ...conflict.meanings, ...Object.fromEntries(Object.entries(meanings).filter(([, v]) => v.trim())) });
                base.current = conflict.version;
                setConflict(null);
              }}
            >
              合并两边
            </button>
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => {
                setTerm(conflict.term);
                setMeanings({ ...conflict.meanings });
                setNote(conflict.note ?? '');
                base.current = conflict.version;
                setConflict(null);
              }}
            >
              用对方的
            </button>
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => {
                base.current = conflict.version;
                setConflict(null);
                save(true);
              }}
            >
              用我的覆盖
            </button>
          </div>
        </div>
      )}
      {exists && (
        <div className="conflict" role="alert">
          <b>词典里已经有「{exists.term}」了。</b>
          <div className="slip-a" style={{ marginTop: 6 }}>
            <button
              type="button"
              className="btn sm sec"
              onClick={() => {
                setUI({ flash: { kind: 'entry', id: exists.id, at: Date.now() } });
                onDone();
              }}
            >
              去看看那一条
            </button>
          </div>
        </div>
      )}
      <p className="dform-note">
        <Icon n="lock" />
        保存后为人工锁定，言外不会再自动改它
      </p>
      <div className="dform-a">
        {err && <span className="err-t">{err}</span>}
        <button type="button" className="btn sm ghost" onClick={onDone}>
          取消
        </button>
        <button className="btn sm pri" disabled={busy || !term.trim()}>
          {busy ? '保存中…' : '保存'}
        </button>
      </div>
    </form>
  );
}
