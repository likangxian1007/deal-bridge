// F15 「邀请」: a link + QR anyone can open in any browser; no signup, pick a language and you are in.
// Links can expire and can be revoked; the people who already joined stay.
import { useCallback, useEffect, useState } from 'react';
import type { Conversation, Invite } from '@shared/types';
import { useStore, toast } from '../lib/store';
import { api, ApiError } from '../lib/api';
import { cx, relTime } from '../lib/lex';
import { Modal } from '../ui/overlay';
import { Icon } from '../ui/Icon';
import { Seg } from '../ui/Seg';
import { QR } from './QR';
import { absUrl, copyText } from './util';

type Row = Invite & { url: string };
const TTL = [
  { v: '0', label: '不过期' },
  { v: '24', label: '24 小时' },
  { v: '168', label: '7 天' },
];

function stateOf(i: Invite, now = Date.now()): 'valid' | 'revoked' | 'expired' {
  if (i.revokedAt) return 'revoked';
  if (i.expiresAt && i.expiresAt <= now) return 'expired';
  return 'valid';
}
const STATE_LABEL = { valid: '有效', revoked: '已撤回', expired: '已过期' } as const;

export function InviteSheet({ conv, open, onClose }: { conv: Conversation; open: boolean; onClose: () => void }) {
  const meId = useStore((s) => s.meId)!;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ttl, setTtl] = useState('0');
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await api.invites(conv.id, meId);
      setRows(list.sort((a, b) => b.createdAt - a.createdAt));
      setErr(null);
    } catch (e) {
      setErr(e instanceof ApiError && e.status === 403 ? '只有会话成员能管理邀请链接' : '邀请链接没加载出来');
    }
  }, [conv.id, meId]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const valid = (rows ?? []).filter((r) => stateOf(r) === 'valid');
  const current = valid.find((r) => r.token === shown) ?? valid[0];

  const create = async () => {
    setBusy(true);
    try {
      const r = await api.createInvite(conv.id, meId, ttl === '0' ? undefined : Number(ttl));
      setShown(r.token);
      await load();
    } catch {
      toast({ text: '没生成成功，再试一次', tone: 'bad' });
    } finally {
      setBusy(false);
    }
  };
  const revoke = async (token: string) => {
    try {
      await api.revokeInvite(conv.id, meId, token);
      toast({ text: '链接已撤回：再打开它的人会看到「链接已失效」，已经进来的人不受影响' });
      await load();
    } catch {
      toast({ text: '没撤回成功', tone: 'bad' });
    }
  };
  const copy = async (url: string) => {
    const ok = await copyText(url);
    toast({ text: ok ? '链接已复制，去微信、Kakao 里粘贴发给对方' : '复制不了，请长按链接手动复制', tone: ok ? undefined : 'bad' });
  };
  const share = async (url: string) => {
    try {
      await navigator.share({ title: `加入「${conv.title}」· 言外`, text: '打开链接，选好你的语言就能一起聊：', url });
    } catch {
      /* cancelled */
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="邀请别人加入" wide>
      <p className="iv-lead">把链接或二维码发给对方，用微信、Kakao、LINE 都行。对方打开后填个名字、选好母语就能进来，不用注册。</p>
      <div className="iv-note" role="note">
        <Icon n="mic" />
        <span>
          在<b>微信、Kakao 的内置浏览器</b>里，麦克风可能用不了：要用语音的话，请对方点右上角 <b>···</b> 选「在浏览器中打开」。
        </span>
      </div>

      {err && <div className="iv-err">{err}</div>}
      {!rows && !err && <div className="iv-sk" aria-busy="true" />}

      {rows && current && (
        <div className="iv-card">
          <QR className="iv-qr" text={absUrl(current.url)} label="邀请二维码" />
          <div className="iv-card-t">
            <span className="lbl">邀请链接</span>
            <code className="iv-url">{absUrl(current.url)}</code>
            <span className="iv-meta">
              {current.expiresAt ? `${relTimeFuture(current.expiresAt)}后过期` : '不过期'} · 已有 {current.uses} 人通过它加入
            </span>
            <div className="iv-act">
              <button className="btn zhu" onClick={() => copy(absUrl(current.url))}>
                <Icon n="copy" />
                复制链接
              </button>
              {'share' in navigator && (
                <button className="btn sec" onClick={() => share(absUrl(current.url))}>
                  <Icon n="share" />
                  分享
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {rows && (
        <div className="iv-new">
          <span className="iv-new-l">{valid.length ? '再生成一个' : '还没有可用的链接'}</span>
          <Seg label="有效期" value={ttl} options={TTL} onChange={setTtl} />
          <button className={cx('btn', valid.length ? 'sec' : 'zhu')} disabled={busy} onClick={create}>
            <Icon n="plus" />
            {busy ? '生成中…' : '生成邀请链接'}
          </button>
        </div>
      )}

      {rows && rows.length > 0 && (
        <div className="iv-list" role="list" aria-label="全部邀请链接">
          {rows.map((r) => {
            const st = stateOf(r);
            return (
              <div key={r.token} role="listitem" className={cx('iv-row', st !== 'valid' && 'dead', current?.token === r.token && 'cur')}>
                <span className={cx('pill', st === 'valid' ? 'ok' : st === 'revoked' ? 'bad' : 'warn')}>{STATE_LABEL[st]}</span>
                <span className="iv-row-t">
                  <code>…{r.token.slice(-6)}</code>
                  <small>
                    {relTime(r.createdAt)} 生成 · {r.uses} 人加入
                    {r.expiresAt && st === 'valid' ? ` · ${relTimeFuture(r.expiresAt)}后过期` : ''}
                  </small>
                </span>
                {st === 'valid' && current?.token !== r.token && (
                  <button className="btn sm ghost" onClick={() => setShown(r.token)}>
                    显示二维码
                  </button>
                )}
                {st === 'valid' && (
                  <button className="btn sm danger" onClick={() => revoke(r.token)}>
                    撤回
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}

function relTimeFuture(t: number): string {
  const m = Math.max(1, Math.round((t - Date.now()) / 60000));
  if (m < 60) return `${m} 分钟`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} 小时`;
  return `${Math.round(h / 24)} 天`;
}
