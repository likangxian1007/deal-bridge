// 「我」: 言外眼中的你. "真实理解我这个人是干嘛的，才能对专业术语有更好的翻译" — kk
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Level, PersonaFact, PersonaKind, Relation, User } from '../lib/types';
import { useStore, putUser, toast } from '../lib/store';
import { api, ApiError } from '../lib/api';
import { setUI } from '../lib/ui';
import { LEVEL_LABEL, RELATION_LABEL, CLOSENESS_LABEL, PERSONA_KIND_LABEL, PERSONA_HINT, DEPTH_BY_LEVEL, DEPTH_OVERRIDE_LABEL, LANGS, langZh, langNat, relTime, cx } from '../lib/lex';
import { M, SP } from '../lib/motion';
import { Avatar } from '../ui/Avatar';
import { Icon, Seal } from '../ui/Icon';
import { Seg } from '../ui/Seg';

const KINDS: PersonaKind[] = ['role', 'domain', 'project', 'term', 'style'];
const LEVELS: Level[] = ['none', 'beginner', 'daily', 'fluent', 'native'];

export function MePage() {
  const meId = useStore((s) => s.meId)!;
  const me = useStore((s) => s.users[s.meId!]);
  const convs = useStore((s) => s.convs);
  if (!me) return null;
  const facts = me.persona ?? [];
  const pending = facts.filter((f) => f.status === 'pending');
  const active = facts.filter((f) => f.status === 'confirmed');
  const rejected = facts.filter((f) => f.status === 'rejected');
  return (
    <section className="mepage" aria-label="我">
      <header className="chat-head">
        <button className="ib back" aria-label="返回会话列表" onClick={() => setUI({ page: 'chat', pane: 'list' })}>
          <Icon n="chevL" />
        </button>
        <div className="head-title" style={{ cursor: 'default' }}>
          <Avatar u={me} size="sm" />
          <span className="head-t">
            <b>我</b>
            <small>言外 只在你确认之后，才会用这些信息帮你翻译</small>
          </span>
        </div>
        <button className="btn sm ghost" onClick={() => setUI({ page: 'chat' })}>
          回到对话
        </button>
      </header>
      <div className="scroller">
        <div className="me-wrap">
          <div className="me-core">
            <div className="me-core-h">
              <Seal size="lg" />
              <div style={{ minWidth: 0 }}>
                <h2>言外眼中的你</h2>
                <p>
                  言外 知道你是做什么的，才能把你说的专业词按你的领域译对。比如你说「编码」，是写程序还是给访谈材料做 coding。
                  <br />
                  <Icon n="eyeOff" /> 默认只有你自己看得到；标成「联系人可见」的，别人在成员资料里能看到，言外 也可以在解释里提到。
                </p>
              </div>
            </div>
            {pending.length > 0 && (
              <div className="fgroup">
                <div className="fgroup-h">
                  <b>待你确认</b> {pending.length} 条 · 言外 从你的对话里归纳的，确认之前不会用
                </div>
                {pending.map((f) => (
                  <Fact key={f.id} f={f} me={me} convTitle={f.fromConvId ? convs[f.fromConvId]?.title : undefined} />
                ))}
              </div>
            )}
            {KINDS.map((k) => {
              const list = active.filter((f) => f.kind === k);
              if (!list.length) return null;
              return (
                <div key={k} className="fgroup">
                  <div className="fgroup-h">
                    <b>{PERSONA_KIND_LABEL[k]}</b>
                    {PERSONA_HINT[k]}
                  </div>
                  {list.map((f) => (
                    <Fact key={f.id} f={f} me={me} convTitle={f.fromConvId ? convs[f.fromConvId]?.title : undefined} />
                  ))}
                </div>
              );
            })}
            {active.length === 0 && pending.length === 0 && (
              <div className="fgroup">
                <p className="empty-s" style={{ margin: '12px 0' }}>
                  还没有。写一两句你是做什么的就够了，比如「社会计算方向研究生」「做跨境电商的采购」。
                </p>
              </div>
            )}
            {rejected.length > 0 && <Rejected facts={rejected} me={me} />}
            <AddFact me={me} />
          </div>

          <Profile me={me} />
          <Levels me={me} />
          <Relations me={me} />
          <p className="d-foot">
            <Icon n="lock" />
            {meId === me.id ? '这些设置只有你能改。' : ''} 言外 不会把「仅自己」的内容透露给任何人。
          </p>
        </div>
      </div>
    </section>
  );
}

