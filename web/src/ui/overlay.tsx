// Overlays: one anchored popover at a time (bottom sheet on phones), modals, toasts.
// All enter/exit motion is spring-driven transform/opacity and interruptible.
import { createPortal } from 'react-dom';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { M, SP } from '../lib/motion';
import { useStore, dropToast, type Toast } from '../lib/store';
import { Icon } from './Icon';

const layerEl = () => document.getElementById('layer')!;
export const isPhone = () => innerWidth < 820;

// ---------------------------------------------------------------- popover store
interface PopEntry {
  key: string;
  anchor: HTMLElement;
  render: () => ReactNode;
  cls?: string;
  label?: string;
  onClose?: () => void;
  leaving?: boolean;
  sheet?: boolean;
}
let pops: PopEntry[] = [];
const pl = new Set<() => void>();
const emit = () => pl.forEach((l) => l());
function setPops(p: PopEntry[]) {
  pops = p;
  emit();
}

export function openPop(e: Omit<PopEntry, 'leaving' | 'sheet'>) {
  const cur = pops.find((p) => !p.leaving);
  if (cur && cur.key === e.key) {
    closePop();
    return;
  }
  cur?.onClose?.();
  // the previous one leaves instantly when another opens: two cards never compete for attention
  setPops([{ ...e, sheet: isPhone() }]);
}
export function closePop(key?: string) {
  const cur = pops.find((p) => !p.leaving && (!key || p.key === key));
  if (!cur) return;
  cur.onClose?.();
  setPops(pops.map((p) => (p === cur ? { ...p, leaving: true } : p)));
}
export const popOpenKey = () => pops.find((p) => !p.leaving)?.key ?? null;
export function usePopKey() {
  return useSyncExternalStore(
    (l) => {
      pl.add(l);
      return () => pl.delete(l);
    },
    popOpenKey,
    popOpenKey,
  );
}

function place(p: HTMLElement, a: HTMLElement) {
  const r = a.getBoundingClientRect();
  const W = innerWidth,
    H = innerHeight,
    pw = p.offsetWidth,
    ph = p.offsetHeight;
  const left = Math.min(W - pw - 12, Math.max(12, r.left + r.width / 2 - pw / 2));
  const below = r.bottom + 10 + ph < H - 12 || r.top - 10 - ph < 12;
  const top = Math.max(12, Math.min(H - ph - 12, below ? r.bottom + 10 : r.top - 10 - ph));
  p.style.left = left + 'px';
  p.style.top = top + 'px';
  p.style.transformOrigin = `${Math.max(16, Math.min(pw - 16, r.left + r.width / 2 - left))}px ${below ? 0 : ph}px`;
  return below;
}

function PopView({ e }: { e: PopEntry }) {
  const ref = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current!;
    if (e.leaving) {
      const done = () => setPops(pops.filter((p) => p !== e));
      if (e.sheet) M(el).to({ y: el.offsetHeight + 20 }, SP.close, done);
      else M(el).to({ s: 0.97, o: 0, y: 4 }, SP.close, done);
      return;
    }
    if (!mounted.current) {
      mounted.current = true;
      if (e.sheet) M(el).set({ y: el.offsetHeight }).to({ y: 0 }, SP.sheet);
      else {
        const below = place(el, e.anchor);
        M(el).set({ s: 0.94, o: 0, y: below ? -6 : 6 }).to({ s: 1, o: 1, y: 0 }, SP.pop);
      }
      (el.querySelector<HTMLElement>('[data-autofocus]') || el).focus({ preventScroll: true });
    } else {
      // reopened while it was still leaving: reverse from wherever it is (interruptible)
      if (!e.sheet) place(el, e.anchor);
      M(el).to({ s: 1, o: 1, y: 0 }, SP.pop);
    }
  }, [e]);
  // stay pinned to the anchor while things scroll underneath; content can change size too
  useEffect(() => {
    if (e.sheet || e.leaving) return;
    let raf = 0;
    const re = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (!e.anchor.isConnected) return closePop(e.key);
        if (ref.current) place(ref.current, e.anchor);
      });
    };
    addEventListener('scroll', re, true);
    addEventListener('resize', re);
    const ro = new ResizeObserver(re);
    if (ref.current) ro.observe(ref.current);
    return () => {
      removeEventListener('scroll', re, true);
      removeEventListener('resize', re);
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [e]);
  // live content: re-render when the app store changes (share state, glossary edits…)
  useStore((s) => s);
  return (
    <>
      {e.sheet && <div className={'scrim on' + (e.leaving ? ' off' : '')} onClick={() => closePop(e.key)} />}
      <div
        ref={ref}
        className={(e.sheet ? 'sheet ' : 'pop ') + (e.cls ?? '') + (e.leaving ? ' leaving' : '')}
        role="dialog"
        aria-label={e.label}
        tabIndex={-1}
        data-pop={e.key}
      >
        {e.sheet && <div className="sheet-grab" aria-hidden="true" />}
        {e.render()}
      </div>
    </>
  );
}

