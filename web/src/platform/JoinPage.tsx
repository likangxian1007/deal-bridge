// F15 /join/:token — open a link, see who is in there (never what they said), give a name and a language, chat.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { InvitePreview, Level, User } from '@shared/types';
import { api, ApiError, guestKeyFor, rememberGuest } from '../lib/api';
import { LANGS, LEVEL_LABEL, langNat, langZh, cx } from '../lib/lex';
import { M, SP } from '../lib/motion';
import { Avatar } from '../ui/Avatar';
import { Icon, Seal } from '../ui/Icon';
import { Seg } from '../ui/Seg';
import { inAppBrowser } from './util';

type Load = { k: 'loading' } | { k: 'missing' } | { k: 'dead'; state: 'revoked' | 'expired'; preview?: InvitePreview } | { k: 'ok'; preview: InvitePreview } | { k: 'error'; msg: string };

const LV: Level[] = ['none', 'beginner', 'daily', 'fluent'];
const AS_KEY = 'yanwai.as';

function guessNative(): string {
  const l = (navigator.language || 'zh').slice(0, 2).toLowerCase();
  return (LANGS as readonly string[]).includes(l) ? l : 'en';
}

export function JoinPage({ token, onJoined }: { token: string; onJoined: (userId: string, convId: string) => void }) {
  const [load, setLoad] = useState<Load>({ k: 'loading' });
  const [tries, setTries] = useState(0);
  const [name, setName] = useState('');
  const [nativeLang, setNative] = useState(guessNative);
  const [region, setRegion] = useState('');
  const [levels, setLevels] = useState<Record<string, Level>>({});
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [known, setKnown] = useState<User | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const app = inAppBrowser();

  useEffect(() => {
    let live = true;
    setLoad({ k: 'loading' });
    api.invitePreview(token).then(
      (p) => live && setLoad(p.valid ? { k: 'ok', preview: p } : { k: 'dead', state: p.state === 'expired' ? 'expired' : 'revoked', preview: p }),
      (e) => live && setLoad(e instanceof ApiError && e.status === 404 ? { k: 'missing' } : { k: 'error', msg: e instanceof ApiError && e.status === 0 ? '连不上服务器' : '链接信息没加载出来' }),
    );
    return () => {
      live = false;
    };
  }, [token, tries]);

  // someone who already has an identity in this browser can join as themselves
  useEffect(() => {
    let id: string | null = null;
    try {
      id = localStorage.getItem(AS_KEY);
    } catch {
      /* private mode */
    }
    if (!id) return;
    api.users(id).then((us) => setKnown(us.find((u) => u.id === id) ?? null), () => {});
  }, []);

  useLayoutEffect(() => {
    if (card.current) M(card.current).set({ y: 12, o: 0 }).to({ y: 0, o: 1 }, SP.card);
  }, [load.k]);

  const preview = load.k === 'ok' ? load.preview : null;
  const others = useMemo(() => (preview ? preview.languages.filter((l) => l !== nativeLang) : []), [preview, nativeLang]);

  const finish = (userId: string, convId: string) => {
    try {
      localStorage.setItem(AS_KEY, userId);
    } catch {
      /* private mode */
    }
    onJoined(userId, convId);
  };
  const failed = (e: unknown) => {
    if (e instanceof ApiError && e.status === 410) setLoad({ k: 'dead', state: e.body?.state === 'expired' ? 'expired' : 'revoked' });
    else if (e instanceof ApiError && e.status === 404) setLoad({ k: 'missing' });
    else setFormErr(e instanceof ApiError && e.status === 0 ? '连不上服务器，稍后再试' : '没加入成功，再试一次');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormErr('写一个名字，大家才知道你是谁');
      return;
    }
    setBusy(true);
    setFormErr(null);
    try {
      const lv = Object.fromEntries(Object.entries(levels).filter(([l, v]) => l !== nativeLang && v !== 'none'));
      const r = await api.join(token, { name: name.trim(), nativeLang, region: region.trim() || undefined, levels: lv });
      if (r.guestKey) rememberGuest(r.user.id, r.guestKey);
      finish(r.user.id, r.conversation.id);
    } catch (err) {
      failed(err);
    } finally {
      setBusy(false);
    }
  };
  const joinAs = async (u: User) => {
    setBusy(true);
    setFormErr(null);
    try {
      const r = await api.join(token, { userId: u.id, guestKey: guestKeyFor(u.id) });
      finish(r.user.id, r.conversation.id);
    } catch (err) {
      failed(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="welcome join">
      <div className="wl jn">
        <div className="wl-brand jn-brand">
          <Seal size="lg" />
          <h1>
            言外<small>Subtext</small>
          </h1>
        </div>

        {app && (
          <div className="iv-note jn-app" role="note">
            <Icon n="mic" />
            <span>
              你正在<b>{app}</b>的内置浏览器里，文字聊天没问题，但麦克风可能用不了。要用语音，请点右上角 <b>···</b> 选「在浏览器中打开」。
            </span>
          </div>
        )}

        <div ref={card} className="jn-card">
          {load.k === 'loading' && <div className="jn-sk" aria-busy="true" aria-label="正在加载邀请" />}

          {load.k === 'missing' && (
            <DeadState title="没有找到这个邀请" body="链接可能复制得不完整。请让邀请你的人再发一次，或者直接把二维码给你扫。" />
          )}
          {load.k === 'dead' && (
            <DeadState
              title={load.state === 'expired' ? '这个邀请链接已经过期了' : '这个邀请链接已经被撤回了'}
              body={`${load.preview ? `「${load.preview.conversation.title}」` : '这个会话'}还在，只是这条链接不能再用来加入。请让邀请你的人重新生成一个发给你。`}
            />
          )}
          {load.k === 'error' && (
            <DeadState title={load.msg} body="网络可能不太稳定。">
              <button className="btn sec" onClick={() => setTries((n) => n + 1)}>
                <Icon n="refresh" />
                重试
              </button>
            </DeadState>
          )}

          {preview && (
            <>
              <div className="jn-h">
                <span className="lbl">你被邀请加入{preview.conversation.kind === 'group' ? '群聊' : '私聊'}</span>
                <h2 className="jn-title">{preview.conversation.title}</h2>
                <p className="jn-sub">
                  {preview.conversation.memberCount} 人 · 说 {preview.languages.map((l) => langNat(l)).join(' / ')}
                </p>
              </div>
              <ul className="jn-members" aria-label="会话成员">
                {preview.members.map((m) => (
                  <li key={m.id} className="jn-m">
                    <Avatar u={m as unknown as User} size="sm" />
                    <span className="jn-m-t">
                      <b lang={m.nativeLang}>{m.name}</b>
                      <small>
                        {m.guest && <span className="jn-guest">访客</span>}
                        {langZh(m.nativeLang)}
                        {m.region ? ` · ${m.region}` : ''}
                      </small>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="jn-how">
                <Seal />
                每个人用自己最顺手的语言说话，读到的是写给自己的那一版；称呼、语气、术语和没说出口的意思，言外 会在旁边批注。你只看得到加入之后的新消息。
              </p>

              {known && !known.guest && (
                <button className="jn-known" disabled={busy} onClick={() => joinAs(known)}>
                  <Avatar u={known} size="sm" />
                  <span className="jn-known-t">
                    <b lang={known.nativeLang}>以 {known.name} 的身份加入</b>
                    <small>这个浏览器上次用的身份</small>
                  </span>
                  <Icon n="chevR" />
                </button>
              )}
              {known && known.guest && guestKeyFor(known.id) && (
                <button className="jn-known" disabled={busy} onClick={() => joinAs(known)}>
                  <Avatar u={known} size="sm" />
                  <span className="jn-known-t">
                    <b lang={known.nativeLang}>继续用「{known.name}」加入</b>
                    <small>你之前在这个浏览器里用过的临时身份</small>
                  </span>
                  <Icon n="chevR" />
                </button>
              )}

              <form className="jn-form" onSubmit={submit} noValidate>
                <div className="jn-form-h">
                  <b>{known ? '或者用新身份加入' : '填两项就能进去'}</b>
                  <small>不用注册；身份只存在这个浏览器里</small>
                </div>
                <label className="field">
                  你的名字
                  <input className="inp" value={name} onChange={(e) => setName(e.target.value)} maxLength={32} placeholder="大家会这样称呼你" autoComplete="nickname" data-autofocus />
                </label>
                <label className="field">
                  母语 · 你最顺手的语言
                  <select className="inp" value={nativeLang} onChange={(e) => setNative(e.target.value)}>
                    {LANGS.map((l) => (
                      <option key={l} value={l}>
                        {langNat(l)}（{langZh(l)}）
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  地区（可不填）
                  <input className="inp" value={region} onChange={(e) => setRegion(e.target.value)} maxLength={40} placeholder="例如 韩国·首尔" autoComplete="country-name" />
                </label>
                {others.length > 0 && (
                  <div className="jn-lv">
                    <span className="field">这些语言你会多少？（可跳过，言外 会按你的水平决定解释多详细）</span>
                    {others.map((l) => (
                      <div key={l} className="jn-lv-row">
                        <span className="jn-lv-l" lang={l}>
                          {langNat(l)}
                        </span>
                        <Seg label={`${langZh(l)}水平`} value={levels[l] ?? 'none'} options={LV.map((v) => ({ v, label: LEVEL_LABEL[v] }))} onChange={(v) => setLevels((s) => ({ ...s, [l]: v as Level }))} />
                      </div>
                    ))}
                  </div>
                )}
                {formErr && (
                  <p className="jn-err" role="alert">
                    {formErr}
                  </p>
                )}
                <button className="btn zhu block jn-go" disabled={busy}>
                  {busy ? '正在加入…' : '加入会话'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function DeadState({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className={cx('jn-dead')} role="status">
      <span className="jn-dead-i" aria-hidden="true">
        <Icon n="lock" />
      </span>
      <b>{title}</b>
      <p>{body}</p>
      {children}
    </div>
  );
}