function srcLabel(f: PersonaFact, convTitle?: string) {
  if (f.source === 'self') return '你自己写的';
  return convTitle ? `言外从「${convTitle}」归纳` : '言外从你的对话里归纳';
}

function Fact({ f, me, convTitle }: { f: PersonaFact; me: User; convTitle?: string }) {
  const [edit, setEdit] = useState<string | null>(null);
  const [kind, setKind] = useState<PersonaKind>(f.kind);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const prevStatus = useRef(f.status);
  useLayoutEffect(() => {
    if (prevStatus.current !== f.status && ref.current) M(ref.current).set({ y: 8, o: 0.4 }).to({ y: 0, o: 1 }, SP.card);
    prevStatus.current = f.status;
  }, [f.status]);
  const patch = async (b: Partial<Pick<PersonaFact, 'text' | 'kind' | 'status' | 'visibleTo'>>, ok?: string) => {
    setBusy(true);
    const prev = me;
    putUser({ ...me, persona: (me.persona ?? []).map((x) => (x.id === f.id ? { ...x, ...b } : x)) });
    try {
      const r = await api.patchFact(me.id, f.id, b);
      putUser(r.user);
      if (ok) toast({ text: ok });
      return true;
    } catch (e) {
      putUser(prev);
      toast({ text: e instanceof ApiError ? `没保存：${e.message}` : '没保存成功', tone: 'bad' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    const prev = me;
    putUser({ ...me, persona: (me.persona ?? []).filter((x) => x.id !== f.id) });
    try {
      putUser((await api.deleteFact(me.id, f.id)).user);
      toast({
        text: '已删除',
        action:
          f.source === 'self'
            ? {
                label: '撤销',
                run: async () => {
                  try {
                    putUser((await api.addFact(me.id, { kind: f.kind, text: f.text, visibleTo: f.visibleTo })).user);
                  } catch {
                    toast({ text: '没撤销成功', tone: 'bad' });
                  }
                },
              }
            : undefined,
      });
    } catch {
      putUser(prev);
      toast({ text: '没删掉', tone: 'bad' });
    }
  };
  const pending = f.status === 'pending';
  // a pending update of an older fact (硕士生 → 博士生): show what it replaces
  const old = f.supersedes ? (me.persona ?? []).find((x) => x.id === f.supersedes) : undefined;
  return (
    <div ref={ref} className={cx('fact', f.status, old && 'upd')}>
      {edit !== null ? (
        <form
          className="fact-ed"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!edit.trim()) return;
            const b: Partial<PersonaFact> = {};
            if (edit.trim() !== f.text) b.text = edit.trim();
            if (kind !== f.kind) b.kind = kind;
            if (pending) b.status = 'confirmed';
            if (!Object.keys(b).length) return setEdit(null);
            if (await patch(b, pending ? '已改好并确认' : '已保存')) setEdit(null);
          }}
          onKeyDown={(e) => e.key === 'Escape' && setEdit(null)}
        >
          <select className="inp" value={kind} onChange={(e) => setKind(e.target.value as PersonaKind)} aria-label="类型" style={{ width: 'auto' }}>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {PERSONA_KIND_LABEL[k]}
              </option>
            ))}
          </select>
          <textarea className="inp" rows={2} value={edit} onChange={(e) => setEdit(e.target.value)} autoFocus maxLength={200} lang={me.nativeLang} aria-label="内容" />
          <div className="dform-a">
            <button type="button" className="btn sm ghost" onClick={() => setEdit(null)}>
              取消
            </button>
            <button className="btn sm pri" disabled={busy || !edit.trim()}>
              {pending ? '改好并确认' : '保存'}
            </button>
          </div>
        </form>
      ) : (
        <>
          {old && (
            <div className="fact-sup">
              <span className="fact-sup-l">{pending ? '更新' : '已更新'}</span>
              <span className="fact-sup-t" lang={me.nativeLang}>
                原来是<s>{old.text}</s>
              </span>
            </div>
          )}
          <div className="fact-t" lang={me.nativeLang}>
            {f.text}
          </div>
          {!pending && (
            <div className="fact-x">
              <button className="ib xs" title="修改" aria-label={`修改：${f.text}`} onClick={() => setEdit(f.text)}>
                <Icon n="pen" />
              </button>
              <button className="ib xs" title="删除" aria-label={`删除：${f.text}`} onClick={del}>
                <Icon n="trash" />
              </button>
            </div>
          )}
          <div className="fact-m">
            {pending && (
              <span className="fact-st pending">
                <Seal />
                待确认
              </span>
            )}
            {pending && <span className="fk mono">{PERSONA_KIND_LABEL[f.kind]}</span>}
            <span className={cx('src', f.source === 'inferred' && 'ai')}>
              {f.source === 'inferred' ? <Seal /> : <Icon n="pen" />}
              {srcLabel(f, convTitle)}
            </span>
            {f.evidenceMsgIds?.length && f.fromConvId ? (
              <button
                className="ob"
                onClick={() => {
                  setUI({ page: 'chat', convId: f.fromConvId!, pane: 'chat', flash: { kind: 'message', id: f.evidenceMsgIds![0], at: Date.now() } });
                }}
              >
                看依据
              </button>
            ) : null}
            <span>· {relTime(f.updatedAt)}</span>
            {!pending && (
              <button
                className={cx('vis', f.visibleTo === 'contacts' && 'pub')}
                onClick={() => patch({ visibleTo: f.visibleTo === 'contacts' ? 'self' : 'contacts' }, f.visibleTo === 'contacts' ? '改为仅自己可见' : '联系人现在能看到这条')}
                aria-label={`可见范围：${f.visibleTo === 'contacts' ? '联系人可见' : '仅自己'}，点一下切换`}
              >
                <Icon n={f.visibleTo === 'contacts' ? 'users' : 'eyeOff'} />
                {f.visibleTo === 'contacts' ? '联系人可见' : '仅自己'}
              </button>
            )}
          </div>
          {pending && (
            <div className="fact-pa">
              <button className="btn sm pri" disabled={busy} onClick={() => patch({ status: 'confirmed' }, old ? '已更新，旧的那条不再使用' : '已确认，言外 之后会按这条理解你')}>
                <Icon n="check" />
                {old ? '确认更新' : '确认'}
              </button>
              <button className="btn sm sec" disabled={busy} onClick={() => setEdit(f.text)}>
                <Icon n="pen" />
                修改
              </button>
              <button className="btn sm ghost" disabled={busy} onClick={() => patch({ status: 'rejected' }, '好，言外 不会再这样理解你')}>
                这条不对
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Rejected({ facts, me }: { facts: PersonaFact[]; me: User }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="fgroup">
      <button className="fgroup-h ob" aria-expanded={open} onClick={() => setOpen((o) => !o)} style={{ marginLeft: 0 }}>
        你否掉的 {facts.length} 条 · 言外 不会再提
        <Icon n="chev" className="chevi" />
      </button>
      {open &&
        facts.map((f) => (
          <div key={f.id} className="fact rejected">
            <div className="fact-t">{f.text}</div>
            {f.replacedBy && <div className="fact-m"><span>已被新的一条取代</span></div>}
            <div className="fact-x">
              <button
                className="btn sm ghost"
                onClick={async () => {
                  try {
                    putUser((await api.patchFact(me.id, f.id, { status: 'confirmed' })).user);
                  } catch {
                    toast({ text: '没保存成功', tone: 'bad' });
                  }
                }}
              >
                其实是对的
              </button>
            </div>
          </div>
        ))}
    </div>
  );
}

function AddFact({ me }: { me: User }) {
  const [kind, setKind] = useState<PersonaKind>('role');
  const [text, setText] = useState('');
  const [vis, setVis] = useState<'self' | 'contacts'>('self');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="fadd"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!text.trim()) return;
        setBusy(true);
        try {
          const r = await api.addFact(me.id, { kind, text: text.trim(), visibleTo: vis });
          putUser(r.user);
          setText('');
          toast({ text: '已加上' });
        } catch (x) {
          toast({ text: x instanceof ApiError ? `没加上：${x.message}` : '没加上', tone: 'bad' });
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="lbl">补充一条关于你的</div>
      <div className="chips" role="group" aria-label="类型">
        {KINDS.map((k) => (
          <button type="button" key={k} className="chip" aria-pressed={k === kind} onClick={() => setKind(k)}>
            {PERSONA_KIND_LABEL[k]}
          </button>
        ))}
      </div>
      <div className="fadd-r">
        <textarea className="inp" rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder={PERSONA_HINT[kind]} maxLength={200} lang={me.nativeLang} aria-label="内容" />
        <button className="btn pri" disabled={busy || !text.trim()}>
          加上
        </button>
      </div>
      <Seg
        label="可见范围"
        value={vis}
        onChange={(v) => setVis(v as 'self' | 'contacts')}
        options={[
          { v: 'self', label: '仅自己' },
          { v: 'contacts', label: '联系人可见' },
        ]}
      />
    </form>
  );
}

function usePatchMe(me: User) {
  return async (b: Parameters<typeof api.patchUser>[1]) => {
    const prev = me;
    putUser({ ...me, ...(b as Partial<User>) });
    try {
      putUser(await api.patchUser(me.id, b));
    } catch {
      putUser(prev);
      toast({ text: '没保存成功', tone: 'bad' });
    }
  };
}

const COLORS = ['#2F4A8A', '#14836A', '#C0701A', '#BE4677', '#5B6B7F', '#4D6BFE', '#8A5CF6', '#B5462B'];

function Profile({ me }: { me: User }) {
  const patch = usePatchMe(me);
  const [name, setName] = useState(me.name);
  const [region, setRegion] = useState(me.region);
  useEffect(() => {
    setName(me.name);
    setRegion(me.region);
  }, [me.id, me.name, me.region]);
  return (
    <div className="me-sec">
      <div className="me-sec-h">
        <h2>基本资料</h2>
        <small>群里其他人能看到</small>
      </div>
      <div className="box" style={{ padding: '14px' }}>
        <div className="me-hero" style={{ marginBottom: 12 }}>
          <Avatar u={me} size="xl" />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="swatches" role="radiogroup" aria-label="头像颜色">
              {COLORS.map((c) => (
                <button key={c} className="swatch" role="radio" aria-checked={me.color.toLowerCase() === c.toLowerCase()} aria-label={c} style={{ ['--c' as string]: c }} onClick={() => patch({ color: c })} />
              ))}
            </div>
          </div>
        </div>
        <div className="me-grid">
          <label className="field">
            名字
            <input className="inp" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name.trim() !== me.name && patch({ name: name.trim(), avatar: name.trim().slice(0, 1) })} />
          </label>
          <label className="field">
            地区
            <input className="inp" value={region} maxLength={40} onChange={(e) => setRegion(e.target.value)} onBlur={() => region !== me.region && patch({ region })} />
          </label>
          <label className="field">
            母语
            <select className="inp" value={me.nativeLang} onChange={(e) => patch({ nativeLang: e.target.value })}>
              {LANGS.map((l) => (
                <option key={l} value={l}>
                  {langZh(l)} · {langNat(l)}
                </option>
              ))}
            </select>
          </label>
          <div className="field">
            解释详细程度
            <Seg
              full
              label="解释详细程度"
              value={me.explainDepthOverride ?? 'auto'}
              onChange={(v) => patch({ explainDepthOverride: v === 'auto' ? null : (v as 'more' | 'less') })}
              options={[
                { v: 'less', label: DEPTH_OVERRIDE_LABEL.less },
                { v: 'auto', label: '按水平' },
                { v: 'more', label: DEPTH_OVERRIDE_LABEL.more },
              ]}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function Levels({ me }: { me: User }) {
  const patch = usePatchMe(me);
  const langs = LANGS.filter((l) => l !== me.nativeLang);
  return (
    <div className="me-sec">
      <div className="me-sec-h">
        <h2>你对其他语言的熟悉程度</h2>
        <small>决定 言外 给你解释得多细：越熟悉，批注越少</small>
      </div>
      <div className="box">
        {langs.map((l) => {
          const lv = (me.levels?.[l] ?? 'none') as Level;
          return (
            <div key={l} className="lvrow">
              <div className="lvrow-h">
                <b>{langZh(l)}</b>
                <small>{langNat(l)}</small>
              </div>
              <Seg
                full
                label={`${langZh(l)}水平`}
                value={lv}
                onChange={(v) => patch({ levels: { ...me.levels, [l]: v as Level } })}
                options={LEVELS.map((x) => ({ v: x, label: LEVEL_LABEL[x] }))}
              />
              <div className="lv-eff">
                读{langZh(l)}消息时，言外 会<b>{DEPTH_BY_LEVEL[lv]}</b>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const RELS = Object.keys(RELATION_LABEL) as Relation['kind'][];
const CLOSE: Relation['closeness'][] = Object.keys(CLOSENESS_LABEL) as Relation['closeness'][];

function Relations({ me }: { me: User }) {
  const users = useStore((s) => s.users);
  const patch = usePatchMe(me);
  const others = Object.values(users).filter((u) => u.id !== me.id);
  if (!others.length) return null;
  return (
    <div className="me-sec">
      <div className="me-sec-h">
        <h2>你和每个人的关系</h2>
        <small>决定 言外 用什么语气替你转述，比如对前辈用敬语、对朋友放松些</small>
      </div>
      <div className="box">
        {others.map((u) => {
          const r = me.relations?.[u.id];
          const set = (p: Partial<Relation>) => patch({ relations: { ...me.relations, [u.id]: { ...(r ?? {}), kind: p.kind ?? r?.kind ?? 'peer', closeness: p.closeness ?? r?.closeness ?? 'friendly' } as Relation } });
          return (
            <div key={u.id} className="relrow-e">
              <Avatar u={u} size="sm" />
              <span className="who2" style={{ minWidth: 0 }}>
                <b lang={u.nativeLang}>{u.name}</b>
                <small>{r ? `你是 TA 的${RELATION_LABEL[r.kind]} · ${CLOSENESS_LABEL[r.closeness]}` : '还没设置，言外 按礼貌的默认语气'}</small>
              </span>
              <div className="segs">
                <select className="inp" style={{ width: 'auto' }} value={r?.kind ?? ''} onChange={(e) => set({ kind: e.target.value as Relation['kind'] })} aria-label={`你是 ${u.name} 的`}>
                  {!r && <option value="">选择关系</option>}
                  {RELS.map((k) => (
                    <option key={k} value={k}>
                      {RELATION_LABEL[k]}
                    </option>
                  ))}
                </select>
                <select className="inp" style={{ width: 'auto' }} value={r?.closeness ?? ''} onChange={(e) => set({ closeness: e.target.value as Relation['closeness'] })} aria-label="亲疏" disabled={!r}>
                  {!r && <option value="">亲疏</option>}
                  {CLOSE.map((k) => (
                    <option key={k} value={k}>
                      {CLOSENESS_LABEL[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
