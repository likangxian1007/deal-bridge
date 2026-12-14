// The pre-send check card. Three choices, always side by side; the default focus is NOT on 用建议.
// If the rewrite adds a commitment (a new price, a new quantity…), the sender has to tick it consciously first.
import { useEffect, useRef, useState } from 'react';
import type { PrecheckResult, User } from '../lib/types';
import { langNat } from '../lib/lex';
import { Icon, Seal } from '../ui/Icon';
import { Avatar } from '../ui/Avatar';
import { Seg } from '../ui/Seg';

export type CheckChoice = 'accept' | 'edit' | 'as_is' | 'cancel';

const RISK = { medium: '可能有点不妥', high: '很可能让对方不舒服', low: '小问题', none: '' } as const;

export function CheckCard({
  r,
  recipients,
  onChoose,
  mode = 'check',
  onSend,
}: {
  r: PrecheckResult;
  recipients: User[];
  onChoose: (c: CheckChoice) => void;
  mode?: 'check' | 'preview';
  onSend?: () => void;
}) {
  const [who, setWho] = useState(recipients[0]?.id ?? '');
  const [view, setView] = useState<'draft' | 'rewrite'>(mode === 'preview' || !r.rewrite ? 'draft' : 'rewrite');
  const mc = r.meaningCheck;
  const newCommits = mc?.newCommitments ?? [];
  const factsChanged = mc?.keyFactsChanged ?? [];
  const commits = [...newCommits, ...factsChanged];
  const [ok, setOk] = useState(commits.length === 0);
  const editBtn = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // focus the safe middle choice (or the card in preview mode), never 用建议
    (editBtn.current ?? card.current)?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.pop:not(.leaving),.modal:not(.leaving)')) {
        e.preventDefault();
        onChoose('cancel');
      }
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onChoose]);

  const u = recipients.find((x) => x.id === who) ?? recipients[0];
  const preview = (view === 'rewrite' ? r.rewritePreview : r.draftPreview)?.[u?.id ?? ''];
  const issuesFor = (id: string) => r.issues.filter((i) => !i.affects?.length || i.affects.includes(id));
  const nameOf = (id: string) => recipients.find((x) => x.id === id)?.name ?? id;
  const isPreview = mode === 'preview';

  return (
    <div ref={card} className="card ck" role="dialog" aria-label={isPreview ? '对方会看到什么' : '言外 发送前检查'} tabIndex={-1}>
      <div className="ck-h">
        <Seal size="md" />
        <div>
          <b>{isPreview ? '发出去之前，先看看对方会读到什么' : r.risk === 'high' ? '这样说，对方很可能会不舒服' : '这句话，对方可能会读出别的意思'}</b>
          <small>
            <Icon n="eyeOff" />
            只有你看得到 · 发不发、怎么改由你决定
          </small>
        </div>
        <button className="ib sm" onClick={() => onChoose('cancel')} aria-label="关闭，回去继续编辑">
          <Icon n="close" />
        </button>
      </div>

      {!isPreview && r.issues.length > 0 && (
        <div className="ck-sec">
          <div className="lbl">原因 · {RISK[r.risk]}</div>
          {r.issues.map((i, k) => (
            <div key={k} className="issue">
              <div className="issue-h">
                {i.span && <q>{i.span}</q>}
                <span>{i.problem}</span>
              </div>
              <p>{i.why}</p>
              {i.affects?.length > 0 && recipients.length > 1 && (
                <span className="aff">
                  影响：
                  {i.affects.map((id) => (
                    <span key={id} className="aff">
                      <Avatar u={recipients.find((x) => x.id === id)} size="xs" />
                      {nameOf(id)}
                    </span>
                  ))}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {!isPreview && r.rewrite && (
        <div className="ck-sec">
          <div className="ck-cmp">
            <div className="ck-blk mine">
              <div className="lbl">你写的</div>
              <p>{r.draft}</p>
            </div>
            <div className="ck-blk sug">
              <div className="lbl">
                <Seal />
                言外 建议这样说
              </div>
              <p>{r.rewrite}</p>
            </div>
          </div>
        </div>
      )}

      {commits.length > 0 && !isPreview && (
        <div className="commit" role="alert">
          {newCommits.length > 0 && (
            <>
              <div className="commit-h">
                <Icon n="alert" />
                <span>新增承诺 · 建议里出现了你原来没说的条件</span>
              </div>
              <ul>
                {newCommits.map((c, k) => (
                  <li key={k}>{c}</li>
                ))}
              </ul>
            </>
          )}
          {factsChanged.length > 0 && (
            <>
              <div className="commit-h">
                <Icon n="alert" />
                <span>关键信息变了 · 你原话里的数字在建议里不见了或被改了</span>
              </div>
              <ul>
                {factsChanged.map((c, k) => (
                  <li key={'f' + k}>{c}</li>
                ))}
              </ul>
            </>
          )}
          <p>价格、数量、交期这类关键信息，言外不会替你决定。用这条建议之前，请确认你愿意做出这个承诺。</p>
          <label className="cbx">
            <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />
            <span>我确认愿意给出上面的条件</span>
          </label>
        </div>
      )}

      {u && (
        <div className="ck-sec">
          <div className="lbl">{recipients.length > 1 ? '每个人会读到' : `${u.name} 会读到`}</div>
          {recipients.length > 1 && (
            <div className="chips" style={{ margin: '6px 0 0' }}>
              {recipients.map((x) => (
                <button key={x.id} className="chip" aria-pressed={x.id === u.id} onClick={() => setWho(x.id)}>
                  <Avatar u={x} size="xs" />
                  {x.name}
                  {!isPreview && issuesFor(x.id).length > 0 && r.issues.some((i) => i.affects?.includes(x.id)) ? ' ·' : ''}
                </button>
              ))}
            </div>
          )}
          <div className="see">
            <div className="see-h">
              <Avatar u={u} size="xs" />
              <b>{u.name}</b>
              <span className="priv-tag">读 {langNat(u.nativeLang)}</span>
              {!isPreview && r.rewrite && (
                <Seg
                  label="看哪个版本"
                  value={view}
                  onChange={(v) => setView(v as 'draft' | 'rewrite')}
                  options={[
                    { v: 'draft', label: '照原样' },
                    { v: 'rewrite', label: '用建议' },
                  ]}
                />
              )}
            </div>
            <p className="see-t" lang={u.nativeLang}>
              {preview ?? <span className="priv-tag">言外 这次没给出这个版本的预览</span>}
            </p>
            {r.registerNotes?.[u.id] && (
              <p className="transp">
                <Seal />
                <span>{r.registerNotes[u.id]}</span>
              </p>
            )}
          </div>
        </div>
      )}

      {!isPreview && mc && (mc.kept.length > 0 || mc.changed.length > 0 || mc.warning) && (
        <div className="ck-sec">
          <div className="lbl">意思守恒 · 用建议的话</div>
          <ul className="keep">
            {mc.kept.map((k, i) => (
              <li key={'k' + i} className="ok">
                <Icon n="check" />
                <span>保留：{k}</span>
              </li>
            ))}
            {mc.changed.map((k, i) => (
              <li key={'c' + i} className="chg">
                <span className="dotc" />
                <span>变了：{k}</span>
              </li>
            ))}
            {mc.warning && (
              <li className="warn">
                <Icon n="alert" />
                <span>{mc.warning}</span>
              </li>
            )}
          </ul>
        </div>
      )}

      {isPreview ? (
        <div className="ck-a" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <button className="btn sec" onClick={() => onChoose('cancel')}>
            继续编辑
          </button>
          <button className="btn pri" onClick={onSend}>
            发送
          </button>
        </div>
      ) : (
        <div className="ck-a">
          <button className="btn zhu" disabled={!r.rewrite || !ok} onClick={() => onChoose('accept')} title={!ok ? '先确认上面的新增承诺' : undefined}>
            用建议
          </button>
          <button ref={editBtn} className="btn sec" onClick={() => onChoose('edit')}>
            我自己改
          </button>
          <button className="btn sec" onClick={() => onChoose('as_is')}>
            照原样发
          </button>
          <span className="ck-a-note">
            <Icon n="eyeOff" />
            {r.rewrite ? '用建议会带上「经 AI 调整语气」标识（按会话设置决定对方是否可见）' : '言外 没给出改写，你可以自己改，或照原样发'}
          </span>
        </div>
      )}
    </div>
  );
}
