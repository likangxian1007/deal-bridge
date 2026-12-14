// 言外 Subtext 文档站交互：目录抽屉、搜索、代码出处弹层、逐步流程图、标注示例、本页目录高亮。
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.body.dataset.root || './';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  // ------------------------------------------------ sidebar drawer + sections
  const menuBtn = $('.menu-btn');
  const side = $('#side');
  const setSide = (open) => {
    document.body.classList.toggle('side-open', open);
    menuBtn?.setAttribute('aria-expanded', String(open));
    if (open) side?.querySelector('a.on, a')?.focus({ preventScroll: true });
  };
  menuBtn?.addEventListener('click', () => setSide(!document.body.classList.contains('side-open')));
  $$('[data-close-side]').forEach((el) => el.addEventListener('click', () => setSide(false)));
  $$('.ss-tog').forEach((b) =>
    b.addEventListener('click', () => {
      const ss = b.closest('.ss');
      const open = !ss.classList.contains('open');
      ss.classList.toggle('open', open);
      b.setAttribute('aria-expanded', String(open));
    }),
  );
  // keep the current page visible in a long sidebar
  const cur = $('.side .ss-body a.on');
  if (cur) {
    const box = $('.side-in');
    const r = cur.getBoundingClientRect();
    if (box && r.top > box.clientHeight * 0.7) box.scrollTop = r.top - box.clientHeight / 2;
  }

  // ------------------------------------------------ theme
  $('.theme-btn')?.addEventListener('click', () => {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('docs-theme', t); } catch {}
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#0E1014' : '#FFFFFF');
  });

  // ------------------------------------------------ copy buttons
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('.copy');
    if (!btn) return;
    const pre = btn.closest('.codefig, .cref-pop')?.querySelector('pre');
    if (!pre) return;
    const text = $$('.ln', pre).length ? $$('.ln', pre).map((l) => l.textContent).join('\n') : pre.textContent;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = Object.assign(document.createElement('textarea'), { value: text });
      document.body.append(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    btn.textContent = '已复制';
    btn.classList.add('done');
    clearTimeout(btn._t);
    btn._t = setTimeout(() => {
      btn.textContent = '复制';
      btn.classList.remove('done');
    }, 1400);
  });

  // ------------------------------------------------ code reference popover
  const pop = $('#cref-pop');
  let popFor = null;
  function closePop(focus) {
    if (!popFor) return;
    const b = popFor;
    popFor = null;
    b.setAttribute('aria-expanded', 'false');
    pop.classList.remove('in');
    setTimeout(() => {
      if (!popFor) pop.hidden = true;
    }, RM.matches ? 0 : 200);
    if (focus) b.focus();
  }
  function openPop(btn) {
    const tpl = document.getElementById('cref-' + btn.dataset.ref);
    if (!tpl) return;
    if (popFor) popFor.setAttribute('aria-expanded', 'false');
    popFor = btn;
    pop.innerHTML = '';
    pop.append(tpl.content.cloneNode(true));
    pop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    placePop();
    const hot = $('.ln.hot', pop);
    const pre = $('pre', pop);
    if (hot && pre) pre.scrollTop = Math.max(0, hot.offsetTop - pre.clientHeight / 3);
    requestAnimationFrame(() => pop.classList.add('in'));
  }
  function placePop() {
    if (!popFor) return;
    const r = popFor.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    const vw = document.documentElement.clientWidth;
    let left = Math.min(Math.max(12, r.left + r.width / 2 - w / 2), vw - w - 12);
    const below = r.bottom + 8 + h < innerHeight || r.top < h + 16;
    const top = below ? r.bottom + 8 : r.top - h - 8;
    pop.style.left = left + scrollX + 'px';
    pop.style.top = top + scrollY + 'px';
    pop.style.setProperty('--ox', r.left + r.width / 2 - left + 'px');
    pop.style.setProperty('--oy', below ? '0' : '100%');
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.cref');
    if (b) {
      e.preventDefault();
      popFor === b ? closePop() : openPop(b);
      return;
    }
    if (popFor && !e.target.closest('#cref-pop')) closePop();
  });
  addEventListener('resize', placePop);

  // ------------------------------------------------ render demo marks
  $$('.render').forEach((fig) => {
    const marks = $$('.mk', fig);
    marks.forEach((m) =>
      m.addEventListener('click', () => {
        const open = m.getAttribute('aria-expanded') !== 'true';
        marks.forEach((x) => x.setAttribute('aria-expanded', 'false'));
        $$('.rnote', fig).forEach((n) => (n.hidden = true));
        if (open) {
          m.setAttribute('aria-expanded', 'true');
          const n = $(`.rnote[data-k="${m.dataset.k}"]`, fig);
          if (n) n.hidden = false;
        }
      }),
    );
    // first mark open by default so the demo explains itself
    marks[0]?.click();
  });

  // ------------------------------------------------ flow diagrams
  const SVGNS = 'http://www.w3.org/2000/svg';
  $$('.flow').forEach((fig) => {
    const data = JSON.parse(fig.dataset.flow);
    const stage = $('.flow-stage', fig);
    const svg = $('.flow-wires', fig);
    const nodes = new Map($$('.fnode', fig).map((n) => [n.dataset.id, n]));
    const caps = $$('.flow-caps li', fig);
    const dots = $$('.fdot', fig);
    const prev = $('.fprev', fig);
    const next = $('.fnext', fig);
    const play = $('.fplay', fig);
    const count = $('.flow-count b', fig);
    const n = data.steps.length;
    let k = 0;
    let timer = null;
    let wires = [];

    function draw() {
      svg.innerHTML = '';
      wires = [];
      const s = stage.getBoundingClientRect();
      svg.setAttribute('viewBox', `0 0 ${s.width} ${s.height}`);
      data.edges.forEach((e, i) => {
        const a = nodes.get(e.from);
        const b = nodes.get(e.to);
        if (!a || !b) return;
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        const A = { x: ra.left - s.left, y: ra.top - s.top, w: ra.width, h: ra.height };
        const B = { x: rb.left - s.left, y: rb.top - s.top, w: rb.width, h: rb.height };
        const acx = A.x + A.w / 2, acy = A.y + A.h / 2, bcx = B.x + B.w / 2, bcy = B.y + B.h / 2;
        let p1, p2, c1, c2, dir;
        const dx = bcx - acx, dy = bcy - acy;
        if (Math.abs(dx) * 0.6 >= Math.abs(dy)) {
          const sx = Math.sign(dx) || 1;
          p1 = { x: acx + (sx * A.w) / 2, y: acy };
          p2 = { x: bcx - (sx * B.w) / 2, y: bcy };
          const m = (p2.x - p1.x) / 2;
          c1 = { x: p1.x + m, y: p1.y };
          c2 = { x: p2.x - m, y: p2.y };
          dir = sx > 0 ? 'r' : 'l';
        } else {
          const sy = Math.sign(dy) || 1;
          p1 = { x: acx, y: acy + (sy * A.h) / 2 };
          p2 = { x: bcx, y: bcy - (sy * B.h) / 2 };
          const m = (p2.y - p1.y) / 2;
          c1 = { x: p1.x, y: p1.y + m };
          c2 = { x: p2.x, y: p2.y - m };
          dir = sy > 0 ? 'd' : 'u';
        }
        if (e.back) {
          // second wire for the return path: offset so both are visible
          const o = dir === 'r' || dir === 'l' ? { x: 0, y: 7 } : { x: 7, y: 0 };
          [p1, p2, c1, c2].forEach((p) => {
            p.x += o.x;
            p.y += o.y;
          });
        }
        const path = document.createElementNS(SVGNS, 'path');
        path.setAttribute('d', `M${p1.x},${p1.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${p2.x},${p2.y}`);
        const head = document.createElementNS(SVGNS, 'path');
        const t = 5;
        const hp = { r: `M${p2.x},${p2.y} l${-t * 1.4},${-t} v${t * 2}z`, l: `M${p2.x},${p2.y} l${t * 1.4},${-t} v${t * 2}z`, d: `M${p2.x},${p2.y} l${-t},${-t * 1.4} h${t * 2}z`, u: `M${p2.x},${p2.y} l${-t},${t * 1.4} h${t * 2}z` }[dir];
        head.setAttribute('d', hp);
        head.setAttribute('class', 'head');
        svg.append(path, head);
        let label = null;
        if (e.label) {
          label = document.createElementNS(SVGNS, 'text');
          const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
          label.setAttribute('x', mx);
          label.setAttribute('y', dir === 'r' || dir === 'l' ? my - 7 : my);
          label.setAttribute('text-anchor', dir === 'r' || dir === 'l' ? 'middle' : 'start');
          if (dir === 'd' || dir === 'u') label.setAttribute('dx', 7);
          label.textContent = e.label;
          svg.append(label);
        }
        wires[i] = { path, head, label };
      });
      apply();
    }

    function apply() {
      const st = data.steps[k] || { nodes: [], edges: [] };
      fig.classList.add('stepped');
      nodes.forEach((el, id) => {
        const on = st.nodes.includes(id);
        el.classList.toggle('on', on);
        el.classList.toggle('dim', !on);
      });
      wires.forEach((w, i) => {
        if (!w) return;
        const on = st.edges.includes(i);
        for (const el of [w.path, w.head, w.label]) {
          if (!el) continue;
          el.classList.toggle('on', on);
          el.classList.toggle('dim', !on);
        }
      });
      caps.forEach((c, i) => c.classList.toggle('on', i === k));
      dots.forEach((d, i) => {
        d.classList.toggle('on', i === k);
        d.setAttribute('aria-current', i === k ? 'step' : 'false');
      });
      // 窄屏下图比可视区宽：把当前步骤的节点横移到视野中间
      const sc = fig.querySelector('.flow-scroll');
      const lit = st.nodes.map((id) => nodes.get ? nodes.get(id) : nodes[id]).filter(Boolean);
      if (sc && lit.length && sc.scrollWidth > sc.clientWidth + 4) {
        const sr = sc.getBoundingClientRect();
        const xs = lit.map((el) => { const r = el.getBoundingClientRect(); return r.left + r.width / 2 - sr.left + sc.scrollLeft; });
        const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
        sc.scrollTo({ left: Math.max(0, mid - sc.clientWidth / 2), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
      if (count) count.textContent = String(k + 1).padStart(2, '0');
      if (prev) prev.disabled = k === 0 && !timer;
      if (next) next.disabled = k === n - 1 && !timer;
    }
    const go = (i) => {
      k = (i + n) % n;
      apply();
    };
    function stop() {
      clearInterval(timer);
      timer = null;
      fig.classList.remove('playing');
      play?.setAttribute('aria-pressed', 'false');
      apply();
    }
    function start() {
      if (n < 2) return;
      clearInterval(timer);
      timer = setInterval(() => go(k + 1), 3400);
      fig.classList.add('playing');
      play?.setAttribute('aria-pressed', 'true');
      apply();
    }
    prev?.addEventListener('click', () => {
      stop();
      go(Math.max(0, k - 1));
    });
    next?.addEventListener('click', () => {
      stop();
      go(Math.min(n - 1, k + 1));
    });
    play?.addEventListener('click', () => (timer ? stop() : (k === n - 1 && go(0), start())));
    dots.forEach((d, i) =>
      d.addEventListener('click', () => {
        stop();
        go(i);
      }),
    );
    fig.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        stop();
        go(Math.min(n - 1, k + 1));
      } else if (e.key === 'ArrowLeft') {
        stop();
        go(Math.max(0, k - 1));
      }
    });
    nodes.forEach((el, id) => {
      // clicking a node jumps to the first step that features it
      el.addEventListener('click', () => {
        const i = data.steps.findIndex((s) => s.nodes.includes(id));
        if (i >= 0) {
          stop();
          go(i);
        }
      });
    });
    draw();
    new ResizeObserver(() => draw()).observe(stage);
    if (document.fonts?.ready) document.fonts.ready.then(draw);
    // autoplay once the diagram scrolls into view; pause when it leaves
    if (!RM.matches && n > 1) {
      let autoplayed = false;
      new IntersectionObserver(
        ([en]) => {
          if (en.isIntersecting && !autoplayed) {
            autoplayed = true;
            start();
          } else if (!en.isIntersecting && timer) stop();
        },
        { threshold: 0.55 },
      ).observe(fig);
      fig.addEventListener('pointerenter', () => timer && stop(), { once: false });
    }
  });

  // ------------------------------------------------ table of contents spy
  const tocLinks = $$('.toc a[data-id]');
  if (tocLinks.length) {
    const heads = tocLinks.map((a) => document.getElementById(a.dataset.id)).filter(Boolean);
    let ticking = false;
    const spy = () => {
      ticking = false;
      const y = (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 84) + 8;
      let cur = heads[0];
      for (const h of heads) if (h.getBoundingClientRect().top <= y) cur = h;
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = heads[heads.length - 1];
      tocLinks.forEach((a) => a.classList.toggle('on', a.dataset.id === cur?.id));
      $('.totop')?.classList.toggle('show', scrollY > 600);
    };
    addEventListener('scroll', () => !ticking && (ticking = true, requestAnimationFrame(spy)), { passive: true });
    spy();
  }
  $('.totop')?.addEventListener('click', () => scrollTo({ top: 0, behavior: RM.matches ? 'auto' : 'smooth' }));
  $$('.mtoc a').forEach((a) => a.addEventListener('click', () => a.closest('details').removeAttribute('open')));

  // ------------------------------------------------ search palette
  const pal = $('#palette');
  const q = $('#pal-q');
  const list = $('#pal-list');
  const countEl = $('.pal-count', pal);
  const INDEX = (window.DOCS_INDEX || []).map((e) => ({ ...e, _t: (e.t + ' ' + (e.h || '')).toLowerCase(), _x: (e.x || '').toLowerCase() }));
  let sel = 0;
  let results = [];
  let lastFocus = null;

  const terms = (s) =>
    s
      .toLowerCase()
      .split(/[\s,，。、/]+/)
      .filter(Boolean);
  function score(e, ts) {
    let sc = 0;
    for (const t of ts) {
      const inT = e._t.indexOf(t);
      const inX = e._x.indexOf(t);
      if (inT < 0 && inX < 0) return 0;
      // 标题命中的整页排在小节和正文前面
      if (inT >= 0) sc += 10 + (inT === 0 ? 6 : 0) + (e.k === 0 ? 18 : 0) + (e.h && (e.h.toLowerCase().indexOf(t) >= 0) ? 4 : 0);
      if (inX >= 0) sc += 2 + Math.min(3, e._x.split(t).length - 1);
    }
    return sc + (e.k === 0 ? 3 : 0) + (/^engineering\//.test(e.u || '') ? 2 : 0);
  }
  function hl(text, ts) {
    let out = esc(text);
    for (const t of ts.sort((a, b) => b.length - a.length)) {
      const re = new RegExp(esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      out = out.replace(re, (m) => `<mark>${m}</mark>`);
    }
    out = out.replace(/<\/mark><mark>/g, '');
    return out.replace(/<\/mark><mark>/g, '');
  }
  function snippetAround(x, ts) {
    const lx = x.toLowerCase();
    let i = -1;
    for (const t of ts) if ((i = lx.indexOf(t)) >= 0) break;
    if (i < 0) return x.slice(0, 110);
    const s = Math.max(0, i - 36);
    return (s ? '…' : '') + x.slice(s, s + 130);
  }
  function renderResults() {
    const v = q.value.trim();
    const ts = terms(v);
    if (!ts.length) {
      // default: page list as quick jumps
      results = INDEX.filter((e) => e.k === 0).slice(0, 40);
    } else {
      results = INDEX.map((e) => ({ e, s: score(e, ts) }))
        .filter((r) => r.s > 0)
        .sort((a, b) => b.s - a.s)
        .slice(0, 40)
        .map((r) => r.e);
    }
    sel = 0;
    if (!results.length) {
      list.innerHTML = `<div class="pal-empty"><b>没有找到「${esc(v)}」</b>换个说法试试，比如接口路径、文件名或功能名。</div>`;
      countEl.textContent = '';
      return;
    }
    let lastGroup = '';
    list.innerHTML = results
      .map((e, i) => {
        const g = !ts.length && e.s !== lastGroup ? `<div class="pal-group">${esc((lastGroup = e.s))}</div>` : '';
        const title = e.h ? `${hl(e.h, ts)}<i>· ${esc(e.t)}</i>` : hl(e.t, ts);
        return `${g}<a class="pal-item" role="option" id="pi-${i}" href="${root}${e.u}" aria-selected="${i === 0}"><div class="pi-t">${title}${ts.length ? `<span class="pi-s">${esc(e.s)}</span>` : ''}</div>${e.x ? `<div class="pi-x">${hl(snippetAround(e.x, ts), ts)}</div>` : ''}</a>`;
      })
      .join('');
    countEl.textContent = ts.length ? `${results.length} 条结果` : `${results.length} 篇文档`;
    q.setAttribute('aria-activedescendant', 'pi-0');
  }
  function move(d) {
    const items = $$('.pal-item', list);
    if (!items.length) return;
    items[sel]?.setAttribute('aria-selected', 'false');
    sel = (sel + d + items.length) % items.length;
    items[sel].setAttribute('aria-selected', 'true');
    items[sel].scrollIntoView({ block: 'nearest' });
    q.setAttribute('aria-activedescendant', items[sel].id);
  }
  function openPal() {
    if (!pal.hidden) return;
    lastFocus = document.activeElement;
    closePop();
    setSide(false);
    pal.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    renderResults();
    requestAnimationFrame(() => {
      pal.classList.add('in');
      q.focus();
      q.select();
    });
  }
  function closePal() {
    if (pal.hidden) return;
    pal.classList.remove('in');
    document.documentElement.style.overflow = '';
    setTimeout(() => (pal.hidden = true), RM.matches ? 0 : 180);
    lastFocus?.focus?.();
  }
  $$('[data-search]').forEach((b) => b.addEventListener('click', openPal));
  $$('[data-close-pal]').forEach((b) => b.addEventListener('click', closePal));
  q?.addEventListener('input', renderResults);
  q?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      move(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      move(-1);
    } else if (e.key === 'Enter') {
      const a = $$('.pal-item', list)[sel];
      if (a) {
        e.preventDefault();
        closePal();
        location.href = a.href;
      }
    } else if (e.key === 'Tab') e.preventDefault();
  });
  list?.addEventListener('mousemove', (e) => {
    const a = e.target.closest('.pal-item');
    if (!a) return;
    const i = $$('.pal-item', list).indexOf(a);
    if (i !== sel) move(i - sel);
  });
  list?.addEventListener('click', (e) => {
    if (e.target.closest('.pal-item')) closePal();
  });

  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
    if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      pal.hidden ? openPal() : closePal();
    } else if (e.key === '/' && !typing && pal.hidden) {
      e.preventDefault();
      openPal();
    } else if (e.key === 'Escape') {
      if (!pal.hidden) closePal();
      else if (popFor) closePop(true);
      else if (document.body.classList.contains('side-open')) {
        setSide(false);
        menuBtn?.focus();
      }
    }
  });
  // macOS shows ⌘K
  if (/Mac|iPhone|iPad/.test(navigator.platform)) $$('kbd').forEach((k) => k.textContent === 'Ctrl K' && (k.textContent = '⌘ K'));
})();
