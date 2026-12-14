// Segmented control whose ink block springs from the old option to the new one.
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { M, SP } from '../lib/motion';
import { cx } from '../lib/lex';

export interface SegOption {
  v: string;
  label: ReactNode;
  title?: string;
}

export function Seg({
  value,
  options,
  onChange,
  label,
  full,
  disabled,
  className,
}: {
  value: string | null;
  options: SegOption[];
  onChange: (v: string) => void;
  label: string;
  full?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const ind = useRef<HTMLSpanElement>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    const root = ref.current,
      el = ind.current;
    if (!root || !el) return;
    const sync = (animate: boolean) => {
      const b = root.querySelector<HTMLElement>(':scope>button[aria-pressed="true"]');
      if (!b) {
        el.style.opacity = '0';
        return;
      }
      el.style.opacity = '';
      el.style.width = b.offsetWidth + 'px';
      if (animate) M(el).to({ x: b.offsetLeft }, SP.snap);
      else M(el).set({ x: b.offsetLeft });
    };
    sync(!first.current);
    first.current = false;
    const ro = new ResizeObserver(() => sync(false));
    ro.observe(root);
    return () => ro.disconnect();
  }, [value, options.length]);
  return (
    <div ref={ref} className={cx('seg', full && 'full', className)} role="group" aria-label={label}>
      <span ref={ind} className="seg-ind" aria-hidden="true" />
      {options.map((o) => (
        <button key={o.v} type="button" aria-pressed={o.v === value} title={o.title} disabled={disabled} onClick={() => o.v !== value && onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ on, onChange, title, desc, disabled }: { on: boolean; onChange: (v: boolean) => void; title: ReactNode; desc?: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" className="sw-row" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}>
      <span className="sw-t">
        <b>{title}</b>
        {desc && <small>{desc}</small>}
      </span>
      <span className="sw" aria-hidden="true" />
    </button>
  );
}
