// F19 现场确认单: what was agreed, side by side in both languages, doubtful items in red. Not a contract.
import { Fragment, useEffect, useState } from 'react';
import type { ConfirmSheet, ConfirmSheetItem, Conversation } from '@shared/types';
import { useStore, toast } from '../lib/store';
import { api, ApiError } from '../lib/api';
import { KEYFACT_KIND_LABEL, cx, langNat, langZh } from '../lib/lex';
import { Modal } from '../ui/overlay';
import { Icon, Seal } from '../ui/Icon';
import { copyText } from './util';

const STATUS: Record<NonNullable<ConfirmSheetItem['status']>, string> = { agreed: '双方谈定', proposed: '一方提出', open: '还没定' };
const KIND_EXTRA: Record<string, string> = { duty: '分工', other: '其他' };
const kindLabel = (k: string) => (KEYFACT_KIND_LABEL as Record<string, string>)[k] ?? KIND_EXTRA[k] ?? k;
const STATUS_IN: Record<string, Record<string, string>> = {
  ko: { agreed: '합의됨', proposed: '제안됨', open: '미정' },
  en: { agreed: 'Agreed', proposed: 'Proposed', open: 'Open' },
  ja: { agreed: '合意済み', proposed: '提案中', open: '未定' },
};

function stamp(t: number) {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function asText(s: ConfirmSheet, title: string): string {
  const [a, b] = s.languages;
  const lines = [`言外 · 现场确认单 · ${title}`, stamp(s.generatedAt), ''];
  for (const it of s.items) {
    const la = it.label[a] ?? kindLabel(it.kind);
    const lb = b ? it.label[b] ?? '' : '';
    const va = it.values?.[a] ?? it.value;
    const vb = b ? it.values?.[b] ?? it.value : '';
    lines.push(`${la}${lb ? ` / ${lb}` : ''}：${va}${vb && vb !== va ? ` / ${vb}` : ''}${it.status ? `（${STATUS[it.status]}）` : ''}${it.ok ? '' : ` 【存疑】${it.problem ?? '请以原文为准'}`}`);
  }
  lines.push('', ...s.languages.map((l) => s.disclaimer[l]).filter(Boolean));
  return lines.join('\n');
}

export function ConfirmSheetView({ conv, open, onClose }: { conv: Conversation; open: boolean; onClose: () => void }) {
  const meId = useStore((s) => s.meId)!;
  const [sheet, setSheet] = useState<ConfirmSheet | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');
  const [err, setErr] = useState('');

  const run = async () => {
    setState('busy');
    try {
      setSheet(await api.confirmSheet(conv.id, meId));
      setState('idle');
    } catch (e) {
      setErr(e instanceof ApiError && e.status === 400 ? '这段对话里还没有可以核对的价格、数量或交期' : e instanceof ApiError && e.status === 403 ? '这个会话没有开启确认单' : '没生成出来，可能是 言外 暂时连不上模型');
      setState('error');
    }
  };
  useEffect(() => {
    if (open && !sheet && state === 'idle') run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const langs = sheet?.languages.slice(0, 2) ?? [];
  const flagged = sheet?.items.filter((i) => !i.ok).length ?? 0;

  return (
    <Modal open={open} onClose={onClose} title="现场确认单" wide label="现场确认单">
      <div className="cs" id="confirm-sheet-print">
        <div className="cs-head">
          <Seal size="md" />
          <div className="cs-head-t">
            <b>{conv.title}</b>
            <small>{sheet ? `${stamp(sheet.generatedAt)} · 从 ${sheet.messageCount} 条消息里整理 · ${langs.map(langZh).join(' / ')}` : '言外 正在从这段对话里找价格、数量、交期…'}</small>
          </div>
        </div>

        {state === 'busy' && (
          <div className="cs-sk" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <i key={i} />
            ))}
          </div>
        )}
        {state === 'error' && (
          <div className="iv-err">
            {err}
            <button className="btn sm sec" onClick={run}>
              重试
            </button>
          </div>
        )}

        {sheet && state !== 'busy' && (
          <>
            {flagged > 0 && (
              <p className="cs-flag" role="note">
                <Icon n="alert" />
                有 {flagged} 项没能和原话对上，标成了红色：请当面再确认一次。
              </p>
            )}
            {sheet.items.length === 0 ? (
              <p className="cs-empty">这段对话里还没有谈到具体的价格、数量或交期。</p>
            ) : (
              <table className="cs-table">
                <thead>
                  <tr>
                    <th scope="col">项目</th>
                    {langs.map((l) => (
                      <th key={l} scope="col" lang={l}>
                        {langNat(l)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sheet.items.map((it, i) => (
                    <Fragment key={i}>
                    <tr className={cx(!it.ok && 'bad')}>
                      <th scope="row">
                        <span className="cs-k">{it.label[langs[0]] ?? kindLabel(it.kind)}</span>
                        {it.status && <span className={cx('cs-st', it.status)}>{STATUS[it.status]}</span>}
                      </th>
                      {langs.map((l, j) => (
                        <td key={l} lang={l}>
                          {j > 0 && it.label[l] && <span className="cs-l2">{it.label[l]}</span>}
                          <span className="cs-v">{it.values?.[l] ?? it.value}</span>
                          {j > 0 && it.status && STATUS_IN[l] && <span className={cx('cs-st', it.status)}>{STATUS_IN[l][it.status]}</span>}
                        </td>
                      ))}
                    </tr>
                    {!it.ok && (
                      <tr className="cs-bad-line">
                        <td colSpan={langs.length + 1}>
                          <Icon n="alert" />
                          {it.problem ?? '和原话没对上，请以原话为准'} · 原话「{it.source}」
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            )}
            <div className="cs-disc" role="note">
              <b>非合同</b>
              {sheet.languages.map((l) =>
                sheet.disclaimer[l] ? (
                  <span key={l} lang={l}>
                    {sheet.disclaimer[l]}
                  </span>
                ) : null,
              )}
            </div>
          </>
        )}
      </div>
      {sheet && state !== 'busy' && (
        <div className="modal-a cs-act">
          <button className="btn ghost" onClick={run}>
            <Icon n="refresh" />
            重新整理
          </button>
          <button
            className="btn sec"
            onClick={async () => {
              const ok = await copyText(asText(sheet, conv.title));
              toast({ text: ok ? '确认单已复制，可以粘贴发给对方' : '复制不了，请截图保存', tone: ok ? undefined : 'bad' });
            }}
          >
            <Icon n="copy" />
            复制
          </button>
          <button className="btn zhu" onClick={() => window.print()}>
            <Icon n="note" />
            打印 / 存为 PDF
          </button>
        </div>
      )}
    </Modal>
  );
}
