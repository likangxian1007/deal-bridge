// F18 现场字幕 (simple version): a big screen for an in-person meeting. A large QR lets people in the room join
// from their own phones (no signup); everything said in the conversation appears here as large captions,
// in the language of whoever is looking at this screen. People talk through their own phone's hold-to-talk.
import { useEffect, useRef, useState } from 'react';
import type { Message } from '@shared/types';
import { useStore } from '../lib/store';
import { api } from '../lib/api';
import { langZh } from '../lib/lex';
import { Icon, Seal } from '../ui/Icon';
import { QR } from './QR';
import { absUrl } from './util';

export function CaptionRoom({ convId, onClose }: { convId: string; onClose: () => void }) {
  const meId = useStore((s) => s.meId)!;
  const me = useStore((s) => s.users[s.meId!]);
  const users = useStore((s) => s.users);
  const conv = useStore((s) => s.convs[convId]);
  const msgs = useStore((s) => s.messages[convId]) as Message[] | undefined;
  const [url, setUrl] = useState<string | null>(null);
  const [qrBig, setQrBig] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const t0 = useRef(Date.now());

  // reuse a valid invite link, or make one for this meeting (expires in 12 h)
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const now = Date.now();
        const v = (await api.invites(convId, meId)).find((i) => !i.revokedAt && (!i.expiresAt || i.expiresAt > now));
        const u = v?.url ?? (await api.createInvite(convId, meId, 12)).url;
        if (live) setUrl(absUrl(u));
      } catch {
        if (live) setUrl(null);
      }
    })();
    return () => {
      live = false;
    };
  }, [convId, meId]);

  useEffect(() => {
    let lock: { release(): Promise<void> } | null = null;
    (navigator as any).wakeLock?.request('screen').then((l: any) => (lock = l), () => {});
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', esc);
    return () => {
      removeEventListener('keydown', esc);
      lock?.release().catch(() => {});
    };
  }, [onClose]);


  // captions: the last few messages, newest at the bottom; this screen reads in its viewer's language
  const shown = (msgs ?? []).filter((m) => m.original?.text).slice(-4);
  const newest = shown[shown.length - 1]?.id;
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
    // once the room is talking, the QR steps aside
    if (shown.some((m) => m.createdAt > t0.current)) setQrBig(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newest]);

  const textFor = (m: Message) => {
    if (m.authorId === meId) return { text: m.original.text, lang: m.original.lang, own: true };
    const r = m.renderings?.[meId];
    return { text: r?.text || m.original.text, lang: r?.text ? r.lang : m.original.lang, own: false, pending: !r?.text };
  };

  return (
    <div ref={root} className={'cap' + (qrBig ? ' qr-big' : '')} role="dialog" aria-modal="true" aria-label="现场字幕">
      <header className="cap-h">
        <Seal size="md" />
        <span className="cap-t">
          <b>{conv?.title ?? '现场字幕'}</b>
          <small>
            现场字幕 · 这块屏幕显示{langZh(me?.nativeLang ?? 'zh')} · 在场的人用自己的手机扫码加入，按住说话
          </small>
        </span>
        <button className="btn sm ghost cap-qrt" onClick={() => setQrBig((v) => !v)}>
          {qrBig ? '收起二维码' : '显示二维码'}
        </button>
        <button className="face-x" onClick={onClose} aria-label="退出现场字幕">
          <Icon n="close" />
          退出
        </button>
      </header>
      <div className="cap-main">
        <div ref={list} className="cap-list" aria-live="polite">
          {shown.length === 0 && <p className="cap-empty">还没有人说话。扫右边的二维码加入，用自己的语言说就行。</p>}
          {shown.map((m) => {
            const t = textFor(m);
            const u = users[m.authorId];
            return (
              <div key={m.id} className={'cap-line' + (m.id === newest ? ' now' : '')}>
                <span className="cap-who">
                  {u?.name ?? '?'}
                  {!t.own && t.pending && <em> · 翻译中</em>}
                </span>
                <p lang={t.lang}>{t.text}</p>
              </div>
            );
          })}
        </div>
        <aside className="cap-side">
          {url ? <QR className="cap-qr" text={url} label="扫码加入这个会话" /> : <div className="cap-qr cap-qr-sk" aria-hidden="true" />}
          <span className="cap-side-t">
            扫码加入
            <small>不用注册，选好语言就能看字幕、说话</small>
          </span>
        </aside>
      </div>
    </div>
  );
}
