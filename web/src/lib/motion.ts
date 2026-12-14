// Motion core: interruptible springs driving transform/opacity only (never layout).
// Every element gets one state machine (M) so a new target simply re-aims the running spring:
// rapid clicks never queue, never jump, and always settle exactly on the target.

export type SpringParams = readonly [stiffness: number, damping: number];

export const SP = {
  open: [260, 30], // cards / drawers opening (ζ≈.93)
  close: [380, 36], // dismissing: quicker, no bounce
  flight: [240, 26], // a sent message travelling from the composer into the stream
  pop: [520, 32], // explanation popping out of a marker (overshoot ≈4.6%)
  snap: [500, 40], // lists making room, sliding indicators
  lens: [300, 32], // bubbles changing sides when the viewer changes
  soft: [180, 24], // scrolling
  sheet: [320, 34], // bottom sheets, side panels
  card: [280, 26], // new element settling in (overshoot ≈2%)
} as const satisfies Record<string, SpringParams>;

let forcedReduce = false;
const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const systemReduced = () => Boolean(mq?.matches);
export const reduced = () => forcedReduce || systemReduced();
export function setForcedReduce(v: boolean) {
  forcedReduce = v;
  document.documentElement.classList.toggle('rm', v);
}

export interface Spring {
  readonly value: number;
  to(target: number, o?: { spring?: SpringParams; velocity?: number; onDone?: (() => void) | null }): Spring;
  set(v: number): Spring;
  stop(): Spring;
}

export function spring(init: number, onUpdate: (x: number) => void, params: SpringParams = SP.open, prec = 0.02): Spring {
  let x = init,
    v = 0,
    target = init,
    raf = 0,
    last = 0,
    done: (() => void) | null = null,
    K: number = params[0],
    C: number = params[1];
  const finish = () => {
    const d = done;
    done = null;
    d?.();
  };
  const step = (t: number) => {
    const dt = Math.min(0.032, (t - last) / 1000 || 0.016);
    last = t;
    for (let i = 0; i < 4; i++) {
      const h = dt / 4;
      v += (-K * (x - target) - C * v) * h;
      x += v * h;
    }
    if (Math.abs(v) < prec * 8 && Math.abs(x - target) < prec) {
      x = target;
      v = 0;
      raf = 0;
      onUpdate(x);
      finish();
      return;
    }
    onUpdate(x);
    raf = requestAnimationFrame(step);
  };
  const api: Spring = {
    get value() {
      return x;
    },
    to(n, o = {}) {
      target = n;
      if (o.spring) [K, C] = o.spring;
      if (o.velocity != null) v = o.velocity;
      done = o.onDone ?? null;
      if (reduced()) {
        cancelAnimationFrame(raf);
        raf = 0;
        x = target;
        v = 0;
        onUpdate(x);
        finish();
        return api;
      }
      if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(step);
      }
      return api;
    },
    set(n) {
      cancelAnimationFrame(raf);
      raf = 0;
      x = target = n;
      v = 0;
      done = null;
      onUpdate(x);
      return api;
    },
    stop() {
      cancelAnimationFrame(raf);
      raf = 0;
      done = null;
      return api;
    },
  };
  return api;
}

export interface MotionState {
  x: number;
  y: number;
  s: number;
  o: number;
  r: number;
  sy: number;
}
export type MotionTarget = Partial<MotionState>;

export interface Motion {
  st: MotionState;
  set(o: MotionTarget): Motion;
  to(o: MotionTarget, p?: SpringParams, done?: () => void): Motion;
  stop(): Motion;
}

const MKEY = Symbol('motion');
type MEl = HTMLElement & { [MKEY]?: Motion };