export function PopLayer() {
  const list = useSyncExternalStore(
    (l) => {
      pl.add(l);
      return () => pl.delete(l);
    },
    () => pops,
    () => pops,
  );
  useEffect(() => {
    const down = (ev: PointerEvent) => {
      const cur = pops.find((p) => !p.leaving);
      if (!cur || cur.sheet) return;
      const t = ev.target as Node;
      if (layerEl().contains(t) && (t as Element).closest?.('[data-pop]')) return;
      if (cur.anchor.contains(t)) return;
      closePop();
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      const cur = pops.find((p) => !p.leaving);
      if (!cur) return;
      ev.stopPropagation();
      closePop();
      cur.anchor.focus?.({ preventScroll: true });
    };
    addEventListener('pointerdown', down, true);
    addEventListener('keydown', key, true);
    return () => {
      removeEventListener('pointerdown', down, true);
      removeEventListener('keydown', key, true);
    };
  }, []);
  return createPortal(
    <>
      {list.map((e) => (
        <PopView key={e.key} e={e} />
      ))}
    </>,
    layerEl(),
  );
}

// ---------------------------------------------------------------- presence (mount → animate out → unmount)
export function usePresence(open: boolean) {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);
  return { mounted: mounted || open, leaving: mounted && !open, done: () => setMounted(false) };
}

// ---------------------------------------------------------------- modal
export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
  label,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  wide?: boolean;
  label?: string;
}) {
  const pr = usePresence(open);
  const ref = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const back = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open) {
      back.current = document.activeElement;
      M(el).set({ s: 0.95, o: 0, y: 10 }).to({ s: 1, o: 1, y: 0 }, SP.pop);
      if (scrim.current) M(scrim.current).set({ o: 0 }).to({ o: 1 }, SP.open);
      (el.querySelector<HTMLElement>('[data-autofocus]') || el).focus({ preventScroll: true });
    } else if (pr.mounted) {
      M(el).to({ s: 0.96, o: 0, y: 6 }, SP.close, pr.done);
      if (scrim.current) M(scrim.current).to({ o: 0 }, SP.close);
      (back.current as HTMLElement | null)?.focus?.({ preventScroll: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pr.mounted]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.pop:not(.leaving)')) {
        e.stopPropagation();
        onClose();
      }
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!pr.mounted) return null;
  return createPortal(
    <>
      <div ref={scrim} className="scrim on modal-scrim" onClick={onClose} />
      <div className="modal-wrap">
        <div
          ref={ref}
          className={'modal' + (wide ? ' wide' : '') + (pr.leaving ? ' leaving' : '')}
          role="dialog"
          aria-modal="true"
          aria-label={label ?? (typeof title === 'string' ? title : undefined)}
          tabIndex={-1}
        >
          {title && (
            <div className="modal-h">
              <h3>{title}</h3>
              <button className="ib sm" onClick={onClose} aria-label="关闭">
                <Icon n="close" />
              </button>
            </div>
          )}
          {children}
        </div>
      </div>
    </>,
    layerEl(),
  );
}

// ---------------------------------------------------------------- toasts
function ToastView({ t, index }: { t: Toast; index: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState(false);
  const ms = t.ms ?? (t.action ? 6000 : 2800);
  const prevIndex = useRef(index);
  useLayoutEffect(() => {
    M(ref.current!).set({ y: 18, o: 0, s: 0.97 }).to({ y: 0, o: 1, s: 1 }, SP.card);
  }, []);
  // FLIP when the stack shifts
  useLayoutEffect(() => {
    const el = ref.current!;
    if (prevIndex.current !== index) {
      const dy = (index - prevIndex.current) * -(el.offsetHeight + 8);
      M(el).set({ y: M(el).st.y - dy }).to({ y: 0 }, SP.snap);
      prevIndex.current = index;
    }
  }, [index]);
  const leave = () => {
    if (leaving) return;
    setLeaving(true);
    M(ref.current!).to({ y: 10, o: 0, s: 0.97 }, SP.close, () => dropToast(t.id));
  };
  useEffect(() => {
    const h = window.setTimeout(leave, ms);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms]);
  return (
    <div ref={ref} className={'toast ' + (t.tone ?? '') + (leaving ? ' leaving' : '')} role="status">
      <span className="tx2">{t.text}</span>
      {t.action && (
        <button
          className="tbtn"
          onClick={async () => {
            leave();
            await t.action!.run();
          }}
        >
          {t.action.label}
        </button>
      )}
      {t.action && <i className="bar" style={{ ['--t' as string]: ms + 'ms' }} />}
    </div>
  );
}

export function Toasts() {
  const list = useStore((s) => s.toasts);
  return createPortal(
    <div className="toasts" aria-live="polite">
      {list
        .slice()
        .reverse()
        .map((t, i) => (
          <ToastView key={t.id} t={t} index={i} />
        ))}
    </div>,
    layerEl(),
  );
}
