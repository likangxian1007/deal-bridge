import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Conversation } from '../lib/types';
import { useStore } from '../lib/store';
import { useUI, setUI, closePanel, type PanelTab } from '../lib/ui';
import { M, SP } from '../lib/motion';
import { features } from '../chat/MessageRow';
import { Margin } from '../panel/Margin';
import { Glossary } from '../panel/Glossary';
import { Members } from '../panel/Members';
import { Settings } from '../panel/Settings';
import { Icon, type IconName } from '../ui/Icon';

const TABS: { id: PanelTab; label: string; icon: IconName }[] = [
  { id: 'margin', label: '页边', icon: 'margin' },
  { id: 'glossary', label: '词典', icon: 'book' },
  { id: 'members', label: '成员', icon: 'users' },
  { id: 'settings', label: '设置', icon: 'sliders' },
];

export function Panel({ conv, wide, phone }: { conv: Conversation; wide: boolean; phone: boolean }) {
  const tab = useUI((u) => u.panelTab);
  const view = useUI((u) => u.panelView);
  const open = useUI((u) => u.panelOpen);
  const meId = useStore((s) => s.meId)!;
  const msgs = useStore((s) => s.messages[conv.id]);
  const insights = useStore((s) => s.insights);
  const ref = useRef<HTMLElement>(null);
  const ind = useRef<HTMLSpanElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const prevTab = useRef(tab);
  const [leaving, setLeaving] = useState<{ tab: PanelTab; dir: number; key: string } | null>(null);
  const full = features(conv);

  const badge: Partial<Record<PanelTab, number>> = {};
  if (full) {
    badge.margin = Object.values(insights).filter((i) => i.convId === conv.id && i.userId === meId && i.kind === 'misunderstanding' && i.status === 'shown').length || undefined;
    const fresh = conv.glossary.filter((g) => !g.removed && g.source === 'ai' && !g.lockedBy && Date.now() - g.createdAt < 10 * 60_000).length;
    badge.glossary = fresh || undefined;
  }
  void msgs;

  // drawer / sheet
  const drawer = !wide;
  const [mounted, setMounted] = useState(open);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !drawer) {
      if (el) {
        M(el).set({ x: 0, y: 0, o: 1 });
        el.style.visibility = '';
      }
      return;
    }
    if (open) {
      setMounted(true);
      el.style.visibility = 'visible';
      if (phone) M(el).set({ x: 0, y: M(el).st.y || el.offsetHeight }).to({ y: 0 }, SP.sheet);
      else M(el).set({ y: 0, x: M(el).st.x || el.offsetWidth }).to({ x: 0 }, SP.sheet);
    } else if (mounted) {
      const done = () => {
        el.style.visibility = '';
        setMounted(false);
      };
      if (phone) M(el).to({ y: el.offsetHeight }, SP.close, done);
      else M(el).to({ x: el.offsetWidth }, SP.close, done);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, drawer, phone]);

  // drawer: the chat behind it is inert, so focus moves in on open, Escape closes it, focus returns to the toggle
  useEffect(() => {
    if (!drawer || !open) return;
    const el = ref.current;
    // the sheet becomes visible a frame or two after open: keep trying for a few frames
    let raf = 0;
    let tries = 0;
    const focusIn = () => {
      if (!el || el.contains(document.activeElement)) return;
      el.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
      if (!el.contains(document.activeElement) && ++tries < 20) raf = requestAnimationFrame(focusIn);
    };
    raf = requestAnimationFrame(focusIn);
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.pop:not(.leaving), .modal:not(.leaving)')) closePanel();
    };
    addEventListener('keydown', k);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('keydown', k);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.panel-tog')?.focus({ preventScroll: true }));
    };
  }, [drawer, open]);

  // tab indicator
  useLayoutEffect(() => {
    const t = tabs.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    const i = ind.current;
    if (!t || !i) return;
    i.style.width = t.offsetWidth + 'px';
    if (prevTab.current === tab) M(i).set({ x: t.offsetLeft - 3 });
    else M(i).to({ x: t.offsetLeft - 3 }, SP.snap);
  });

  // crossfade between tabs / views
  const viewKey = tab + ':' + (view ? view.type + ('messageId' in view ? view.messageId ?? '' : '') + ('userId' in view ? view.userId : '') : '');
  const prevKey = useRef(viewKey);
  useLayoutEffect(() => {
    if (prevKey.current === viewKey) return;
    const order = (k: string) => TABS.findIndex((t) => k.startsWith(t.id));
    const dir = order(viewKey) === order(prevKey.current) ? (view ? 1 : -1) : order(viewKey) > order(prevKey.current) ? 1 : -1;
    prevKey.current = viewKey;
    prevTab.current = tab;
    const el = body.current?.querySelector<HTMLElement>('.pv.cur');
    if (el) M(el).set({ x: dir * 34, o: 0 }).to({ x: 0, o: 1 }, SP.open);
    setLeaving(null);
  }, [viewKey, tab, view]);

  const pane = (t: PanelTab) =>
    t === 'margin' ? <Margin conv={conv} /> : t === 'glossary' ? <Glossary conv={conv} /> : t === 'members' ? <Members conv={conv} /> : <Settings conv={conv} />;

  return (
    <>
      {drawer && (open || mounted) && <div className={'scrim panel-scrim' + (open ? '' : ' off')} onClick={closePanel} />}
      <aside ref={ref} className={'panel' + (drawer && (open || mounted) ? ' open' : '')} aria-label="言外 侧栏" aria-hidden={drawer && !open ? true : undefined}>
        {phone && <div className="grab" aria-hidden="true" />}
        <div className="p-tabs">
          <div className="p-tabs-in" role="tablist" ref={tabs}>
            <span className="p-ind" ref={ind} aria-hidden="true" />
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                className="p-tab"
                aria-selected={tab === t.id}
                onClick={() => {
                  if (tab === t.id && view) setUI({ panelView: null });
                  else setUI({ panelTab: t.id, panelView: null });
                }}
              >
                <Icon n={t.icon} />
                {t.label}
                {badge[t.id] ? <span className="badge">{badge[t.id]}</span> : null}
              </button>
            ))}
          </div>
          <button className="ib sm p-close" onClick={closePanel} aria-label="关闭侧栏">
            <Icon n="close" />
          </button>
        </div>
        <div className="p-body" ref={body}>
          {leaving && <div className="pv leaving">{pane(leaving.tab)}</div>}
          <div className="pv cur" role="tabpanel" key={conv.id + meId}>
            {pane(tab)}
          </div>
        </div>
      </aside>
    </>
  );
}