/** The per-element motion state machine. */
export function M(el: HTMLElement): Motion {
  const e = el as MEl;
  if (e[MKEY]) return e[MKEY]!;
  const st: MotionState = { x: 0, y: 0, s: 1, o: 1, r: 0, sy: 1 };
  const sp: Partial<Record<keyof MotionState, Spring>> = {};
  const small = (k: keyof MotionState) => k === 'o' || k === 's' || k === 'sy';
  const apply = () => {
    const id = Math.abs(st.x) < 0.05 && Math.abs(st.y) < 0.05 && st.s === 1 && st.r === 0 && st.sy === 1;
    el.style.transform = id
      ? ''
      : `translate3d(${st.x.toFixed(2)}px,${st.y.toFixed(2)}px,0) scale(${st.s.toFixed(4)},${(st.s * st.sy).toFixed(4)}) rotate(${st.r.toFixed(2)}deg)`;
    el.style.opacity = st.o >= 0.999 ? '' : String(Math.max(0, st.o).toFixed(3));
  };
  const m: Motion = {
    st,
    set(o) {
      for (const k of Object.keys(o) as (keyof MotionState)[]) {
        st[k] = o[k]!;
        sp[k]?.set(o[k]!);
      }
      apply();
      return m;
    },
    to(o, p = SP.open, done) {
      const ks = Object.keys(o) as (keyof MotionState)[];
      let n = ks.length;
      for (const k of ks) {
        if (!sp[k]) sp[k] = spring(st[k], (x) => {
          st[k] = x;
          apply();
        }, p, small(k) ? 0.0008 : 0.03);
        sp[k]!.to(o[k]!, {
          spring: p,
          onDone: () => {
            if (--n === 0) done?.();
          },
        });
      }
      if (!ks.length) done?.();
      return m;
    },
    stop() {
      for (const k of Object.keys(sp) as (keyof MotionState)[]) sp[k]!.stop();
      return m;
    },
  };
  e[MKEY] = m;
  return m;
}

export const IDENTITY: MotionTarget = { x: 0, y: 0, s: 1, o: 1, r: 0, sy: 1 };

/** Snapshot of where keyed rows currently sit, for FLIP after a re-render. */
export type RectMap = Map<string, { l: number; r: number; t: number; out: boolean }>;
export function snapRects(root: HTMLElement | null): RectMap {
  const map: RectMap = new Map();
  if (!root) return map;
  root.querySelectorAll<HTMLElement>('[data-k]').forEach((row) => {
    const c = row.querySelector<HTMLElement>(':scope>.col') || row;
    const b = c.getBoundingClientRect();
    map.set(row.dataset.k!, { l: b.left, r: b.right, t: b.top, out: row.classList.contains('out') });
  });
  return map;
}
export function playFlip(root: HTMLElement | null, first: RectMap, p: SpringParams = SP.lens) {
  if (!root) return;
  root.querySelectorAll<HTMLElement>('[data-k]').forEach((row) => {
    const f = first.get(row.dataset.k!);
    if (!f) return;
    const c = row.querySelector<HTMLElement>(':scope>.col') || row;
    const mm = M(c);
    const b = c.getBoundingClientRect();
    const out = row.classList.contains('out');
    const lx = b.left - mm.st.x,
      rx = b.right - mm.st.x,
      ty = b.top - mm.st.y;
    const dx = out === f.out ? (out ? f.r - rx : f.l - lx) : f.l - lx;
    const dy = f.t - ty;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
    mm.set({ x: dx, y: dy }).to({ x: 0, y: 0 }, p);
  });
}

/** Spring-driven scrollTop; any wheel/touch by the user interrupts it. */
const scrollers = new WeakMap<HTMLElement, Spring>();
export function scrollToY(sc: HTMLElement, y: number) {
  const tgt = Math.max(0, Math.min(y, sc.scrollHeight - sc.clientHeight));
  let s = scrollers.get(sc);
  if (!s) {
    s = spring(sc.scrollTop, (v) => {
      sc.scrollTop = v;
    }, SP.soft, 0.5);
    scrollers.set(sc, s);
    const stop = () => s!.stop();
    sc.addEventListener('wheel', stop, { passive: true });
    sc.addEventListener('touchstart', stop, { passive: true });
  } else s.set(sc.scrollTop);
  s.to(tgt);
}
export function stopScroll(sc: HTMLElement) {
  scrollers.get(sc)?.stop();
}

/** Restart a CSS keyframe class on an element (e.g. a refusal nudge). */
export function replay(el: Element | null | undefined, cls: string) {
  if (!el) return;
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
}
