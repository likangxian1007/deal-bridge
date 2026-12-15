// Before anyone is chosen: pick whose eyes to look through. The demo plays everyone from one browser.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { User } from '../lib/types';
import { useStore } from '../lib/store';
import { api, ApiError } from '../lib/api';
import { viewAs } from '../lib/session';
import { headline, langNat, langZh } from '../lib/lex';
import { M, SP } from '../lib/motion';
import { Avatar } from '../ui/Avatar';
import { Icon, Seal } from '../ui/Icon';

export function Welcome() {
  const loadError = useStore((s) => s.loadError);
  const conn = useStore((s) => s.conn);
  const [people, setPeople] = useState<User[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    setErr(null);
    api.users().then(
      (us) => live && setPeople(us.filter((u) => !u.guest).sort((a, b) => a.createdAt - b.createdAt)),
      (e) => live && setErr(e instanceof ApiError && e.status ? e.message : '连不上服务器'),
    );
    return () => {
      live = false;
    };
  }, [tries]);

  // the cards settle in one after another
  useLayoutEffect(() => {
    const cards = grid.current?.querySelectorAll<HTMLElement>('.persona');
    cards?.forEach((el, i) => {
      M(el).set({ y: 14, o: 0 });
      window.setTimeout(() => M(el).to({ y: 0, o: 1 }, SP.card), 40 * i);
    });
  }, [people]);

  const problem = err ?? (conn === 'error' ? loadError : null);

  return (
    <div className="welcome">
      <div className="wl">
        <div className="wl-brand">
          <Seal size="lg" />
          <h1>
            言外<small>Subtext</small>
          </h1>
        </div>
        <p className="wl-lead">
          跨语言、跨文化的聊天。每个人都用自己最顺手的语言说话，读到的是<em>写给自己</em>的那一版：称呼和语气按你们的关系来，术语按你的行业来；对方没说出口的意思，言外 会在旁边批注。
        </p>

        {/* the three things plain machine translation gets wrong (each example verified against Google Translate) */}
        <ol className="wl-pts">
          <li>
            <span className="wl-pt-n" aria-hidden="true">
              敬
            </span>
            <span className="wl-pt-t">
              <b>语气与称呼</b>
              <span>
                对韩国公司说「部长」，译成 <span lang="ko">부장님</span>，不是政府的 <span lang="ko">장관님</span>；回上级的「收到」是“知道了”，不是“包裹已签收”。上文在说面料送检，「出来了没？」问的是检测结果；Google 单翻这一句，会译成韩语的“你出柜了吗”。
              </span>
            </span>
          </li>
          <li>
            <span className="wl-pt-n" aria-hidden="true">
              术
            </span>
            <span className="wl-pt-t">
              <b>你的背景与行业术语</b>
              <span>kk 是复旦研究生，同时帮家里在义乌做面料外贸；档案里写着这条，所以「克重」译成 GSM，「信保」就是 Trade Assurance，不是“信用保险”。</span>
            </span>
          </li>
          <li>
            <span className="wl-pt-n" aria-hidden="true">
              声
            </span>
            <span className="wl-pt-t">
              <b>语音</b>
              <span>按住说「下周二，不对，下周三交货」，对方只收到一句：下周三交货。</span>
            </span>
          </li>
        </ol>

        <div className="wl-h">
          <span>以谁的身份进入</span>
          <span>演示：一个浏览器轮流扮演每个人，进去之后也可以随时切换</span>
        </div>

        {problem && (
          <div className="wl-err" role="alert">
            <b>{problem}</b>
            <p>
              先在仓库根目录运行 <code>npm run dev</code>（会同时启动服务器 8787 和网页 5173），再
              <button className="ob" onClick={() => setTries((n) => n + 1)}>
                重试
              </button>
              。
            </p>
          </div>
        )}

        <div className="personas" ref={grid}>
          {!people && !err && [0, 1, 2, 3].map((i) => <div key={i} className="persona sk" aria-hidden="true" />)}
          {people?.map((u) => (
            <button key={u.id} className="persona" onClick={() => viewAs(u.id)} disabled={conn === 'loading'}>
              <Avatar u={u} size="lg" />
              <span className="persona-t">
                <b lang={u.nativeLang}>{u.name}</b>
                <small>
                  母语{langZh(u.nativeLang)} · {langNat(u.nativeLang)}
                  {u.region ? ` · ${u.region}` : ''}
                </small>
                {(headline(u) || u.culture) && <span className="occ">{headline(u) || u.culture}</span>}
              </span>
            </button>
          ))}
        </div>

        <div className="wl-foot">
          <Icon n="split" />
          <span>想同时看两个人读到的版本？</span>
          <a className="ob" href="?split=u_kk,u_seoyeon">
            双屏对照：kk | 박서연
          </a>
          <a className="ob" href="?split=u_kk,u_yuki">
            kk | Yuki
          </a>
        </div>
      </div>
    </div>
  );
}

/** two identities side by side, each in its own frame */
export function Split({ ids }: { ids: string[] }) {
  return (
    <div className="split">
      {ids.slice(0, 2).map((id) => (
        <iframe key={id} title={`以 ${id} 的身份看`} src={`?as=${encodeURIComponent(id)}`} />
      ))}
    </div>
  );
}

export function Boot() {
  return (
    <div className="boot" aria-busy="true">
      <Seal size="lg" />
    </div>
  );
}
