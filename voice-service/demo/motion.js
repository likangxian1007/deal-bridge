// 言外 · motion：可打断弹簧 + 每元素状态机（M）
// 与 design/ui/prototype.html 同一套物理参数，保证两边手感一致。

const mq = matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = () => mq.matches;

/** [stiffness, damping] */
export const SP = {
  open: [260, 30], // 卡片展开（ζ≈.93）
  close: [380, 36], // 收起：更快更稳
  flight: [210, 25], // 消息从草稿飞进聊天
  pop: [520, 32], // 浮层从锚点弹出
  snap: [500, 40], // 让位 / 墨块滑动
  lens: [300, 32], // 换说话人时气泡换边
  soft: [180, 24], // 滚动
  card: [280, 26], // 新元素落位（过冲≈2%）
};

export function spring(init, onUpdate, params = SP.open, prec = 0.02) {
  let x = init, v = 0, target = init, raf = 0, last = 0, done = null, K = params[0], C = params[1];
  const step = (t) => {
    const dt = Math.min(0.032, (t - last) / 1000 || 0.016);
    last = t;
    for (let i = 0; i < 4; i++) {
      const h = dt / 4;
      v += (-K * (x - target) - C * v) * h;
      x += v * h;
    }
    if (Math.abs(v) < prec * 8 && Math.abs(x - target) < prec) {
      x = target; v = 0; raf = 0; onUpdate(x);
      const d = done; done = null; d && d();
      return;
    }
    onUpdate(x);
    raf = requestAnimationFrame(step);
  };
  const api = {
    get value() { return x; },
    get moving() { return !!raf; },
    to(n, o = {}) {
      target = n;
      if (o.spring) { K = o.spring[0]; C = o.spring[1]; }
      if (o.velocity != null) v = o.velocity;
      done = o.onDone || null;
      if (reduced()) {
        cancelAnimationFrame(raf); raf = 0; x = target; v = 0; onUpdate(x);
        const d = done; done = null; d && d();
        return api;
      }
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
      return api;
    },
    set(n) { cancelAnimationFrame(raf); raf = 0; x = target = n; v = 0; done = null; onUpdate(x); return api; },
    stop() { cancelAnimationFrame(raf); raf = 0; done = null; return api; },
  };
  return api;
}

/** Per-element transform state: x, y, s (scale), sy (extra y-scale), r (deg), o (opacity). */
export function M(el) {
  if (el.__m) return el.__m;
  const st = { x: 0, y: 0, s: 1, sx: 1, sy: 1, o: 1, r: 0 }, sp = {};
  const small = (k) => k === 'o' || k === 's' || k === 'sy' || k === 'sx';
  const apply = () => {
    const id = Math.abs(st.x) < 0.05 && Math.abs(st.y) < 0.05 && st.s === 1 && st.sx === 1 && st.sy === 1 && st.r === 0;
    el.style.transform = id ? '' : `translate3d(${st.x.toFixed(2)}px,${st.y.toFixed(2)}px,0) scale(${(st.s * st.sx).toFixed(4)},${(st.s * st.sy).toFixed(4)}) rotate(${st.r.toFixed(2)}deg)`;
    el.style.opacity = st.o >= 0.999 ? '' : String(Math.max(0, st.o).toFixed(3));
  };
  const m = {
    st,
    set(o) { for (const k in o) { st[k] = o[k]; if (sp[k]) sp[k].set(o[k]); } apply(); return m; },
    to(o, p = SP.open, done) {
      const ks = Object.keys(o);
      let n = ks.length;
      ks.forEach((k) => {
        if (!sp[k]) sp[k] = spring(st[k], (x) => { st[k] = x; apply(); }, p, small(k) ? 0.0008 : 0.03);
        sp[k].to(o[k], { spring: p, onDone: () => { if (--n === 0 && done) done(); } });
      });
      if (!ks.length && done) done();
      return m;
    },
    stop() { for (const k in sp) sp[k].stop(); return m; },
  };
  return (el.__m = m);
}

/**
 * Swap an element's content and let its height follow on a spring instead of jumping.
 * Height is animated from JS per frame (never a CSS layout transition), and released to `auto` at rest.
 */
export function morph(el, render, p = SP.open) {
  const h0 = el.getBoundingClientRect().height;
  if (el.__hs) el.__hs.stop();
  el.style.height = '';
  render();
  const h1 = el.getBoundingClientRect().height;
  if (reduced() || Math.abs(h1 - h0) < 2 || !h0) { el.style.height = ''; el.style.overflow = ''; return; }
  el.style.overflow = 'hidden';
  el.__hs = spring(h0, (v) => { el.style.height = v.toFixed(1) + 'px'; }, p, 0.4);
  el.__hs.to(h1, { onDone: () => { el.style.height = ''; el.style.overflow = ''; el.__hs = null; } });
}

/** Children rise into place one after another. */
export function stagger(els, { y = 8, gap = 40, p = SP.card, s = 1 } = {}) {
  [...els].forEach((el, i) => {
    M(el).set({ y, o: 0, s });
    const go = () => M(el).to({ y: 0, o: 1, s: 1 }, p);
    if (reduced() || !gap) go();
    else setTimeout(go, i * gap);
  });
}

export const wait = (ms) => new Promise((r) => setTimeout(r, reduced() ? Math.min(ms, 40) : ms));
