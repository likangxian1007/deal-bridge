import { APP_HOME } from '../platform/util';
// Layout and routing: rail | chat | right panel, with 「我」 as its own page.
// ≥1180 three columns · 820–1179 the panel becomes a drawer · <820 one screen at a time, the panel a bottom sheet.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore, setCollectedHook, toast } from '../lib/store';
import { useUI, getUI, setUI, openPanel, openConv } from '../lib/ui';
import { viewAs } from '../lib/session';
import { M, SP } from '../lib/motion';
import { Rail } from './Rail';
import { Panel } from './Panel';
import { Welcome, Split, Boot } from './Welcome';
import { ChatView, ChatEmpty } from '../chat/ChatView';
import { MePage } from '../me/MePage';
import { PopLayer, Toasts } from '../ui/overlay';
import { JoinPage } from '../platform/JoinPage';
import { ExternalPage } from '../platform/ExternalPage';
import { FaceMode } from '../platform/FaceMode';
import { CaptionRoom } from '../platform/CaptionRoom';

function useWidth() {
  const [w, setW] = useState(() => innerWidth);
  useEffect(() => {
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setW(innerWidth));
    };
    addEventListener('resize', on);
    return () => {
      removeEventListener('resize', on);
      cancelAnimationFrame(raf);
    };
  }, []);
  return w;
}

const urlParams = () => new URLSearchParams(location.search);
const AS_KEY = 'yanwai.as';
function remembered(): string | null {
  try {
    return localStorage.getItem(AS_KEY);
  } catch {
    return null;
  }
}

// F16 PWA share_target lands on /share?title=&text=&url=: keep the text for the 「在别的软件里聊？」 page
if (/\/share\/?$/.test(location.pathname)) {
  const p = urlParams();
  const text = [p.get('title'), p.get('text'), p.get('url')].filter(Boolean).join('\n').trim();
  setUI({ shared: { text, at: Date.now() }, page: 'external', pane: 'chat' });
  history.replaceState(null, '', APP_HOME + (p.get('as') ? `?as=${encodeURIComponent(p.get('as')!)}` : ''));
}

const joinToken = () => /^\/join\/([\w-]+)\/?$/.exec(location.pathname)?.[1] ?? null;

export function App() {
  const [token, setToken] = useState(joinToken);
  if (token)
    return (
      <>
        <JoinPage
          token={token}
          onJoined={(userId, convId) => {
            history.replaceState(null, '', `${APP_HOME}?as=${encodeURIComponent(userId)}&conv=${encodeURIComponent(convId)}`);
            setToken(null);
          }}
        />
        <Toasts />
      </>
    );
  const split = urlParams().get('split');
  if (split) return <Split ids={split.split(',').filter(Boolean)} />;
  return <Shell />;
}

function Shell() {
  const meId = useStore((s) => s.meId);
  const conn = useStore((s) => s.conn);
  const [booting, setBooting] = useState(() => !!(urlParams().get('as') || remembered()));

  // come back as whoever was here last (?as= wins), optionally straight into ?conv=
  useEffect(() => {
    const params = urlParams();
    const id = params.get('as') || remembered();
    if (!id) return;
    viewAs(id).finally(() => {
      const c = params.get('conv');
      if (c) openConv(c);
      if (getUI().shared) setUI({ page: 'external', pane: 'chat' });
      setBooting(false);
    });
  }, []);

  // remember the identity for the next visit
  useEffect(() => {
    try {
      if (meId) localStorage.setItem(AS_KEY, meId);
    } catch {
      /* private mode */
    }
  }, [meId]);

  // "新收录 N 条": glossary terms 言外 picked up from a message in the open conversation
  useEffect(() => {
    setCollectedHook((m, added) => {
      if (m.convId !== getUI().convId) return;
      toast({
        text: added.length === 1 ? `言外 把「${added[0]}」收进了词典` : `言外 新收录了 ${added.length} 个词`,
        action: { label: '看看', run: () => openPanel('glossary') },
      });
    });
    return () => setCollectedHook(null);
  }, []);

  let body;
  if (meId) body = <Main />;
  else if (booting || conn === 'loading') body = <Boot />;
  else body = <Welcome />;
  return (
    <>
      {body}
      <PopLayer />
      <Toasts />
    </>
  );
}

function Main() {
  const width = useWidth();
  const wide = width >= 1180;
  const phone = width < 820;
  const convId = useUI((u) => u.convId);
  const page = useUI((u) => u.page);
  const pane = useUI((u) => u.pane);
  const stage = useUI((u) => u.stage);
  const conv = useStore((s) => (convId ? s.convs[convId] : undefined));

  // a conversation that disappeared (other viewer, demo reset): fall back to the list
  useEffect(() => {
    if (convId && !conv) setUI({ convId: null, pane: 'list' });
  }, [convId, conv]);

  // phones: the chat / 我 screen slides over the rail
  const front = useRef<HTMLDivElement>(null);
  const showFront = !phone || pane === 'chat';
  const firstSlide = useRef(true);
  useLayoutEffect(() => {
    const el = front.current?.firstElementChild as HTMLElement | null;
    if (!el) return;
    if (!phone) {
      M(el).set({ x: 0 });
      el.style.visibility = '';
      return;
    }
    const w = el.offsetWidth || innerWidth;
    if (showFront) {
      el.style.visibility = '';
      if (firstSlide.current) M(el).set({ x: 0 });
      else M(el).set({ x: M(el).st.x || w }).to({ x: 0 }, SP.sheet);
    } else if (firstSlide.current) {
      M(el).set({ x: w });
      el.style.visibility = 'hidden';
    } else {
      M(el).to({ x: w }, SP.close, () => {
        if (getUI().pane === 'list') el.style.visibility = 'hidden';
      });
    }
    firstSlide.current = false;
  }, [phone, showFront, page, convId]);

  const me = page === 'me';
  const ext = page === 'external';

  // whatever is covered (the rail under the phone chat screen, the chat under the drawer, everything under a
  // full-screen stage) leaves the tab order and the accessibility tree (docs/ui/spec.md §4)
  const panelOpen = useUI((u) => u.panelOpen);
  const drawer = !wide && panelOpen && !!conv && !me && !ext;
  useEffect(() => {
    const app = front.current?.parentElement;
    const rail = app?.querySelector(':scope > .rail');
    const screen = front.current?.firstElementChild;
    rail?.toggleAttribute('inert', !!stage || drawer || (phone && showFront));
    screen?.toggleAttribute('inert', !!stage || drawer);
    app?.querySelector(':scope > .panel')?.toggleAttribute('inert', !!stage);
  });
  const cls = 'app' + (me || ext ? ' me-page' : !conv ? ' no-panel' : '');
  return (
    <div className={cls} data-pane={phone ? pane : undefined}>
      <Rail />
      <div className="front" ref={front}>
        {me ? <MePage /> : ext ? <ExternalPage /> : conv ? <ChatView key={conv.id} conv={conv} wide={wide} /> : <ChatEmpty />}
      </div>
      {!me && !ext && conv && <Panel conv={conv} wide={wide} phone={phone} />}
      {stage?.kind === 'face' && <FaceMode convId={stage.convId} onClose={() => setUI({ stage: null })} />}
      {stage?.kind === 'captions' && stage.convId && <CaptionRoom convId={stage.convId} onClose={() => setUI({ stage: null })} />}
    </div>
  );
}
