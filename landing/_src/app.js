/* ===== config: change the repo here once ===== */
const REPO = 'https://github.com/likangxian1007/deal-bridge';

(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const RM = matchMedia('(prefers-reduced-motion: reduce)');
const E = { out: 'cubic-bezier(.2,.8,.2,1)', spring: 'cubic-bezier(.32,1.32,.52,1)' };
const anim = (el, kf, o = {}) => RM.matches || !el || !el.animate ? { finished: Promise.resolve(), cancel() {} } : el.animate(kf, Object.assign({ duration: 300, easing: E.out }, o));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, RM.matches ? Math.min(ms, 30) : ms));
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const ICON = {
  lock: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2.5" y="6" width="9" height="6.5" rx="1.5"/><path d="M4.5 6V4.5a2.5 2.5 0 0 1 5 0V6"/></svg>',
  edit: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M10.5 2.8 13.2 5.5 6 12.7l-3.3.6.6-3.3z"/></svg>',
  del: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/></svg>',
  ok: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m3.5 8.5 3 3 6-6.5"/></svg>',
  no: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg>',
  lk: '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><rect x="2" y="5" width="8" height="5.5" rx="1.2"/><path d="M3.8 5V3.8a2.2 2.2 0 0 1 4.4 0V5"/></svg>',
  id: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="1.5" y="2.5" width="11" height="9" rx="2"/><circle cx="5" cy="6.3" r="1.5"/><path d="M3 9.6c.4-1 1.1-1.5 2-1.5s1.6.5 2 1.5M8.6 5.5h2.4M8.6 7.8h2"/></svg>',
  warn: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M7 2.2 12.5 11.5h-11z"/><path d="M7 6v2.6M7 10v.2"/></svg>',
  check: '<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m2 5.2 2 2L8 3"/></svg>',
  play: '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M6 4.5v11l9-5.5z"/></svg>',
  rel: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="5" cy="4.6" r="2"/><path d="M1.6 12c.3-2 1.6-3.2 3.4-3.2S8.1 10 8.4 12"/><circle cx="10" cy="5.4" r="1.6"/><path d="M9.6 8.9c1.6 0 2.6 1 2.8 3.1"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>',
  stop: '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><rect x="5" y="4.5" width="3.5" height="11" rx="1"/><rect x="11.5" y="4.5" width="3.5" height="11" rx="1"/></svg>'
};
const CHEV = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m3 4.5 3 3 3-3"/></svg>';

/* ---------- repo links ---------- */
$$('[data-repo]').forEach(a => a.href = REPO);
$$('[data-repo-text]').forEach(s => s.textContent = REPO + '.git');
$$('[data-repo-name]').forEach(s => s.textContent = REPO.split('/').pop());

/* ---------- signature: marks draw in ---------- */
function ink(root, base = 0) {
  if (RM.matches || !root) return;
  // 叠起来的面板里，没显示的那几块不画（切过去时 swapStack 会再画一次）
  $$('.mk', root).filter(m => { const v = m.closest('.stack>.v'); return !v || v.classList.contains('on') || !root.contains(v) || v === root; }).forEach((m, i) => {
    m.classList.remove('draw'); void m.offsetWidth;
    m.style.setProperty('--ink-d', (base + i * 0.09).toFixed(2) + 's'); m.classList.add('draw');
  });
}

/* ---------- nav ---------- */
const nav = $('#nav');
const onScroll = () => nav.classList.toggle('stuck', scrollY > 8);
addEventListener('scroll', onScroll, { passive: true }); onScroll();
const navLinks = $$('.nav-links a[href^="#"]');
const navRow = $('.nav-row');
const secObs = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  navLinks.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id));
  const a = $(`a[href="#${e.target.id}"]`, navRow);
  if (a && navRow.offsetParent) navRow.scrollTo({ left: Math.max(0, a.offsetLeft - 24), behavior: RM.matches ? 'auto' : 'smooth' });
}), { rootMargin: '-45% 0px -50% 0px' });
['problem', 'profile', 'features', 'voice', 'commerce', 'how', 'roles', 'open-source'].forEach(id => secObs.observe(document.getElementById(id)));

/* ---------- reveal ---------- */
const rvObs = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('in'); ink(e.target, .25); rvObs.unobserve(e.target); }
}), { rootMargin: '0px 0px -8% 0px' });
$$('.rv').forEach(el => rvObs.observe(el));

/* ---------- segmented control ---------- */
function Seg(el, onChange, initial) {
  const btns = $$('button', el);
  const thumb = document.createElement('span'); thumb.className = 'thumb'; el.prepend(thumb);
  let value = null;
  const place = () => {
    const b = btns.find(b => b.dataset.v === value); if (!b) return;
    if (el.classList.contains('wrapok')) {
      thumb.style.clipPath = `inset(${b.offsetTop - 3}px ${Math.max(0, el.clientWidth - 6 - (b.offsetLeft - 3) - b.offsetWidth)}px ${Math.max(0, el.clientHeight - 6 - (b.offsetTop - 3) - b.offsetHeight)}px ${Math.max(0, b.offsetLeft - 3)}px round 999px)`;
      return;
    }
    const W = el.clientWidth - 6, L = b.offsetLeft - 3, w = b.offsetWidth;
    thumb.style.clipPath = `inset(0 ${Math.max(0, W - L - w)}px 0 ${Math.max(0, L)}px round 999px)`;
  };
  const set = (v, fire = true) => {
    if (v === value) return; value = v;
    const attr = el.getAttribute('role') === 'tablist' ? 'aria-selected' : 'aria-pressed';
    btns.forEach(b => { b.setAttribute(attr, String(b.dataset.v === v)); if (attr === 'aria-selected') b.tabIndex = b.dataset.v === v ? 0 : -1; });
    place(); if (fire) onChange && onChange(v);
  };
  btns.forEach(b => b.addEventListener('click', () => set(b.dataset.v)));
  el.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const live = btns.filter(b => !b.disabled);
    let i = live.findIndex(b => b.dataset.v === value);
    i = (i + (e.key === 'ArrowRight' ? 1 : -1) + live.length) % live.length;
    live[i].focus(); set(live[i].dataset.v); e.preventDefault();
  });
  new ResizeObserver(place).observe(el);
  if (document.fonts) document.fonts.ready.then(place);
  set(initial, false);
  return { set, get: () => value, place, btns };
}
// cross-fade a .stack without ghosting: old leaves first, new enters after
function swapStack(stack, v) {
  let on = null;
  $$(':scope > .v', stack).forEach(el => {
    const hit = el.dataset.v === v;
    if (!hit && el.classList.contains('on')) el.classList.add('out'); else if (hit) el.classList.remove('out');
    el.classList.toggle('on', hit); el.inert = !hit; if (hit) on = el;
  });
  ink(on, .16);
  return on;
}

/* ---------- folds ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-fold]'); if (!b) return;
  const f = document.getElementById(b.dataset.fold);
  const open = !f.classList.contains('open');
  f.classList.toggle('open', open); b.setAttribute('aria-expanded', String(open));
});

/* ================= NOTES (popover) ================= */
const KIND = { slang: '网络梗', term: '术语', hon: '称呼 · 敬语', sub: '言外之意', cul: '文化', tone: '语气', ctx: '上下文', brand: '关于名字', trade: '外贸术语', miss: 'Google 译错了', clean: '语音整理' };
const KCOL = { slang: 'slang', term: 'slang', trade: 'slang', hon: 'hon', cul: 'hon', sub: 'sub', brand: 'sub', tone: 'tone', ctx: 'tone', miss: 'bad', clean: 'ok' };
const confHtml = c => c ? `<span class="conf">把握 <i>${[1, 2, 3].map(i => `<b class="${i <= c ? 'f' : ''}"></b>`).join('')}</i> ${['', '低', '中', '高'][c]}</span>` : '';
const whyHtml = (t, off) => `<div class="n-why" ${off ? 'style="background:var(--bad-soft);color:var(--bad)"' : ''}>${ICON.id}<span>${t}</span></div>`;
function body(main, extra, conf, alt) {
  return `<div class="n-body">${main}</div>${extra ? `<div class="n-gloss n-plain">${extra}</div>` : ''}<div class="n-foot">${confHtml(conf)}${alt ? `<span>${alt}</span>` : ''}</div>`;
}
const NOTES = {
  brand: { kind: 'brand', title: '为什么叫“言外”', html: () => `<div class="n-body">言外之意：说话人没有直接说出口、但希望对方听懂的部分。该怎么称呼、语气多客气、行话指什么、委婉的拒绝……只看字面的翻译最先丢掉的，就是它。</div><div class="n-foot">像这样带下划线的词，都可以点开。</div>` },
  kkssi: { kind: 'hon', title: 'kk씨', html: () => body('「씨」是礼貌但带一点距离的称呼。前辈这样叫后辈，说明你们还不算很熟，不是冷淡。等熟了她可能会直接叫你的名字。', '读音 ssi。用于名字后面，不能单独用来称呼人。', 3) },
  bap: { kind: 'cul', title: '언제 밥 한번 먹어요', html: () => body('韩国常见的客套寒暄，类似中文的“改天请你吃饭”。表达好感，不一定是真的约饭；想真约，可以接着问具体时间。', '读音 eon-je bap han-beon meo-geo-yo。常用于分别、道谢或夸奖之后。', 2, '也可能是：她真的想约你') },
  hh: { kind: 'tone', title: 'ㅎㅎ', html: () => body('韩语里轻轻笑的拟声，语气友好、轻松，相当于“嘿嘿”。不要理解成中文网络里带点敷衍的“呵呵”。', '是 하하（哈哈）的缩写。', 3) }
};

const note = $('#note'), noteInner = $('#noteInner'), noteKind = $('#noteKind'), noteTitle = $('#noteTitle'), noteArrow = $('#noteArrow');
let noteAnchor = null, noteAnim = null, noteSrc = null;
const noteContent = src => NOTES[src.key];
function placeNote() {
  if (!noteAnchor) return false;
  const r = noteAnchor.getBoundingClientRect(); const w = note.offsetWidth, h = note.offsetHeight;
  const vw = document.documentElement.clientWidth;
  let left = r.left + r.width / 2 - w / 2; left = Math.max(12, Math.min(vw - w - 12, left));
  let top = r.bottom + 12; let flip = false;
  if (top + h > innerHeight - 8 && r.top - h - 12 > 70) { top = r.top - h - 12; flip = true; }
  note.classList.toggle('below-flip', flip);
  note.style.left = (left + scrollX) + 'px'; note.style.top = (top + scrollY) + 'px';
  noteArrow.style.left = Math.max(14, Math.min(w - 24, r.left + r.width / 2 - left - 6)) + 'px';
  note.style.transformOrigin = `${r.left + r.width / 2 - left}px ${flip ? '100%' : '0'}`;
  return flip;
}
function renderNote(swap) {
  const c = noteContent(noteSrc);
  noteKind.textContent = KIND[c.kind];
  const k = KCOL[c.kind];
  const plain = k === 'bad' || k === 'ok';
  note.style.setProperty('--mk-soft', plain ? `var(--${k}-soft)` : `var(--m-${k}-soft)`); note.style.setProperty('--mk-ink', plain ? `var(--${k})` : `var(--m-${k}-ink)`);
  noteTitle.textContent = c.title;
  noteInner.innerHTML = c.html();
  if (swap) anim(noteInner, [{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 240 });
}
function openNote(anchor, src) {
  if (noteAnchor === anchor) { closeNote(); return; }
  const wasOpen = !!noteAnchor;
  if (noteAnchor) noteAnchor.setAttribute('aria-expanded', 'false');
  noteAnchor = anchor; noteSrc = src; anchor.setAttribute('aria-expanded', 'true');
  renderNote(wasOpen);
  note.classList.add('on');
  const flip = placeNote();
  noteAnim && noteAnim.cancel();
  noteAnim = wasOpen
    ? anim(note, [{ opacity: .6 }, { opacity: 1 }], { duration: 200 })
    : anim(note, [{ opacity: 0, transform: `translateY(${flip ? 8 : -8}px) scale(.94)` }, { opacity: 1, transform: 'none' }], { duration: 360, easing: E.spring });
}
function closeNote(focusBack) {
  if (!noteAnchor) return;
  const a = noteAnchor; a.setAttribute('aria-expanded', 'false'); noteAnchor = null;
  noteAnim && noteAnim.cancel();
  noteAnim = anim(note, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-4px) scale(.97)' }], { duration: 160 });
  noteAnim.finished.then(() => { if (!noteAnchor) note.classList.remove('on'); }).catch(() => {});
  if (RM.matches) note.classList.remove('on');
  if (focusBack && document.body.contains(a)) a.focus();
}
const closeIfDetached = () => { if (noteAnchor && !document.body.contains(noteAnchor)) closeNote(); };
$('#noteX').addEventListener('click', () => closeNote(true));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && noteAnchor) closeNote(true); });
document.addEventListener('pointerdown', e => { if (noteAnchor && !note.contains(e.target) && !e.target.closest('.mk,.tagchip,[data-keep-note]')) closeNote(); });
addEventListener('resize', () => placeNote());
document.addEventListener('click', e => {
  const m = e.target.closest('.mk[data-note]'); if (!m) return;
  if (!NOTES[m.dataset.note]) return;
  openNote(m, { type: 'static', key: m.dataset.note });
});

/* ================= TOAST (with batched undo) ================= */
let toastTimer, toastUndo = null, toastOn = false, batch = { scope: null, items: [] };
const toastEl = $('#toast');
function showToast(text, undo) {
  $('#toastText').textContent = text; $('#toastUndo').style.display = undo ? '' : 'none'; toastUndo = undo;
  if (!toastOn) { toastEl.classList.add('on'); anim(toastEl, [{ opacity: 0, transform: 'translate(-50%,16px)' }, { opacity: 1, transform: 'translate(-50%,0)' }], { duration: 360, easing: E.spring }); }
  else anim($('#toastText'), [{ opacity: .3 }, { opacity: 1 }], { duration: 220 });
  toastOn = true;
  clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, 5000);
}
function hideToast() {
  if (!toastOn) return; toastOn = false; batch = { scope: null, items: [] }; toastUndo = null;
  anim(toastEl, [{ opacity: 1, transform: 'translate(-50%,0)' }, { opacity: 0, transform: 'translate(-50%,12px)' }], { duration: 200 }).finished.then(() => { if (!toastOn) toastEl.classList.remove('on'); });
}
function undoable(scope, label, restore) {
  if (!(toastOn && batch.scope === scope)) batch = { scope, items: [] };
  batch.items.push({ label, restore });
  const items = batch.items;
  showToast(items.length > 1 ? `已删除 ${items.length} 条：${items.map(i => i.label).join('、')}` : `已删除“${label}”`, () => { items.slice().reverse().forEach(i => i.restore()); });
}
$('#toastUndo').addEventListener('click', () => { const u = toastUndo; clearTimeout(toastTimer); hideToast(); u && u(); });

/* ================= HERO ================= */
// 三个卖点各一个页签；Google 译文全部来自 docs/evidence/google-translate（2026-12-15 实测），一字不改
const PROOF = '<a class="n-link" href="docs/more/google-translate.html">看实测截图</a>';
const miss = (main, extra, day = '15') => `<div class="n-body">${main}</div>${extra ? `<div class="n-gloss n-plain">${extra}</div>` : ''}<div class="n-foot"><span>Google 翻译网页版 · 2026-12-${day} 实测</span>${PROOF}</div>`;
const mkb = (k, cls, t) => `<button class="mk ${cls}" data-note="${k}" aria-expanded="false">${t}</button>`;
const bad = (k, t) => mkb(k, 't-bad', t);
const PROF = 'kk 的档案：义乌服装面料外贸，主要走阿里国际站';
const DEL = '<span class="hx-del">下周二，不对，</span>';
const HX = {
  tone: [
    { id: 'bz', chip: '部长 · 韩语', dir: '中文 → 韩语', ctx: ['rel', '对方：韩国客户公司的部长，比你年长、职位高'], src: '部长，这个需求下周一给不了，最快周三。',
      g: ['ko', `${bad('g-bz1', '장관님')}, 다음 주 월요일까지는 이 요청을 ${bad('g-bz2', '처리해 드릴 수 없습니다')}. 가장 빨리 해드릴 수 있는 것은 수요일입니다.`],
      y: ['ko', `${mkb('y-bz1', 't-hon', '부장님')}, 이 건은 다음 주 월요일까지는 ${mkb('y-bz2', 't-tone', '어려울 것 같습니다')}. 빠르면 수요일에 드릴 수 있습니다.`] },
    { id: 'wz', chip: '王总 · 日语', dir: '中文 → 日语', ctx: ['rel', '对方：日本合作公司的社长，正式商业伙伴'], src: '王总，合同我发您邮箱了，您有空看一下。',
      g: ['ja', `${bad('g-wz', '王様')}、契約書をメールでお送りしました。お時間のある時にご確認をお願いいたします。`],
      y: ['ja', `${mkb('y-wz1', 't-hon', '王社長')}、契約書をメールでお送りしました。${mkb('y-wz2', 't-tone', 'お手すきの際にご確認いただけますと幸いです')}。`] },
    { id: 'sd', chip: '收到 · 韩语', dir: '中文 → 韩语', ctx: ['rel', '对方：韩国公司的上级，刚给你派了活'], src: '收到，马上安排。',
      g: ['ko', `${bad('g-sd', '받았습니다')}. 즉시 처리하겠습니다.`],
      y: ['ko', `${mkb('y-sd', 't-hon', '네, 알겠습니다')}. 바로 진행하겠습니다.`] },
    { id: 'cl', chip: '出来了没 · 韩语', dir: '中文 → 韩语', ctx: ['rel', '对方：韩国客户公司的대표，正式商业伙伴'], prev: ['上一条 · kk', '上周送去 SGS 的面料检测。'], src: '出来了没？',
      g: ['ko', `${bad('g-cl', '너 커밍아웃했어?')}`],
      y: ['ko', `${mkb('y-cl2', 't-hon', '대표님')}, ${mkb('y-cl1', 't-tone', 'SGS 시험 결과')} 나왔나요?`] }
  ],
  trade: [
    { id: 'kz', chip: '克重 · 英语', dir: '中文 → 英语 · 发给海外买家', ctx: ['prof', PROF], src: '这批货克重不够，手感偏薄。',
      g: ['en', `This batch of goods is ${bad('g-kz', 'underweight')} and feels too thin.`],
      y: ['en', `The ${mkb('y-kz', '', 'fabric GSM')} on this batch is below spec, so it feels thin.`] },
    { id: 'xb', chip: '信保 · 英语', dir: '中文 → 英语 · 发给海外买家', ctx: ['prof', PROF], src: '能不能走信保？尾款见提单副本付。',
      g: ['en', `Can we use ${bad('g-xb', 'credit insurance')}?The balance is to be paid upon presentation of a copy of the bill of lading.`],
      y: ['en', `Can we place this through ${mkb('y-xb1', '', 'Trade Assurance')}? Balance due against a copy of the ${mkb('y-xb2', '', 'B/L')}.`] },
    { id: 'xl', chip: '限流 · 英语', dir: '中文 → 英语 · 发给海外买家', ctx: ['prof', PROF], src: '这个链接被限流了。',
      g: ['en', `This ${bad('g-xl1', 'link')} has been ${bad('g-xl2', 'rate-limited')}.`],
      y: ['en', `This ${mkb('y-xl1', '', 'listing')} is being ${mkb('y-xl2', '', 'throttled by the platform')} (its traffic/exposure has been cut).`] }
  ],
  voice: [
    { id: 'v1', chip: '改口 · 英语', voice: 1, dir: '语音转写 → 英语', ctx: ['rel', '对方：海外客户，正式商业伙伴'], src: `我们${DEL}下周三交货。`, clean: '我们下周三交货。',
      g: ['en', `We’ll make the delivery ${bad('g-v1', 'next Tuesday—no, wait,')} next Wednesday.`],
      y: ['en', `We’ll deliver ${mkb('y-v1', 't-ok', 'next Wednesday')}.`] },
    { id: 'v2', chip: '改口 · 韩语', voice: 1, dir: '语音转写 → 韩语', ctx: ['rel', '对方：韩国客户，正式商业伙伴'], src: `我们${DEL}下周三交货。`, clean: '我们下周三交货。',
      g: ['ko', `${bad('g-v2', '다음 주 화요일에 배송해 드릴게요. 아니,')} 다음 주 수요일에 배송해 드릴게요.`],
      y: ['ko', `${mkb('y-v2a', 't-ok', '다음 주 수요일에')} ${mkb('y-v2b', 't-hon', '납품하겠습니다')}.`] },
    { id: 'v3', chip: '加量 · 英语', voice: 1, dir: '语音转写 → 英语', ctx: ['rel', '对方：海外客户，正在谈价'], src: '价格的话<span class="hx-fill">嗯</span>就按上次说的那个来吧然后数量再加<span class="hx-del">一百个不对加</span>两百个', clean: '价格就按上次说的，数量再加两百个。',
      g: ['en', `…let’s add ${bad('g-v3', 'another 100... no, make that')} 200 more.`],
      y: ['en', `Price as we agreed last time, and ${mkb('y-v3', 't-ok', 'add 200 more units')}.`] }
  ]
};
const CLEAN = '言外先整理再翻译：说错重来的部分去掉，只留改口后的意思。删掉了什么你都看得见，可以一键恢复。';
Object.assign(NOTES, {
  'g-bz1': { kind: 'miss', title: '장관님 = 政府部长', html: () => miss('「장관님」是政府里的部长（部长级官员）。公司里的“部长”在韩语里是「부장님」，这里把客户公司的职位翻成了政府官职。') },
  'g-bz2': { kind: 'miss', title: '처리해 드릴 수 없습니다', html: () => miss('字面是“无法为您处理”。对上级客户直接说“做不了”，在韩国职场显得生硬。') },
  'y-bz1': { kind: 'hon', title: '부장님', html: () => body('公司里的部长是「부장」，加「님」表示尊敬，是称呼客户公司部长的标准说法。') + whyHtml('依据：对方是韩国客户公司的部长，比你年长、职位高') },
  'y-bz2': { kind: 'tone', title: '어려울 것 같습니다', html: () => body('“恐怕有困难”：韩国职场对上级表达“做不到”的常用委婉说法，后面紧跟替代方案（最快周三）。') },
  'g-wz': { kind: 'miss', title: '王様 = 国王陛下', html: () => miss('日语里「王様」是“国王、王上”。“王总”的“王”被当成了国王，对方读到的是“国王陛下，合同已发到您邮箱”。') },
  'y-wz1': { kind: 'hon', title: '王社長', html: () => body('“总”指公司老总，日语用「社長」。姓 + 社長，是称呼客户公司老总的标准说法。') + whyHtml('依据：对方是日本合作公司的社长') },
  'y-wz2': { kind: 'tone', title: 'お手すきの際に…幸いです', html: () => body('“您方便的时候确认一下就太好了”：对客户请托时更郑重、也不催促的说法。') },
  'g-sd': { kind: 'miss', title: '받았습니다 = 东西收到了', html: () => miss('「받았습니다」是“（东西）收到了”，像在说快递签收了。回上级的“收到”，意思是“知道了、明白了”。') },
  'y-sd': { kind: 'hon', title: '네, 알겠습니다', html: () => body('“好的，明白了”：韩国职场回上级“收到”的说法，接着「바로 진행하겠습니다」表示马上去办。') + whyHtml('依据：对方是你的上级') },
  'g-cl': { kind: 'miss', title: '커밍아웃 = 出柜', html: () => miss('只看“出来了没”这一句，Google 猜成了“你出柜了吗？”，还用了朋友之间的平语。聊天翻译一条一条地翻，看不到上一条在说检测。', '对照：把上一条消息一起贴进去，Google 就译成「결과는 나왔나요?」（结果出来了吗？）。错的原因是看不到上文。', '16') },
  'y-cl1': { kind: 'ctx', title: '出来了没 → 检测结果出来了吗', html: () => body('言外翻译时带着这段对话的上文：上一条说的是送 SGS 的面料检测，所以“出来了”指检测结果出来了。省掉的主语补回来，对方一读就懂。') + whyHtml('依据：上一条消息“上周送去 SGS 的面料检测。”') },
  'y-cl2': { kind: 'hon', title: '대표님', html: () => body('对方是客户公司的대표（老板），问进度时先称呼「대표님」，句尾用「-나요」的礼貌问句，不用朋友之间的平语。') + whyHtml('依据：对方是韩国客户公司的대표') },
  'g-kz': { kind: 'miss', title: 'underweight', html: () => miss('“克重不够”被理解成货物缺斤少两。在面料行业，克重是每平方米布的克数（GSM），决定布料厚薄。', '对照：句子里自带“面料”时（“这个面料的克重是多少？”），Google 能译成 fabric weight。可平时说话不会每句都带上背景。') },
  'y-kz': { kind: 'term', title: '克重 → fabric GSM', html: () => body('GSM = grams per square metre，面料厚薄的指标。“不够”译成 below spec：低于约定的规格。', '', 3) + whyHtml('依据 ' + PROF) },
  'g-xb': { kind: 'miss', title: 'credit insurance', html: () => miss('“信保”被译成信用保险。在阿里国际站上，“走信保”是走 Trade Assurance（信用保障订单）。', '对照：“我们支持信保下单。”这种自带“下单”线索的句子，Google 能译对 Trade Assurance。') },
  'y-xb1': { kind: 'trade', title: '信保 → Trade Assurance', html: () => body('阿里国际站的信用保障服务：买家通过平台下单付款，由平台担保交易。', '', 3) + whyHtml('依据 ' + PROF) },
  'y-xb2': { kind: 'trade', title: '提单 → B/L', html: () => body('Bill of Lading，提单。“见提单副本付尾款”是外贸常见的付款条件：卖家发货拿到提单后发副本给买家，买家付清尾款。') },
  'g-xl1': { kind: 'miss', title: 'link', html: () => miss('电商里说的“链接”是一个商品页（listing），不是网址。') },
  'g-xl2': { kind: 'miss', title: 'rate-limited', html: () => miss('rate-limited 是接口被限速，技术用语。电商说的“限流”，是平台压低了这个商品的曝光和流量。') },
  'y-xl1': { kind: 'term', title: '链接 → listing', html: () => body('商品页。跨境平台上的卖家都这么叫。') + whyHtml('依据 ' + PROF) },
  'y-xl2': { kind: 'term', title: '限流 → throttled by the platform', html: () => body('平台在给这个商品限流：搜索排名和曝光被压低。括号里补一句解释，免得对方以为是技术故障。') },
  'g-v1': { kind: 'miss', title: '口误原样翻过去了', html: () => miss('说错的“下周二”和改口一起被翻给了客户。对方可能只记住了前半句。') },
  'y-v1': { kind: 'clean', title: '只留下周三', html: () => body(CLEAN) },
  'g-v2': { kind: 'miss', title: '两个日期各说一遍', html: () => miss('“周二送货。不，周三送货”被翻成两句完整的话，客户很容易记错。') },
  'y-v2a': { kind: 'clean', title: '只留下周三', html: () => body(CLEAN) },
  'y-v2b': { kind: 'hon', title: '납품하겠습니다', html: () => body('对客户用「납품」（向客户交货）和郑重的합쇼체，比「배송해 드릴게요」更像正式的商务回复。') + whyHtml('依据：对方是韩国客户，正式商业伙伴') },
  'g-v3': { kind: 'miss', title: '数量改口留在译文里', html: () => miss('“加一百个，不对，加两百个”原样译出。谈价格时，这种改口最容易让对方按错的数字下单。') },
  'y-v3': { kind: 'clean', title: '只留两百个', html: () => body('整理时去掉了“嗯”和说错的“一百个，不对”，数量只留最终的两百个。关键数字发送前还会再核对一遍。') }
});
const heroStack = $('#heroStack'), heroCases = $('#heroCases'), heroDemo = $('#heroDemo');
const heroCur = { tab: 'tone', pick: { tone: 'bz', trade: 'kz', voice: 'v1' } };
const langAttr = l => `lang="${l}" class="${l}"`;
function hxHtml(c) {
  return `<div class="hx-src">
      <div class="hx-meta">${c.voice ? `<span class="hx-mic" aria-hidden="true">${ICON.mic}</span>` : '<span class="av kk xs" aria-hidden="true">kk</span>'}<b>${c.voice ? 'kk 按住说的' : 'kk 写的'}</b><span>${c.dir}</span></div>
      ${c.prev ? `<div class="hx-prev"><b>${c.prev[0]}</b><span>${c.prev[1]}</span></div>` : ''}<div class="bubble hx-said">${c.src}</div>
      <div class="hx-ctx"><span class="cchip ${c.ctx[0]}">${c.ctx[0] === 'prof' ? ICON.id : ICON.rel}<span>${c.ctx[1]}</span></span></div>
    </div>
    <div class="hx-out g"><div class="hx-lab"><b>Google 翻译（实测）</b><span class="tip">点红线看错在哪</span></div><p ${langAttr(c.g[0])}>${c.g[1]}</p></div>
    <div class="hx-out y"><div class="hx-lab"><span class="logo-mark" aria-hidden="true">言</span><b>言外</b><span class="tip">点下划线看为什么</span></div>${c.clean ? `<div class="hx-clean">先整理：${c.clean}</div>` : ''}<p ${langAttr(c.y[0])}>${c.y[1]}</p></div>`;
}
Object.values(HX).flat().forEach(c => { const v = document.createElement('div'); v.className = 'v hx'; v.dataset.v = c.id; v.innerHTML = hxHtml(c); heroStack.appendChild(v); });
function heroShow(id, animate) {
  closeNote();
  const on = swapStack(heroStack, id);
  $$('.chip', heroCases).forEach(b => { const hit = b.dataset.c === id; b.classList.toggle('on', hit); b.setAttribute('aria-checked', String(hit)); b.tabIndex = hit ? 0 : -1; });
  if (!on || !animate) return;
  $$(':scope > *', on).forEach((r, i) => anim(r, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: 100 + i * 80, fill: 'backwards' }));
  ink(on, .34);
}
function renderCaseChips(tab, animate) {
  heroCases.innerHTML = HX[tab].map(c => `<button class="chip" role="radio" data-c="${c.id}" aria-checked="false">${c.chip}</button>`).join('');
  if (animate) anim(heroCases, [{ opacity: 0, transform: 'translateX(8px)' }, { opacity: 1, transform: 'none' }], { duration: 300 });
}
function syncPts() { $$('#heroPts button').forEach(b => { const on = b.dataset.tab === heroCur.tab; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'); }); }
const heroSeg = Seg($('#heroSeg'), tab => { heroCur.tab = tab; renderCaseChips(tab, true); heroShow(heroCur.pick[tab], true); syncPts(); }, 'tone');
heroCases.addEventListener('keydown', e => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const bs = $$('.chip', heroCases); let i = bs.findIndex(b => b.dataset.c === heroCur.pick[heroCur.tab]);
  i = (i + (e.key === 'ArrowRight' ? 1 : -1) + bs.length) % bs.length; bs[i].focus(); bs[i].click(); e.preventDefault();
});
heroCases.addEventListener('click', e => {
  const b = e.target.closest('[data-c]'); if (!b || b.dataset.c === heroCur.pick[heroCur.tab]) return;
  heroCur.pick[heroCur.tab] = b.dataset.c; heroShow(b.dataset.c, true);
});
$('#heroPts').addEventListener('click', e => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  heroSeg.set(b.dataset.tab);
  const r = heroDemo.getBoundingClientRect();
  if (r.top > innerHeight - 180 || r.bottom < 120) heroDemo.scrollIntoView({ block: 'start', behavior: RM.matches ? 'auto' : 'smooth' });
});
renderCaseChips('tone'); heroShow('bz'); syncPts();

/* ================= PROFILE ================= */
let FACTS = [
  { id: 'f1', kind: '身份', text: '复旦大学研究生，社会计算方向', src: 'self', st: 'ok' },
  { id: 'f2', kind: '在做的事', text: '跨文化沟通研究；最近在做访谈和问卷编码', src: 'self', st: 'ok' },
  { id: 'f3', kind: '常用术语', text: 'SNA（社会网络分析）、编码（质性研究的 coding）、信效度、被试', src: 'ai', from: '首尔×上海 联合课题组', st: 'ok' },
  { id: 'f4', kind: '在做的事', text: '兼职帮家里在义乌做外贸：服装面料，主要走阿里国际站', src: 'self', st: 'ok' },
  { id: 'f5', kind: '常用术语', text: 'MOQ、打样、交期、包邮等外贸词', src: 'ai', from: '与 박서연 的私聊', st: 'wait' },
  { id: 'f6', kind: '说话风格', text: '和同辈聊天很口语，爱用网络梗；私聊随意，正式场合会切换语气', src: 'ai', from: '首尔×上海 联合课题组', st: 'wait' }
];
const FKINDS = ['身份', '专业领域', '在做的事', '常用术语', '说话风格'];
let fEditing = null, fid = 10;
const factsEl = $('#facts');
const fact = id => FACTS.find(f => f.id === id);
const active = id => { const f = fact(id); return !!f && f.st === 'ok' && !f._new; };
const srcText = f => f.src === 'self' ? '你自己写的' : f.src === 'edit' ? '你改过的' : `言外从「${esc(f.from)}」归纳`;
const stHtml = f => f.st === 'ok' ? '<span class="st ok">已确认 · 生效中</span>' : f.st === 'wait' ? '<span class="st wait">待你确认 · 暂不使用</span>' : '<span class="st no">已标为不对 · 不再使用</span>';
function factHtml(f) {
  if (fEditing === f.id) return `<li class="fact editing" data-id="${f.id}">
    <div style="display:grid;gap:6px"><select class="ed" data-f="kind" aria-label="类别">${FKINDS.map(k => `<option ${k === f.kind ? 'selected' : ''}>${k}</option>`).join('')}</select>
    <input class="ed" data-f="text" value="${esc(f.text)}" placeholder="例如：最近在做问卷的信效度检验" aria-label="这一条的内容"></div>
    <div class="fa"><button class="fbtn pri" data-fa="save">保存</button><button class="fbtn" data-fa="cancel">取消</button></div>
    <div class="ferr" aria-live="polite"></div></li>`;
  const acts = f.st === 'wait' ? `<button class="fbtn pri" data-fa="confirm">确认</button><button class="fbtn" data-fa="wrong">这条不对</button>`
    : f.st === 'no' ? `<button class="fbtn" data-fa="unwrong">撤销标记</button><button class="fbtn ic" data-fa="del" aria-label="删除这一条">${ICON.del}</button>`
    : `<button class="fbtn ic" data-fa="edit" aria-label="修改这一条">${ICON.edit}</button><button class="fbtn ic" data-fa="del" aria-label="删除这一条">${ICON.del}</button>`;
  return `<li class="fact ${f.st === 'wait' ? 'wait' : f.st === 'no' ? 'wrong' : ''}" data-id="${f.id}">
    <div><div class="fk"><em>${esc(f.kind)}</em>${stHtml(f)}</div><div class="ft">${esc(f.text)}</div><span class="fs">${srcText(f)}</span></div>
    <div class="fa">${acts}</div></li>`;
}
function renderFacts(flashId) {
  factsEl.innerHTML = FACTS.map(factHtml).join('');
  const real = FACTS.filter(f => !f._new);
  const w = real.filter(f => f.st === 'wait').length;
  $('#pfCount').textContent = `${real.length} 条${w ? ` · ${w} 条待你确认` : ' · 都已确认'}`;
  if (flashId) { const el = $(`.fact[data-id="${flashId}"]`, factsEl); el && anim(el, [{ boxShadow: `0 0 0 4px ${css('--brand-soft')}`, borderColor: css('--brand') }, { boxShadow: '0 0 0 0 transparent' }], { duration: 900 }); }
  if (fEditing) { const i = $('.fact.editing input', factsEl); i && i.focus(); }
}
function factsChanged(id) { renderFacts(id); refreshLabs(); refreshBiz(); renderHotwords(); }
factsEl.addEventListener('click', e => {
  const b = e.target.closest('[data-fa]'); if (!b) return;
  const li = b.closest('.fact'), f = fact(li.dataset.id), act = b.dataset.fa;
  if (act === 'confirm') { f.st = 'ok'; factsChanged(f.id); showToast(`已确认：之后的翻译会用到“${f.kind}”这一条`); }
  if (act === 'wrong') { f.st = 'no'; factsChanged(f.id); }
  if (act === 'unwrong') { f.st = f.src === 'ai' ? 'wait' : 'ok'; factsChanged(f.id); }
  if (act === 'edit') { fEditing = f.id; renderFacts(); }
  if (act === 'cancel') { if (f._new) FACTS = FACTS.filter(x => x !== f); fEditing = null; renderFacts(); }
  if (act === 'save') saveFact(li, f);
  if (act === 'del') {
    const i = FACTS.indexOf(f);
    anim(li, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(20px)' }], { duration: 180 }).finished.then(() => {
      FACTS = FACTS.filter(x => x !== f); factsChanged();
      undoable('fact', f.kind + '：' + (f.text.length > 10 ? f.text.slice(0, 10) + '…' : f.text), () => { FACTS.splice(Math.min(i, FACTS.length), 0, f); factsChanged(f.id); });
    });
  }
});
factsEl.addEventListener('keydown', e => {
  const li = e.target.closest('.fact.editing'); if (!li) return;
  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); saveFact(li, fact(li.dataset.id)); }
  if (e.key === 'Escape') { e.stopPropagation(); $('[data-fa="cancel"]', li).click(); }
});
factsEl.addEventListener('input', e => { if (e.target.matches('.ed')) { e.target.removeAttribute('aria-invalid'); const er = $('.ferr', e.target.closest('.fact')); if (er) er.textContent = ''; } });
function saveFact(li, f) {
  const inp = $('[data-f="text"]', li), text = inp.value.trim(), kind = $('[data-f="kind"]', li).value;
  if (!text) {
    inp.setAttribute('aria-invalid', 'true'); $('.ferr', li).textContent = '先写下这一条的内容，再保存。'; inp.focus();
    anim(li, [{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], { duration: 300 });
    return;
  }
  const changed = text !== f.text || kind !== f.kind;
  if (f._new) { delete f._new; f.src = 'self'; f.st = 'ok'; }
  else if (changed) { f.src = f.src === 'self' ? 'self' : 'edit'; f.st = 'ok'; }
  Object.assign(f, { text, kind }); fEditing = null; factsChanged(f.id);
}
$('#factAdd').addEventListener('click', () => {
  const cur = fEditing && fact(fEditing);
  if (cur && cur._new) { const li = $('.fact.editing', factsEl); const i = $('input', li); i.focus(); anim(li, [{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 260 }); return; }
  const f = { id: 'n' + (++fid), kind: '专业领域', text: '', src: 'self', st: 'ok', _new: true };
  FACTS.push(f); fEditing = f.id; renderFacts();
  const li = $(`.fact[data-id="${f.id}"]`, factsEl); anim(li, [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 300 });
  li.scrollIntoView({ block: 'nearest', behavior: RM.matches ? 'auto' : 'smooth' });
});
renderFacts();
function litFact(id) {
  const el = $(`.fact[data-id="${id}"]`, factsEl); if (!el) return;
  $$('.fact.lit', factsEl).forEach(x => x.classList.remove('lit'));
  el.classList.add('lit'); clearTimeout(litFact.t); litFact.t = setTimeout(() => el.classList.remove('lit'), 1800);
  const r = el.getBoundingClientRect(); if (r.top < 90 || r.bottom > innerHeight) el.scrollIntoView({ block: 'center', behavior: RM.matches ? 'auto' : 'smooth' });
}
const why = (text, fid, off) => `<button class="whychip ${off ? 'off' : ''}" ${fid ? `data-fact="${fid}"` : 'tabindex="-1"'} title="${esc(text)}">${ICON.id}<span>${esc(text)}</span></button>`;
$('#lab').addEventListener('click', e => { const c = e.target.closest('[data-fact]'); if (c) litFact(c.dataset.fact); });
$('#lab').addEventListener('pointerover', e => { const c = e.target.closest('[data-fact]'); if (c) { const el = $(`.fact[data-id="${c.dataset.fact}"]`, factsEl); el && el.classList.add('lit'); } });
$('#lab').addEventListener('pointerout', e => { const c = e.target.closest('[data-fact]'); if (c) { const el = $(`.fact[data-id="${c.dataset.fact}"]`, factsEl); el && el.classList.remove('lit'); } });

/* -- lab notes -- */
const UNSURE = '言外在 kk 的档案里找不到可用的领域信息，只能按通用义翻。不确定他指的是写程序、数据编码，还是质性研究的编码；读者可以私下问言外，或直接问 kk。';
Object.assign(NOTES, {
  'a-kz': { kind: 'term', title: '克重 → fabric GSM', html: () => body('克重是面料每平方米的克数（GSM），决定布料厚薄。“不够”译成 below spec：低于约定的规格，不是货物缺斤少两。', '', 3) + whyHtml('依据 kk 的档案：义乌服装面料外贸，主要走阿里国际站') },
  'a-kz-u': { kind: 'term', title: '克重 → underweight（不确定）', html: () => body('不知道说话人做哪一行，“克重不够”只能按字面理解成货物分量不足。Google 翻译实测也是这样译的。读者可以私下问言外，或直接问 kk。', '', 1) },
  'a-xb': { kind: 'trade', title: '信保 → Trade Assurance', html: () => body('阿里国际站的信用保障订单：买家通过平台下单付款，由平台担保交易。B/L 是提单，“见提单副本付尾款”是外贸常见的付款条件。', '', 3) + whyHtml('依据 kk 的档案：主要走阿里国际站') },
  'a-pr0': { kind: 'term', title: 'PR → 풀 리퀘스트', html: () => body('PR = pull request，代码合并请求。说话人做软件开发，按工程里的意思翻。') + whyHtml('依据说话人的档案：做软件开发') },
  'a-pr1': { kind: 'term', title: 'PR → 홍보', html: () => body('PR = public relations，公关、宣传。说话人做公关，按公关里的意思翻，译成“홍보 자료”。') + whyHtml('依据说话人的档案：做公关') },
  'a-xb-u': { kind: 'term', title: '信保 → credit insurance（不确定）', html: () => body('不知道说话人在哪个平台做生意，“信保”只能按字面理解成信用保险。Google 翻译实测也是这样译的。', '', 1) },
  'b-sna': { kind: 'term', title: 'SNA（给 Lucas）', html: () => body('Social Network Analysis，社会网络分析。用 Lucas 熟悉的领域打比方：就是一张 network graph 背后的统计，谁和谁相连、谁处在中心。', 'Lucas 看到的是英文版解释，这里显示中文对照。', 3) + whyHtml('依据 Lucas 的档案：做数据可视化 → 用他领域里的类比；译名来自群词典') },
  'b-code': { kind: 'term', title: 'code（给 Lucas）', html: () => body('这里的 code 是质性研究的编码：按主题给访谈记录打标签、归类，不是写程序。', 'Lucas 中文入门，给了完整一句解释。', 3) + whyHtml('依据 kk 的档案：常用术语里有“编码（质性研究的 coding）”') },
  'b-code-ko': { kind: 'term', title: '코딩（给 지민）', html: () => body('코딩 = 质性研究的编码（按主题给访谈材料归类），不是写程序。지민 中文日常，给一句话提示。', '', 3) + whyHtml('依据 kk 的档案：常用术语里有“编码（质性研究的 coding）”') },
  'b-unsure': { kind: 'term', title: '编码（不确定）', html: () => body(UNSURE, '', 1) }
});
/* -- lab A: speaker profile disambiguates -- */
const WORDS = {
  kz: { label: '克重', by: ['kk', 'kk'], say: '这批货克重不够，手感偏薄。', sayNote: 'kk 发给海外买家（中文原文）', reader: ['sy', 'B', '海外买家读到'], spk: ['kk · 服装面料外贸', '档案里没有他的行业'],
    out: i => (i === 0 && active('f4'))
      ? { t: 'The <button class="mk" data-note="a-kz" aria-expanded="false">fabric GSM</button> on this batch is below spec, so it feels thin.', lang: 'en', why: why('kk 的档案 · 在做的事：义乌服装面料外贸', 'f4') }
      : { t: 'This batch of goods is <button class="mk t-bad" data-note="a-kz-u" aria-expanded="false">underweight</button> and feels too thin.', lang: 'en',
          n: i === 0 ? 'kk 档案里“在做的事”这一条已被删除或标为不对，言外不再知道他做面料，“克重”只能按字面翻成货物分量不足，并在解释里提醒对方。' : '说话人的档案里没有行业信息，“克重”只能按字面翻成货物分量不足（Google 翻译实测也是这样）。买家很可能以为货缺斤少两。',
          why: i === 0 ? why('kk 的档案 · 在做的事：这一条不可用', null, true) : '' } },
  xb: { label: '信保', by: ['kk', 'kk'], say: '能不能走信保？尾款见提单副本付。', sayNote: 'kk 发给海外买家（中文原文）', reader: ['sy', 'B', '海外买家读到'], spk: ['kk · 主要走阿里国际站', '档案里没有他的平台'],
    out: i => (i === 0 && active('f4'))
      ? { t: 'Can we place this through <button class="mk" data-note="a-xb" aria-expanded="false">Trade Assurance</button>? Balance due against a copy of the B/L.', lang: 'en', why: why('kk 的档案 · 在做的事：主要走阿里国际站', 'f4') }
      : { t: 'Can we use <button class="mk t-bad" data-note="a-xb-u" aria-expanded="false">credit insurance</button>? The balance is to be paid upon presentation of a copy of the bill of lading.', lang: 'en',
          n: i === 0 ? 'kk 档案里“在做的事”这一条已被删除或标为不对，言外不知道他走阿里国际站，“信保”只能按字面翻成信用保险。' : '说话人的档案里没有平台信息，“信保”只能按字面翻成信用保险（Google 翻译实测也是这样）。',
          why: i === 0 ? why('kk 的档案 · 在做的事：这一条不可用', null, true) : '' } },
  pr: { label: 'PR', by: null, say: 'PR 我明天发你。', sayNote: '同一句中文，两个不同的人说', reader: null, spk: ['做软件开发的人', '做公关的人'],
    out: i => i === 0
      ? { t: '<span class="ko" lang="ko"><button class="mk" data-note="a-pr0" aria-expanded="false">PR(풀 리퀘스트)</button>은 내일 보내 드릴게요.</span>', why: why('说话人的档案：做软件开发 → pull request') }
      : { t: '<span class="ko" lang="ko"><button class="mk" data-note="a-pr1" aria-expanded="false">홍보 자료(PR)</button>는 내일 보내 드릴게요.</span>', why: why('说话人的档案：做公关 → public relations') } },
};
const lab = { word: 'kz', spk: '0', rcv: 'lc', hw: 'on' };
const wordChips = $('#wordChips');
Object.entries(WORDS).forEach(([k, w]) => { const b = document.createElement('button'); b.className = 'chip'; b.textContent = w.label; b.dataset.w = k; b.onclick = () => { if (lab.word === k) return; lab.word = k; lab.spk = '0'; spkSeg.set('0', false); syncWord(); renderA(true); }; wordChips.appendChild(b); });
const spkSeg = Seg($('#spkSeg'), v => { lab.spk = v; renderA(true); }, '0');
function syncWord() {
  const w = WORDS[lab.word];
  $$('.chip', wordChips).forEach(b => b.classList.toggle('on', b.dataset.w === lab.word));
  spkSeg.btns.forEach((b, i) => b.textContent = w.spk[i]); spkSeg.place();
}
function outCard(o, reader) {
  return `<div class="out"><div class="o-h">${reader ? `<span class="av ${reader[0]}" aria-hidden="true">${reader[1]}</span><span>${reader[2]}</span>` : '<span>译成韩语时</span>'}</div>
    <div class="o-t ${o.lang || ''}" ${o.lang ? `lang="${o.lang}"` : ''}>${o.t}</div>${o.n ? `<div class="o-n warn">${o.n}</div>` : ''}${o.why ? `<div class="why">${o.why}</div>` : ''}</div>`;
}
let lastA = '';
function renderA(animate) {
  const w = WORDS[lab.word], o = w.out(+lab.spk);
  const html = `<div class="say">${w.by ? `<span class="av ${w.by[0]} xs" aria-hidden="true">${w.by[1]}</span>` : ''}<div class="t"><small>${w.sayNote}</small>${w.say}</div></div>${outCard(o, w.reader)}`;
  if (html === lastA) return; lastA = html;
  const host = $('#aOut'); host.innerHTML = html; closeIfDetached();
  if (animate) { const oc = $('.out', host); anim(oc, [{ opacity: .3, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 280 }); ink(host, .1); }
}
syncWord(); renderA(false);
/* -- lab B: receiver profile decides whether to explain -- */
function bData(r) {
  const ok = active('f3');
  if (r === 'lc') return { reader: ['lc', 'L', 'Lucas 读到 · 英语母语，中文入门，做数据可视化'], lang: 'en',
    t: `I’ve put the <button class="mk" data-note="b-sna" aria-expanded="false">SNA</button> results into the dashboard — still three interviews left to ${ok ? '<button class="mk" data-note="b-code" aria-expanded="false">code</button>' : '<button class="mk t-bad" data-note="b-unsure" aria-expanded="false">encode</button>'}.`,
    skip: [['dashboard', 'Lucas 是做数据可视化的，所以 dashboard 没有额外解释。']],
    why: why('Lucas 的档案：做数据可视化 → SNA 用网络图来类比') + (ok ? why('kk 的档案 · 常用术语', 'f3') : why('kk 的档案 · 常用术语：这一条不可用', null, true)) };
  if (r === 'jm') return { reader: ['jm', '지', '지민 读到 · 韩语母语，中文日常，传播学硕士'], lang: 'ko',
    t: `SNA 결과는 대시보드에 넣어 놨어요. 인터뷰 ${ok ? '<button class="mk" data-note="b-code-ko" aria-expanded="false">코딩</button>' : '<button class="mk t-bad" data-note="b-unsure" aria-expanded="false">인코딩</button>'}은 아직 세 개 남았어요.`,
    tag: '敬语 · 已按해요체译出（kk 是她的后辈）',
    skip: [['SNA', '지민 做传播学研究，社会网络分析是这个领域常用的方法，同行不标。'], ['dashboard', '대시보드 在韩语里是常用外来词，不标。']],
    why: ok ? why('kk 的档案 · 常用术语', 'f3') : why('kk 的档案 · 常用术语：这一条不可用', null, true) };
  return { reader: ['yk', 'ゆ', 'Yuki 读到 · 日语母语，英语流利，社会学 · 访谈法'], lang: 'ja',
    t: ok ? 'SNAの結果はダッシュボードに入れました。インタビューのコーディングはあと3件です。' : 'SNAの結果はダッシュボードに入れました。インタビューの<button class="mk t-bad" data-note="b-unsure" aria-expanded="false">エンコード</button>はあと3件です。',
    skip: ok ? [['SNA · 编码', 'Yuki 是社会学、擅长访谈法，这两个词都是她领域里的日常用语，一处都不用标。'], ['dashboard', '她英语流利，日语里也常说ダッシュボード。']] : [['SNA', 'Yuki 是社会学出身，社会网络分析是同行词，不标。']],
    why: ok ? why('Yuki 的档案：社会学 · 访谈法 → 同行不标') : why('kk 的档案 · 常用术语：这一条不可用', null, true) };
}
let lastB = '';
function renderB(animate) {
  const d = bData(lab.rcv);
  const html = `<div class="out"><div class="o-h"><span class="av ${d.reader[0]}" aria-hidden="true">${d.reader[1]}</span><span>${d.reader[2]}</span></div>
    <div class="o-t ${d.lang}" lang="${d.lang}">${d.t}</div>${d.tag ? `<div class="used" style="margin-top:6px"><span class="ktag cul">${d.tag}</span></div>` : ''}
    <ul class="skip">${d.skip.map(([w, r]) => `<li><b>没标 ${esc(w)}</b><span>${r}</span></li>`).join('')}</ul><div class="why">${d.why}</div></div>`;
  if (html === lastB) return; lastB = html;
  const host = $('#bOut'); host.innerHTML = html; closeIfDetached();
  if (animate) { anim($('.out', host), [{ opacity: .3, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 280 }); ink(host, .1); }
}
Seg($('#rcvSeg'), v => { lab.rcv = v; renderB(true); }, 'lc');
renderB(false);
/* -- lab C: hotwords -- */
const UTT = [
  { by: 'kk 对课题组说', toks: [{ w: 'SNA', bad: 'SN 啊', f: 'f3' }, ' 的结果出来了，', { w: '编码', bad: '变码', f: 'f3' }, '还差三份访谈，', { w: '信效度', bad: '新效度', f: 'f3' }, '明天再看。'] },
  { by: 'kk 对 박서연 说', toks: [{ w: 'MOQ', bad: '莫 Q', f: 'f5' }, ' 能降到 400 个，', { w: '打样', bad: '大样', f: 'f5' }, '三天，交期十二月二十日。'] }
];
const HW = { f3: ['SNA', '编码', '信效度', '被试'], f5: ['MOQ', '打样', '交期', '包邮'] };
function renderHotwords() {
  const on = lab.hw === 'on';
  const chips = [];
  Object.entries(HW).forEach(([fid, ws]) => { const f = fact(fid); if (!f || f.st === 'no' || f._new) return; ws.forEach(w => chips.push(`<span class="${!on ? '' : f.st === 'ok' ? 'on' : 'pend'}" title="${f.st === 'ok' ? '来自你的档案' : '这条档案待你确认，暂不使用'}">${w}${f.st === 'wait' && on ? ' · 待确认' : ''}</span>`)); });
  const hwSeen = new Set(Object.values(HW).flat());
  dict.filter(d => !d._new && !hwSeen.has(d.term)).slice(0, 4).forEach(d => chips.push(`<span class="${on ? 'on' : ''}" title="来自群词典">${esc(d.term)}</span>`));
  $('#hwChips').innerHTML = `<span style="border:0;padding-left:0">${on ? '热词' : '未使用热词'}</span>` + chips.join('');
  let hit = 0, miss = 0;
  const lines = UTT.map(u => `<div class="ln"><small>${u.by}${on ? '' : ' · 通用识别'}</small>${u.toks.map(t => {
    if (typeof t === 'string') return esc(t);
    if (on && active(t.f)) { hit++; return `<span class="fix">${t.w}</span>`; }
    if (on) miss++;
    return `<span class="bad" title="原话是“${t.w}”">${t.bad}</span>`;
  }).join('')}</div>`).join('');
  const sum = !on ? '<div class="o-n warn" style="margin:0">没有热词时，SNA、编码、MOQ 这些不常见的词最容易被听成发音相近的别的字。</div>'
    : `<div class="o-n" style="margin:0">命中热词 ${hit} 处${miss ? `，<span style="color:var(--warn)">${miss} 处没纠正：对应的档案条目还没确认或已不可用</span>。试试在左边确认“MOQ、打样、交期…”这一条。` : '，全部听对。'}</div>`;
  const host = $('#cOut'); const prev = host.innerHTML; host.innerHTML = lines + sum;
  if (prev && prev !== host.innerHTML) anim(host, [{ opacity: .4 }, { opacity: 1 }], { duration: 260 });
}
Seg($('#hwSeg'), v => { lab.hw = v; renderHotwords(); }, 'on');
Seg($('#labSeg'), v => { closeNote(); swapStack($('#labStack'), v); }, 'a');
swapStack($('#labStack'), 'a');
function refreshLabs() {
  const pa = lastA, pb = lastB;
  renderA(false); renderB(false);
  if (lastA !== pa) { const o = $('#aOut .out'); o && (o.classList.remove('flash'), void o.offsetWidth, o.classList.add('flash')); ink($('#aOut')); }
  if (lastB !== pb) { const o = $('#bOut .out'); o && (o.classList.remove('flash'), void o.offsetWidth, o.classList.add('flash')); ink($('#bOut')); }
}

/* ================= PRE-SEND CHECK ================= */
const PS = [
  { label: '结构太乱了…', text: '你昨天改的那版结构不太行，太乱了，我按我的思路重新改了。',
    risk: '<b>지민</b> 是你的前辈。在韩国的前后辈关系里，直接说对方的东西“不行”“太乱”，再加上“我已经按我的改了”，很可能被理解成不尊重、替她做了决定。',
    plainKo: '어제 네가 고친 구조 별로야, 너무 엉망이야. 내 방식대로 다시 고쳤어.',
    sugg: '昨天那版的结构我看了一下，有几处我有点担心听众不好跟上。我试着按另一个思路调了一版，学姐要不要看看哪个更合适？',
    suggKo: '어제 수정하신 구조 봤는데요, 청중이 따라오기 조금 어려울 수도 있을 것 같아서 걱정되는 부분이 몇 군데 있었어요. 제가 다른 방향으로 한 번 정리해 봤는데, 선배가 보시기에 어느 쪽이 더 나은지 봐주실 수 있을까요?',
    keep: [['ok', '保留：你重新改了一版'], ['ok', '保留：你认为原来的结构有问题'], ['chg', '变化：从“我已经决定了”变成“请她一起比较”，意图变了一点，请确认这是你想要的']] },
  { label: '把 PPT 发我', text: '明天把最终版 PPT 发我一下。',
    risk: '<b>지민</b> 是你的前辈。这句话直译会是韩语的平语命令句（“보내 줘”），对前辈说会显得没礼貌。',
    plainKo: '내일 최종본 PPT 보내 줘.', sugg: '学姐，明天方便把最终版 PPT 发我吗？', suggKo: '선배, 내일 최종본 PPT 보내 주실 수 있을까요?',
    keep: [['ok', '保留：明天、最终版、PPT、发给你'], ['ok', '保留：这是一个请求'], ['ok', '只改了语气，意思没变']] },
  { label: '辛苦啦', text: '学姐辛苦啦，周末好好休息！', ok: true, plainKo: '선배 수고 많으셨어요, 주말에 푹 쉬세요!' }
];
const psInput = $('#psInput'), psThread = $('#psThread'), ccard = $('#ccard'), psChips = $('#psChips');
let ccOpen = false, ccAnim = null, psCase = null, busy = false, ccTab = 'sugg';
PS.forEach(c => { const b = document.createElement('button'); b.className = 'chip'; b.textContent = c.label; b.onclick = () => setDraft(c.text); psChips.appendChild(b); });
function setDraft(t) { psInput.value = t; closeCC(); syncChips(); psInput.focus({ preventScroll: true }); autoGrow(psInput); }
function syncChips() { $$('.chip', psChips).forEach((b, i) => b.classList.toggle('on', PS[i].text === psInput.value.trim())); }
function autoGrow(t) { t.style.height = 'auto'; t.style.height = Math.min(140, t.scrollHeight + 2) + 'px'; }
psInput.addEventListener('input', () => { syncChips(); autoGrow(psInput); if (ccOpen) closeCC(); });
psInput.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); trySend(); } });
$('#psSend').addEventListener('click', trySend);
psInput.value = PS[0].text; syncChips();
async function trySend() {
  const t = psInput.value.trim(); if (!t || busy) return;
  if (ccOpen) closeCC();
  busy = true; const sb = $('#psSend'); sb.classList.add('busy');
  await sleep(520); sb.classList.remove('busy'); busy = false;
  const c = PS.find(c => c.text === t);
  if (c && c.ok) { flashChecked(); sendMsg(t, c.plainKo, false); return; }
  psCase = c || { unknown: true, text: t };
  openCC();
}
function flashChecked() { const el = $('#psChecked'); el.classList.add('on'); setTimeout(() => el.classList.remove('on'), 2200); }
const unknownCard = who => `<div class="cc-head"><span class="warnico" style="background:var(--bg-2);color:var(--ink-3)">?</span><b>这句不在演示样例里</b><span class="priv">${ICON.lock}只有你看得到</span></div>
    <p class="cc-risk">这个页面不连接模型，只内置了上面的样例草稿。正式版会在这里实时检查任何一句话，并预览${who}会看到的韩语。</p>
    <div class="cc-acts"><button class="btn btn-line" data-cc="edit">我自己改</button><button class="btn btn-ink" data-cc="asis">照原样发</button></div>`;
function ccHtml() {
  const c = psCase;
  if (c.unknown) return unknownCard(' 지민 ');
  return `<div class="cc-head"><span class="warnico">${ICON.warn}</span><b>发送前检查</b><span class="priv">${ICON.lock}只有你看得到</span></div>
    <p class="cc-risk">${c.risk}</p>
    <div class="seg cc-tabs" id="ccSeg" role="group" aria-label="对比"><button data-v="sugg">建议改写</button><button data-v="orig">你的原句</button></div>
    <div class="cc-pane" id="ccPane">${paneHtml()}</div>
    <ul class="keep" id="ccKeep">${ccTab === 'sugg' ? keepHtml() : ''}</ul>
    <div class="cc-acts"><button class="btn btn-line" data-cc="edit">我自己改</button><button class="btn btn-line" data-cc="asis">照原样发</button><button class="btn btn-ink" data-cc="use">用建议</button></div>`;
}
const keepHtml = () => psCase.keep.map(([k, t]) => `<li class="${k}"><i>${k === 'ok' ? '✓' : '!'}</i><span>${t}</span></li>`).join('');
const paneHtml = () => { const s = ccTab === 'sugg'; return `<div class="zh">${esc(s ? psCase.sugg : psCase.text)}</div><div class="see"><em>지민 会看到（${s ? '已按敬语译出，因为她是你的前辈' : '直译'}）</em><span class="ko" lang="ko">${esc(s ? psCase.suggKo : psCase.plainKo)}</span></div>`; };
function openCC() {
  ccTab = 'sugg';
  ccard.innerHTML = ccHtml(); $('#ccFold').classList.add('open'); ccOpen = true;
  const segEl = $('#ccSeg', ccard);
  if (segEl) Seg(segEl, v => {
    ccTab = v; const p = $('#ccPane', ccard);
    p.innerHTML = paneHtml(); $('#ccKeep', ccard).innerHTML = v === 'sugg' ? keepHtml() : '';
    anim(p, [{ opacity: .3, transform: 'translateY(3px)' }, { opacity: 1, transform: 'none' }], { duration: 240 });
  }, 'sugg');
  ccAnim && ccAnim.cancel();
  ccAnim = anim(ccard, [{ opacity: 0, transform: 'translateY(14px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: E.spring });
  setTimeout(() => { const r = $('#psComposer').getBoundingClientRect(); if (r.bottom > innerHeight || r.top < 70) $('#psComposer').scrollIntoView({ block: 'end', behavior: RM.matches ? 'auto' : 'smooth' }); }, 360);
  const first = $('[data-cc="edit"]', ccard); first && first.focus({ preventScroll: true });
}
function closeCC() {
  if (!ccOpen) return; ccOpen = false;
  ccAnim && ccAnim.cancel();
  $('#ccFold').classList.remove('open');
  ccAnim = anim(ccard, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(10px) scale(.98)' }], { duration: 220 });
}
ccard.addEventListener('click', e => {
  const b = e.target.closest('[data-cc]'); if (!b) return;
  const act = b.dataset.cc, c = psCase;
  if (act === 'edit') { closeCC(); psInput.focus(); psInput.select(); }
  if (act === 'asis') { closeCC(); sendMsg(c.text, c.unknown ? null : c.plainKo, false); }
  if (act === 'use') { closeCC(); sendMsg(c.sugg, c.suggKo, true); }
});
ccard.addEventListener('keydown', e => { if (e.key === 'Escape') { closeCC(); psInput.focus(); } });
function sendMsg(zh, ko, ai) {
  const showBadge = $('#aiBadgeSw').getAttribute('aria-checked') === 'true';
  const m = document.createElement('div'); m.className = 'msg mine';
  m.innerHTML = `<div class="body"><div class="bubble">${esc(zh)}</div>
    ${ai ? `<div class="sent-meta"><span class="aibadge ${showBadge ? '' : 'hide'}">经 AI 调整语气</span></div>` : ''}
    <div class="seen">지민 看到：<span class="ko" lang="ko">${ko ? esc(ko) : '（演示页不连模型，正式版这里是她看到的韩语）'}</span></div></div>`;
  psThread.appendChild(m);
  while (psThread.children.length > 4) psThread.children[1].remove();
  anim(m, [{ opacity: 0, transform: 'translateY(22px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: E.spring });
  psInput.value = ''; syncChips(); autoGrow(psInput);
}
$('#aiBadgeSw').addEventListener('click', e => {
  const sw = e.currentTarget; const on = sw.getAttribute('aria-checked') !== 'true';
  sw.setAttribute('aria-checked', String(on));
  $$('.aibadge', psThread).forEach(b => b.classList.toggle('hide', !on));
});

/* ================= PRIVATE ASK ================= */
const QA = [
  { q: '她说改天吃饭，是真的约我吗？', a: '多半是客套，但也带着好感。「언제 밥 한번 먹어요」在韩国常用在夸奖或道别之后，类似中文的“改天请你吃饭”。如果你想真的约，可以给出具体时间，她会知道你是认真的：', tr: '“好呀！这周五晚上怎么样？” → 좋아요! 이번 주 금요일 저녁 어때요?', cite: '依据：这条消息 · 你们是前后辈、认识不久 · 把握：中' },
  { q: '“kk씨”是不是有点生分？', a: '有一点距离感，但很正常。前辈对还不太熟的后辈常用「씨」，礼貌又不越界。她在同一句里夸你讲得好、还说想吃饭，整体是友好的。等熟了，她可能会直接叫你的名字。', cite: '依据：称呼习惯 · 消息整体语气 · 把握：高' },
  { q: '我该怎么回比较好？', a: '先接住夸奖，再看你想不想真约。只是礼貌回应的话：', tr: '“谢谢学姐！一定一起吃！” → 감사해요 선배! 꼭 같이 먹어요!', cite: '对前辈用了해요体；发送前还会再检查一遍' }
];
const qchips = $('#qchips'), qa = $('#qa'); let qaRun = 0;
QA.forEach((x, i) => { const b = document.createElement('button'); b.className = 'qchip'; b.textContent = x.q; b.onclick = () => ask(i, b); qchips.appendChild(b); });
async function ask(i, btn) {
  const run = ++qaRun; $$('.qchip', qchips).forEach(b => b.classList.toggle('on', b === btn));
  const x = QA[i];
  qa.innerHTML = `<div class="qa-q">你问：${esc(x.q)}</div><div class="qa-a"><span class="txt"></span><span class="caret"></span></div>`;
  anim(qa, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 280 });
  const txt = $('.txt', qa); const chars = [...x.a];
  await sleep(380);
  for (let k = 0; k < chars.length; k += 2) { if (run !== qaRun) return; txt.textContent = chars.slice(0, k + 2).join(''); await sleep(16); }
  if (run !== qaRun) return;
  $('.caret', qa).remove();
  const a = $('.qa-a', qa);
  if (x.tr) { const t = document.createElement('span'); t.className = 'tr'; t.innerHTML = esc(x.tr).replace(/→ (.+)$/, '→ <span class="ko" lang="ko">$1</span>'); a.appendChild(t); anim(t, [{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 300 }); }
  const c = document.createElement('div'); c.className = 'qa-cite'; c.textContent = x.cite; qa.appendChild(c);
}

/* ================= MISUNDERSTANDING ================= */
const mis = { view: 'lc', lucasSent: false, yukiSent: false, draft: { lc: '', yk: '' } };
const MIS = {
  yuki: { ja: 'データのページ、とても良いと思います。ただ、グラフの色はちょっと検討させてください。', en: ['I think the data page is really good. That said, ', { k: 'kento', t: 'please let me think over the chart colors a bit' }, '.'] },
  lucas: { en: 'Sure, take your time! No rush 😊', ja: 'うん、ゆっくり考えてね！急がなくて大丈夫 😊' },
  lucasC: { en: 'Oh wait — do you have a color scheme in mind? Happy to change it, just tell me what you\'d prefer!', ja: 'あ、待って。色のイメージがあるの？全然変えていいから、どんなのがいいか教えて！' },
  yukiC: { ja: '実は、色をもう少し落ち着いたトーンに変えたいと思っています。', en: 'Actually, I\'d like to change the colors to a slightly calmer tone.' }
};
NOTES.kento = { kind: 'sub', title: 'ちょっと検討させてください', html: () => `<div class="n-body en" lang="en">In Japanese, this is a soft way of saying “I’d like to change this.” In team settings it often signals a different opinion she’s too polite to state directly.</div><div class="n-gloss">日本式委婉表达。字面是“让我考虑一下”，协作场合里常常意味着“我对颜色有不同意见，想改”。</div><div class="n-foot">${confHtml(3)}<span>也可能是：她只是还没想好</span></div>` };
const misThread = $('#misThread'), misInput = $('#misInput');
function bubbleRow(who, html, opts = {}) {
  const av = { lc: ['lc', 'L', 'Lucas'], yk: ['yk', 'ゆ', 'Yuki'] }[who];
  const mine = who === mis.view;
  return `<div class="msg ${mine ? 'mine' : ''}" data-row="${opts.id || ''}">${mine ? '' : `<span class="av ${av[0]}" aria-hidden="true">${av[1]}</span>`}<div class="body"><div class="who"><b>${mine ? '你' : av[2]}</b></div><div class="bubble ${opts.cls || ''}" ${opts.lang ? `lang="${opts.lang}"` : ''}>${html}</div>${opts.orig ? `<div class="fold" id="${opts.orig.id}"><div><div class="orig ${opts.orig.cls}" lang="${opts.orig.lang}">${esc(opts.orig.text)}</div></div></div><button class="orig-btn" aria-expanded="false" data-fold="${opts.orig.id}">原文 · ${opts.orig.name}${CHEV}</button>` : ''}</div></div>`;
}
const enParts = parts => parts.map(p => typeof p === 'string' ? esc(p) : `<button class="mk t-sub" data-note="${p.k}" aria-expanded="false">${esc(p.t)}<sup>1</sup></button>`).join('');
function hintHtml() {
  const v = mis.view;
  const icon = '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="7" cy="7" r="5.2"/><path d="M7 4.3v3.2M7 9.6v.1"/></svg>';
  const lock = `<span class="priv">${ICON.lock.replace('<svg', '<svg width="11" height="11"')}只有你看得到</span>`;
  if (v === 'lc') {
    if (mis.lucasSent || mis.yukiSent) return `<div class="hintcard done" data-row="hint"><div class="hh">${icon}<span>言外 · 误会已澄清</span>${lock}</div><p class="en">${mis.yukiSent ? 'Yuki told you what she had in mind.' : 'You asked Yuki directly — nice.'}</p><p class="gl">${mis.yukiSent ? 'Yuki 已经说出了她的想法。' : '你已经直接问了 Yuki。'}</p></div>`;
    return `<div class="hintcard" data-row="hint"><div class="hh">${icon}<span>言外 · 可能有误会</span>${lock}</div>
      <p class="en" lang="en">Yuki’s 「ちょっと検討させてください」 often means she’d like to change the colors — not just think about them. Your reply might make her feel her point was set aside.</p>
      <p class="gl">Yuki 的话在日语里常是委婉地表示想改颜色，而不只是“考虑一下”。你的回复可能让她觉得自己的意见被搁置了。</p>
      <div class="sugg en" lang="en">${esc(MIS.lucasC.en)}</div>
      <div class="acts"><button class="btn btn-ink btn-sm" data-fill="lc">填入输入框</button><button class="btn btn-line btn-sm" data-dismiss>忽略</button></div></div>`;
  }
  if (mis.yukiSent) return `<div class="hintcard done" data-row="hint"><div class="hh">${icon}<span>言外 · 误会已澄清</span>${lock}</div><p class="ja" lang="ja">気持ちが伝わりました。</p><p class="gl">你的想法已经传达到了。</p></div>`;
  return `<div class="hintcard" data-row="hint"><div class="hh">${icon}<span>言外 · 可能有误会</span>${lock}</div>
    <p class="ja" lang="ja">${mis.lucasSent ? 'Lucasさんから色について聞かれています。希望を伝えるチャンスです。' : 'Lucasさんは「少し考えたい」という意味に受け取ったかもしれません。思っていることを直接伝えてみては？'}</p>
    <p class="gl">${mis.lucasSent ? 'Lucas 主动问你对颜色的想法了，正好说出你的偏好。' : 'Lucas 可能把你的话理解成“只是考虑一下”。可以试试直接说出你的想法。'}</p>
    <div class="sugg ja" lang="ja">${esc(MIS.yukiC.ja)}</div>
    <div class="acts"><button class="btn btn-ink btn-sm" data-fill="yk">填入输入框</button><button class="btn btn-line btn-sm" data-dismiss>忽略</button></div></div>`;
}
let misDismissed = { lc: false, yk: false };
function renderMis(animateNew) {
  const v = mis.view; let h = '';
  if (v === 'lc') {
    h += bubbleRow('yk', enParts(MIS.yuki.en), { cls: 'en', lang: 'en', orig: { id: 'mo1', text: MIS.yuki.ja, cls: 'ja', lang: 'ja', name: '日本語' } });
    h += bubbleRow('lc', esc(MIS.lucas.en), { lang: 'en' });
    if (mis.lucasSent) h += bubbleRow('lc', esc(MIS.lucasC.en), { id: 'lcC', lang: 'en' });
    if (mis.yukiSent) h += bubbleRow('yk', esc(MIS.yukiC.en), { id: 'ykC', lang: 'en', orig: { id: 'mo2', text: MIS.yukiC.ja, cls: 'ja', lang: 'ja', name: '日本語' } });
    if (!misDismissed.lc) h += hintHtml();
  } else {
    h += bubbleRow('yk', esc(MIS.yuki.ja), { cls: 'ja', lang: 'ja' });
    h += bubbleRow('lc', esc(MIS.lucas.ja), { cls: 'ja', lang: 'ja', orig: { id: 'mo3', text: MIS.lucas.en, cls: 'en', lang: 'en', name: 'English' } });
    if (mis.lucasSent) h += bubbleRow('lc', esc(MIS.lucasC.ja), { id: 'lcC', cls: 'ja', lang: 'ja', orig: { id: 'mo4', text: MIS.lucasC.en, cls: 'en', lang: 'en', name: 'English' } });
    if (mis.yukiSent) h += bubbleRow('yk', esc(MIS.yukiC.ja), { id: 'ykC', cls: 'ja', lang: 'ja' });
    if (!misDismissed.yk) h += hintHtml();
  }
  misThread.innerHTML = h; closeIfDetached();
  $('#misSub').textContent = v === 'lc' ? '以 Lucas 的身份 · 英语母语，日语不会' : '以 Yuki 的身份 · 日语母语，英语流利';
  const d = mis.draft[v]; misInput.textContent = d || '输入消息…'; misInput.classList.toggle('has', !!d);
  if (animateNew) { const el = $(`[data-row="${animateNew}"]`, misThread); el && anim(el, [{ opacity: 0, transform: 'translateY(14px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: E.spring }); }
}
Seg($('#misSeg'), v => {
  mis.view = v; renderMis();
  anim(misThread, [{ opacity: 0, transform: 'translateX(' + (v === 'yk' ? 12 : -12) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 300 });
  ink(misThread, .12);
}, 'lc');
misThread.addEventListener('click', e => {
  const f = e.target.closest('[data-fill]');
  if (f) { mis.draft[mis.view] = mis.view === 'lc' ? MIS.lucasC.en : MIS.yukiC.ja; misInput.textContent = mis.draft[mis.view]; misInput.classList.add('has'); misInput.classList.remove('flash'); void misInput.offsetWidth; misInput.classList.add('flash'); $('#misSend').focus({ preventScroll: true }); return; }
  const d = e.target.closest('[data-dismiss]');
  if (d) { const card = d.closest('.hintcard'); misDismissed[mis.view] = true; anim(card, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.96)' }], { duration: 200 }).finished.then(() => renderMis()); }
});
$('#misSend').addEventListener('click', () => {
  const v = mis.view; if (!mis.draft[v]) { misInput.classList.remove('flash'); void misInput.offsetWidth; misInput.classList.add('flash'); return; }
  mis.draft[v] = '';
  if (v === 'lc') mis.lucasSent = true; else mis.yukiSent = true;
  renderMis(v === 'lc' ? 'lcC' : 'ykC');
  const hc = $('.hintcard', misThread); hc && anim(hc, [{ opacity: .4 }, { opacity: 1 }], { duration: 400 });
});
$('#misReset').addEventListener('click', () => { Object.assign(mis, { lucasSent: false, yukiSent: false, draft: { lc: '', yk: '' } }); misDismissed = { lc: false, yk: false }; renderMis('hint'); ink(misThread, .1); });
renderMis();

/* ================= COMMERCE ================= */
const BIZ = {
  ko: '샘플 잘 받았습니다. 품질은 괜찮은데, MOQ 500개는 저희한테 좀 부담스럽네요. 300개로 가능할까요? 단가도 조금만 조정해 주시면 좋겠습니다.',
  draft: '亲，300 个真不行哈，这已经是最低价了，要不你再加点量？',
  risk: '「亲」「哈」是淘宝式的亲昵口吻，对韩国的正式商业伙伴不够庄重；「真不行」「最低价了」直接回绝，可能让 <b>박서연</b> 觉得没有谈的余地。',
  plainKo: '고객님, 300개는 진짜 안 돼요~ 이게 이미 최저가예요. 수량을 좀 더 늘리시면 어때요?',
  sugg: '300 个的话我们成本压力会比较大。如果能定在 400 个，单价可以从 ¥12.5 降到 ¥12，您看可以吗？',
  suggKo: '300개면 저희 쪽 원가 부담이 꽤 커서요. 400개로 해 주시면 단가를 12.5위안에서 12위안으로 낮춰 드릴 수 있는데, 어떠세요?'
};
Object.assign(NOTES, {
  budam: { kind: 'sub', title: '부담스럽네요 → 有点吃力', html: () => body('韩国商务里委婉的拒绝 / 压价信号，不是单纯“有点难”。她多半是在为“300 个”和“降单价”铺垫，还留着谈的余地。', '', 3, '也可能是：对方确实预算有限，300 个是硬上限。') },
  bizmoq: { kind: 'trade', title: 'MOQ', html: () => active('f4')
    ? body('最小起订量。') + whyHtml('依据你的档案：兼职帮家里做跨境电商 → 同行术语只轻标，不展开')
    : body('MOQ = Minimum Order Quantity，最小起订量：一次下单最少要买的数量。卖家常用它控制打样和生产成本。') + whyHtml('你的档案里没有外贸相关的条目可用，所以给了完整解释', true) },
  'tr-MOQ': { kind: 'trade', title: 'MOQ · 起订量', html: () => body('Minimum Order Quantity，最小起订量：一次下单最少要买的数量。韩语里一般直接说 MOQ 或 최소 주문 수량。') },
  'tr-FOB': { kind: 'trade', title: 'FOB · 船上交货', html: () => body('Free On Board。卖方负责把货装上买方指定的船，装船之后的运费、保险和风险归买方。FOB 报价不含海运费。') },
  'tr-EXW': { kind: 'trade', title: 'EXW · 工厂交货', html: () => body('Ex Works。买方到卖方的工厂或仓库提货，之后的运输、报关和风险都由买方负责。') },
  'tr-打样': { kind: 'trade', title: '打样', html: () => body('正式下单前先做样品给买方确认质量和规格。韩语常说 샘플 제작；打样费是否退还要提前说清。') },
  'tr-现货': { kind: 'trade', title: '现货', html: () => body('仓库里已经有、可以直接发货的货，不需要等生产。和“期货 / 订做”相对。') },
  'tr-交期': { kind: 'trade', title: '交期', html: () => body('从下单到交货（或发货）的时间。跨境时要说清是“出厂日”还是“到对方仓库的日子”。') },
  'tr-包邮': { kind: 'trade', title: '包邮', html: () => body('卖方承担运费。跨境时要说清包到哪一段：只包国内段，还是一直包到对方仓库。') }
});
$('#tradeTerms').innerHTML = ['MOQ', 'FOB', 'EXW', '打样', '现货', '交期', '包邮'].map(t => `<button class="mk ${['MOQ', 'FOB', 'EXW'].includes(t) ? 'en' : ''}" data-note="tr-${t}" aria-expanded="false">${t}</button>`).join('');
const bizThread = $('#bizThread'), bizInput = $('#bizInput'), bzCard = $('#bzCard');
const biz = { wrong: false, sent: [], ccOpen: false, tab: 'sugg', confirmed: false, unknown: false };
const kvRow = (k, a, b, cls = '', la = 'ko', lb = 'zh-CN') => `<div class="kv ${cls}"><em>${k}</em><span lang="${la}" class="${la === 'ko' ? 'ko' : ''}">${a}</span><i aria-hidden="true">⇄</i><span lang="${lb}" class="${lb === 'ko' ? 'ko' : ''}">${b}</span><span class="ck" aria-label="${cls === 'bad' ? '对不上' : '一致'}">${cls === 'bad' ? '!' : ICON.check}</span></div>`;
function firstMsg() {
  const moq = `<button class="mk ${active('f4') ? 'lite' : ''}" data-note="bizmoq" aria-expanded="false">MOQ</button>`;
  const qty = biz.wrong ? '<button class="mk t-bad" data-note="bizwrong" aria-expanded="false">3000</button>' : '300';
  const keys = `<div class="keys" role="group" aria-label="关键信息核对"><div class="keys-h"><b>关键信息核对</b><span>原文 ⇄ 你读到的</span>${biz.wrong ? '<span class="no">1 项对不上</span>' : '<span class="ok">3 项一致</span>'}<button data-bz="wrong">${biz.wrong ? '恢复正常' : '模拟一次翻错'}</button></div>
    ${kvRow('起订量', 'MOQ 500개', 'MOQ 500 个')}${kvRow('期望数量', '300개', biz.wrong ? '3000 个' : '300 个', biz.wrong ? 'bad' : '')}${kvRow('单价', '단가 조정', '希望下调')}
    ${biz.wrong ? '<div class="kv-note">对不上：原文是 300개，译文写成了 3000 个。请以原文为准；言外会同时提示双方，不阻止对话。</div>' : ''}</div>`;
  return `<div class="msg" data-row="m1"><span class="av sy" aria-hidden="true">서</span><div class="body"><div class="who"><b>박서연</b><span>韩语 → 中文</span></div>
    <div class="bubble">样品收到了。质量还不错，不过 ${moq} 500 个对我们来说<button class="mk t-sub" data-note="budam" aria-expanded="false">有点吃力</button>。${qty} 个可以吗？单价也希望能稍微调整一下。</div>
    <div class="fold" id="bzOrig"><div><div class="orig ko" lang="ko">${BIZ.ko}</div></div></div>
    <button class="orig-btn" aria-expanded="${$('#bzOrig') && $('#bzOrig').classList.contains('open')}" data-fold="bzOrig">原文 · 한국어${CHEV}</button>${keys}</div></div>`;
}
NOTES.bizwrong = { kind: 'term', title: '3000 → 对不上', html: () => body('这是演示里故意制造的一次翻错：原文是 300개，译文写成了 3000 个。关键信息核对发现两边对不上，已标红，并提示双方以原文为准。') };
function sentHtml(s) {
  const showBadge = true;
  const keys = s.ai
    ? `<div class="keys"><div class="keys-h"><b>关键信息</b><span>双方可见 · 你写的 ⇄ 박서연 读到的</span><span class="ok">3 项一致</span></div>${kvRow('不接受', '300 个', '300개', '', 'zh-CN', 'ko')}${kvRow('数量', '400 个', '400개', 'nw', 'zh-CN', 'ko')}${kvRow('单价', '¥12.5 → ¥12 /个', '12.5위안 → 12위안', 'nw', 'zh-CN', 'ko')}</div>`
    : s.unknown ? '' : `<div class="keys"><div class="keys-h"><b>关键信息</b><span>双方可见</span><span class="ok">1 项一致</span></div>${kvRow('数量', '300 个', '300개', '', 'zh-CN', 'ko')}</div>`;
  return `<div class="msg mine" data-row="${s.id}"><div class="body"><div class="bubble">${esc(s.zh)}</div>
    ${s.ai && showBadge ? '<div class="sent-meta"><span class="aibadge">经 AI 调整语气</span></div>' : ''}
    <div class="seen">박서연 看到：<span class="ko" lang="ko">${s.ko ? esc(s.ko) : '（演示页不连模型，正式版这里是她看到的韩语）'}</span></div>${keys}</div></div>`;
}
function renderBiz(newRow) {
  const open = $('#bzOrig') && $('#bzOrig').classList.contains('open');
  bizThread.innerHTML = firstMsg() + biz.sent.map(sentHtml).join('');
  if (open) $('#bzOrig').classList.add('open');
  closeIfDetached();
  if (newRow) { const el = $(`[data-row="${newRow}"]`, bizThread); el && anim(el, [{ opacity: 0, transform: 'translateY(22px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: E.spring }); }
}
function refreshBiz() { renderBiz(); ink($('[data-row="m1"] .bubble', bizThread)); }
bizThread.addEventListener('click', e => {
  const b = e.target.closest('[data-bz="wrong"]'); if (!b) return;
  biz.wrong = !biz.wrong; renderBiz(); ink($('[data-row="m1"]', bizThread));
  const k = $('.keys', bizThread); anim(k, [{ opacity: .5 }, { opacity: 1 }], { duration: 260 });
});
const bizChips = $('#bizChips');
bizChips.innerHTML = `<button class="chip" data-bc="draft">亲，300 个真不行哈…</button><button class="chip" data-bc="reset">重置对话</button>`;
bizChips.addEventListener('click', e => {
  const b = e.target.closest('[data-bc]'); if (!b) return;
  if (b.dataset.bc === 'draft') { bizInput.value = BIZ.draft; closeBZ(); syncBizChips(); autoGrow(bizInput); bizInput.focus({ preventScroll: true }); }
  if (b.dataset.bc === 'reset') { biz.sent = []; biz.wrong = false; closeBZ(); bizInput.value = BIZ.draft; syncBizChips(); autoGrow(bizInput); renderBiz(); ink(bizThread, .1); }
});
function syncBizChips() { $('[data-bc="draft"]', bizChips).classList.toggle('on', bizInput.value.trim() === BIZ.draft); }
bizInput.value = BIZ.draft; syncBizChips();
bizInput.addEventListener('input', () => { syncBizChips(); autoGrow(bizInput); if (biz.ccOpen) closeBZ(); });
bizInput.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); bizTry(); } });
$('#bizSend').addEventListener('click', bizTry);
let bzBusy = false, bzAnim = null, sid = 0;
async function bizTry() {
  const t = bizInput.value.trim(); if (!t || bzBusy) return;
  if (biz.ccOpen) closeBZ();
  bzBusy = true; $('#bizSend').classList.add('busy'); await sleep(520); $('#bizSend').classList.remove('busy'); bzBusy = false;
  biz.unknown = t !== BIZ.draft; biz.text = t; biz.tab = 'sugg'; biz.confirmed = false;
  openBZ();
}
const bzPane = () => {
  const s = biz.tab === 'sugg';
  return `<div class="zh">${esc(s ? BIZ.sugg : BIZ.draft)}</div><div class="see"><em>박서연 会看到（${s ? '正式商务敬语，因为她是你的正式商业伙伴' : '直译'}）</em><span class="ko" lang="ko">${esc(s ? BIZ.suggKo : BIZ.plainKo)}</span></div>`;
};
const bzKeys = () => biz.tab === 'sugg'
  ? `<div class="keys"><div class="keys-h"><b>关键信息</b><span>你写的 ⇄ 她会读到的</span></div>${kvRow('不接受', '300 个', '300개', '', 'zh-CN', 'ko')}${kvRow('数量', '400 个', '400개', 'nw', 'zh-CN', 'ko')}${kvRow('单价', '¥12.5 → ¥12', '12.5위안 → 12위안', 'nw', 'zh-CN', 'ko')}</div>`
  : `<div class="keys"><div class="keys-h"><b>关键信息</b><span>你写的 ⇄ 她会读到的</span></div>${kvRow('数量', '300 个', '300개', '', 'zh-CN', 'ko')}</div>`;
const bzKeep = () => biz.tab !== 'sugg' ? '' : `<li class="ok"><i>✓</i><span>保留：不接受 300 个</span></li><li class="ok"><i>✓</i><span>保留：希望对方加量</span></li><li class="chg"><i>!</i><span>语气：从平台口吻换成正式商务敬语</span></li>
  <li class="new"><i>!</i><span><b>新增承诺：400 个可降到 ¥12。</b>这是改写为了让语气更好而引入的新报价条件，你原句里没有。言外不会替你做这个决定。</span>
  <label class="confirm"><input type="checkbox" id="bzConfirm" ${biz.confirmed ? 'checked' : ''}>我确认可以给出这个报价</label></li>`;
function bzHtml() {
  if (biz.unknown) return unknownCard(' 박서연 ').replace('上面的样例草稿', '“亲，300 个真不行哈…”这一句草稿');
  return `<div class="cc-head"><span class="warnico">${ICON.warn}</span><b>发送前检查</b><span class="priv">${ICON.lock}只有你看得到</span></div>
    <p class="cc-risk">${BIZ.risk}</p>
    <div class="seg cc-tabs" id="bzSeg" role="group" aria-label="对比"><button data-v="sugg">建议改写</button><button data-v="orig">你的原句</button></div>
    <div class="cc-pane" id="bzPane">${bzPane()}</div><div id="bzKeys">${bzKeys()}</div>
    <ul class="keep" id="bzKeep">${bzKeep()}</ul>
    <div class="cc-acts"><button class="btn btn-line" data-bz="edit">我自己改</button><button class="btn btn-line" data-bz="asis">照原样发</button><button class="btn btn-ink" data-bz="use" ${biz.confirmed ? '' : 'disabled'} title="先确认新增承诺">用建议</button></div>`;
}
function openBZ() {
  bzCard.innerHTML = bzHtml(); $('#bzFold').classList.add('open'); biz.ccOpen = true;
  const segEl = $('#bzSeg', bzCard);
  if (segEl) Seg(segEl, v => {
    biz.tab = v; $('#bzPane', bzCard).innerHTML = bzPane(); $('#bzKeys', bzCard).innerHTML = bzKeys(); $('#bzKeep', bzCard).innerHTML = bzKeep();
    anim($('#bzPane', bzCard), [{ opacity: .3, transform: 'translateY(3px)' }, { opacity: 1, transform: 'none' }], { duration: 240 });
    const u = $('[data-bz="use"]', bzCard); u.disabled = !biz.confirmed;
  }, 'sugg');
  bzAnim && bzAnim.cancel();
  bzAnim = anim(bzCard, [{ opacity: 0, transform: 'translateY(14px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: E.spring });
  setTimeout(() => { const r = $('#bizComposer').getBoundingClientRect(); if (r.bottom > innerHeight || r.top < 70) $('#bizComposer').scrollIntoView({ block: 'end', behavior: RM.matches ? 'auto' : 'smooth' }); }, 360);
  const first = $('[data-bz="edit"]', bzCard); first && first.focus({ preventScroll: true });
}
function closeBZ() {
  if (!biz.ccOpen) return; biz.ccOpen = false;
  bzAnim && bzAnim.cancel(); $('#bzFold').classList.remove('open');
  bzAnim = anim(bzCard, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(10px) scale(.98)' }], { duration: 220 });
}
bzCard.addEventListener('change', e => {
  if (e.target.id !== 'bzConfirm') return;
  biz.confirmed = e.target.checked; const u = $('[data-bz="use"]', bzCard); u.disabled = !biz.confirmed;
  if (biz.confirmed) anim(u, [{ transform: 'scale(.95)' }, { transform: 'none' }], { duration: 300, easing: E.spring });
});
bzCard.addEventListener('click', e => {
  const b = e.target.closest('[data-bz]'); if (!b || b.disabled) return;
  const act = b.dataset.bz;
  if (act === 'edit') { closeBZ(); bizInput.focus(); bizInput.select(); }
  if (act === 'asis') { closeBZ(); pushBiz({ zh: biz.text, ko: biz.unknown ? null : BIZ.plainKo, ai: false, unknown: biz.unknown }); }
  if (act === 'use') { closeBZ(); pushBiz({ zh: BIZ.sugg, ko: BIZ.suggKo, ai: true }); }
});
bzCard.addEventListener('keydown', e => { if (e.key === 'Escape') { closeBZ(); bizInput.focus(); } });
function pushBiz(s) {
  s.id = 's' + (++sid); biz.sent.push(s); if (biz.sent.length > 2) biz.sent.shift();
  bizInput.value = ''; syncBizChips(); autoGrow(bizInput); renderBiz(s.id);
}
renderBiz();

/* ================= DICTIONARY (compact) ================= */
const TYPES = ['术语', '文化·敬语', '言外之意', '语气', '网络梗'];
let dict = [
  { id: 4, term: '발표', type: '术语', gloss: '课堂汇报 presentation，不是“发表论文”', src: 'kk 手动修改', locked: true },
  { id: 6, term: 'SNA', type: '术语', gloss: '社会网络分析 Social Network Analysis', src: 'Lucas 手动添加', locked: true },
  { id: 7, term: '선배', type: '文化·敬语', gloss: '前辈 / 学长学姐，需用敬语', src: 'AI 自动收录' },
  { id: 3, term: '수고하셨습니다', type: '文化·敬语', gloss: '辛苦了（礼貌认可，不是真的说你累）', src: 'AI 自动收录' },
  { id: 5, term: '検討させてください', type: '言外之意', gloss: '委婉表示想改 / 有异议', src: 'AI 自动收录' },
  { id: 1, term: '绝绝子', type: '网络梗', gloss: '好到极致，强烈夸赞', src: 'AI 自动收录' },
  { id: 2, term: 'yyds', type: '网络梗', gloss: '永远的神，最强', src: 'AI 自动收录' }
];
const QUEUE = [
  { term: 'kk씨', type: '文化·敬语', gloss: '礼貌但带距离的称呼，还不太熟', src: 'AI 自动收录' },
  { term: 'not bad I guess', type: '语气', gloss: '美式自谦的轻描淡写，其实挺满意', src: 'AI 自动收录' },
  { term: 'ㅎㅎ', type: '语气', gloss: '轻轻的笑，友好、轻松（不是“呵呵”）', src: 'AI 自动收录' }
];
let nid = 100, dQ = '', editing = null, dErr = null, freshId = null;
const dlist = $('#dlist');
function rowHtml(d) {
  if (editing === d.id) return `<li class="drow editing" data-id="${d.id}">
    <div><input class="ed" data-f="term" value="${esc(d.term)}" aria-label="词条" placeholder="词条" ${dErr && dErr.f === 'term' ? 'aria-invalid="true"' : ''}><select class="ed" data-f="type" aria-label="类型">${TYPES.map(t => `<option ${t === d.type ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div><input class="ed" data-f="gloss" value="${esc(d.gloss)}" aria-label="解释" placeholder="解释（这个群约定怎么理解）" ${dErr && dErr.f === 'gloss' ? 'aria-invalid="true"' : ''}></div>
    <div class="acts"><button class="ibtn" data-act="save" aria-label="保存">${ICON.ok}</button><button class="ibtn" data-act="cancel" aria-label="取消">${ICON.no}</button></div>
    <div class="derr" aria-live="polite">${dErr ? dErr.msg : ''}</div></li>`;
  return `<li class="drow" data-id="${d.id}">
    <div><div class="dterm">${esc(d.term)}</div><span class="type">${esc(d.type)}</span>${d.id === freshId ? '<span class="newtag">新收录</span>' : ''}</div>
    <div><div class="gloss">${esc(d.gloss)}</div><span class="src ${d.locked ? 'locked' : ''}">${d.locked ? ICON.lk + '人工锁定 · ' : ''}${esc(d.src)}</span></div>
    <div class="acts"><button class="ibtn" data-act="edit" aria-label="编辑 ${esc(d.term)}">${ICON.edit}</button><button class="ibtn" data-act="del" aria-label="删除 ${esc(d.term)}">${ICON.del}</button></div></li>`;
}
const visible = () => { const q = dQ.toLowerCase(); return dict.filter(d => d._new || !q || (d.term + d.gloss + d.src).toLowerCase().includes(q)); };
function flipList(mutate) {
  const before = new Map($$('.drow', dlist).map(el => [el.dataset.id, el.getBoundingClientRect().top]));
  mutate();
  $$('.drow', dlist).forEach(el => { const t0 = before.get(el.dataset.id); if (t0 == null) return; const dy = t0 - el.getBoundingClientRect().top; if (Math.abs(dy) > 1) anim(el, [{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 360, easing: E.spring }); });
}
function renderDict(useFlip, newId) {
  const draw = () => {
    const v = visible();
    dlist.innerHTML = v.length ? v.map(rowHtml).join('') : `<li class="empty">没有找到“${esc(dQ)}”。可以直接新增这个词条。</li>`;
    const real = dict.filter(d => !d._new);
    $('#dictCount').textContent = `${real.length} 条 · ${real.filter(d => d.locked).length} 条人工锁定`;
  };
  useFlip ? flipList(draw) : draw();
  if (newId != null) {
    const el = $(`.drow[data-id="${newId}"]`, dlist);
    if (el) { anim(el, [{ opacity: 0, transform: 'translateY(-10px)', backgroundColor: css('--brand-soft') }, { opacity: 1, transform: 'none', backgroundColor: css('--brand-soft'), offset: .4 }, { backgroundColor: css('--card') }], { duration: 1400 }); dlist.scrollTop = Math.max(0, el.offsetTop - 8); }
  }
  if (editing != null) { const i = $(`.drow.editing input${dErr ? '[aria-invalid="true"]' : ''}`, dlist); i && i.focus({ preventScroll: true }); }
  renderHotwords();
}
$('#dictQ').addEventListener('input', e => { dQ = e.target.value.trim(); renderDict(true); });
dlist.addEventListener('input', e => { if (e.target.matches('.ed') && dErr) { e.target.removeAttribute('aria-invalid'); const er = $('.derr', dlist); if (er) er.textContent = ''; dErr = null; } });
dlist.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const row = b.closest('.drow'), id = +row.dataset.id, d = dict.find(x => x.id === id);
  const act = b.dataset.act;
  if (act === 'edit') { discardDraft(); editing = id; dErr = null; renderDict(false); }
  if (act === 'cancel') { if (d._new) dict = dict.filter(x => x !== d); editing = null; dErr = null; renderDict(true); }
  if (act === 'save') saveRow(row, d);
  if (act === 'del') {
    const i = dict.indexOf(d);
    anim(row, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(24px)' }], { duration: 200 }).finished.then(() => {
      dict = dict.filter(x => x !== d); renderDict(true);
      undoable('dict', d.term, () => { dict.splice(Math.min(i, dict.length), 0, d); renderDict(true, d.id); });
    });
  }
});
dlist.addEventListener('keydown', e => {
  const row = e.target.closest('.drow.editing'); if (!row) return;
  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); saveRow(row, dict.find(x => x.id === +row.dataset.id)); }
  if (e.key === 'Escape') { e.stopPropagation(); $('[data-act="cancel"]', row).click(); }
});
function saveRow(row, d) {
  const term = $('[data-f="term"]', row).value.trim(), gloss = $('[data-f="gloss"]', row).value.trim(), type = $('[data-f="type"]', row).value;
  if (!term || !gloss) {
    d.term = term; d.gloss = gloss; d.type = type;
    dErr = !term ? { f: 'term', msg: '词条不能为空。' } : { f: 'gloss', msg: '写一句解释再保存：没有解释的词条不会被锁定。' };
    renderDict(false);
    const r = $('.drow.editing', dlist); anim(r, [{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], { duration: 300 });
    return;
  }
  const changed = term !== d._orig?.term || gloss !== d._orig?.gloss || type !== d._orig?.type;
  if (d._new) { d.src = 'kk 手动添加'; d.locked = true; }
  else if (changed) { d.src = 'kk 手动修改'; d.locked = true; }
  Object.assign(d, { term, gloss, type }); delete d._new; delete d._orig; editing = null; dErr = null; renderDict(false);
  const el = $(`.drow[data-id="${d.id}"]`, dlist); el && anim(el, [{ backgroundColor: css('--ok-soft') }, { backgroundColor: css('--card') }], { duration: 900 });
}
function discardDraft() { const cur = dict.find(x => x.id === editing); if (cur && cur._new) dict = dict.filter(x => x !== cur); }
dlist.addEventListener('focusin', e => { const row = e.target.closest('.drow.editing'); if (row) { const d = dict.find(x => x.id === +row.dataset.id); if (d && !d._orig && !d._new) d._orig = { term: d.term, gloss: d.gloss, type: d.type }; } });
$('#dictAdd').addEventListener('click', () => {
  const cur = dict.find(x => x.id === editing);
  if (cur && cur._new) {
    const r = $('.drow.editing', dlist); const i = $('input', r); dlist.scrollTop = 0; i.focus();
    anim(r, [{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 260 });
    return;
  }
  if (cur) { Object.assign(cur, cur._orig || {}); delete cur._orig; }
  dQ = ''; $('#dictQ').value = ''; dErr = null;
  const d = { id: ++nid, term: '', type: '术语', gloss: '', src: '', _new: true };
  dict.unshift(d); editing = d.id; renderDict(true, d.id); dlist.scrollTop = 0;
});
$('#dictSim').addEventListener('click', () => {
  const next = QUEUE.shift();
  if (!next) { showToast('样例里的新词都收录完了'); return; }
  dQ = ''; $('#dictQ').value = '';
  const d = Object.assign({ id: ++nid }, next); dict.splice(dict.some(x => x._new) ? 1 : 0, 0, d);
  freshId = d.id; renderDict(true, d.id);
  setTimeout(() => { const t = $(`.drow[data-id="${d.id}"] .newtag`, dlist); t && t.classList.add('fade'); }, 3200);
  batch = { scope: null, items: [] };
  showToast(`新收录 1 条：${d.term}`, () => { dict = dict.filter(x => x !== d); QUEUE.unshift(next); renderDict(true); });
});
renderDict(false);

/* ================= VOICE ================= */
const RAW = [
  { t: '嗯……', k: 'f' }, { t: '那个，', k: 'f' }, { t: '明天的 ', k: 'k' }, { t: 'meeting', k: 'k', en: 1 }, { t: ' 我们，', k: 'r' }, { t: '呃，', k: 'f' },
  { t: '我们改到', k: 'k' }, { t: '三点，不对，', k: 'c' }, { t: '四点吧。', k: 'k' }, { t: '然后 ', k: 'f' }, { t: 'slides', k: 'k', en: 1 }, { t: ' 我今晚、', k: 'r' }, { t: '今晚 ', k: 'k' }, { t: 'send', k: 'k', en: 1 }, { t: ' 给大家。', k: 'k' }
];
const TONE = {
  group: { name: '群聊 · 自然口语', zh: '明天的会议改到四点，slides 我今晚发给大家。',
    jm: '내일 회의는 4시로 바꿀게요. 슬라이드는 오늘 밤에 모두에게 보내드릴게요.', lc: 'Let\'s move tomorrow\'s meeting to 4. I\'ll send everyone the slides tonight.', yk: '明日の会議は4時に変更しましょう。スライドは今夜みんなに送ります。' },
  formal: { name: '正式汇报 · 更郑重', zh: '各位，明天的会议改到下午四点，slides 我会在今晚发给大家。',
    jm: '여러분, 내일 회의는 오후 4시로 변경되었습니다. 슬라이드는 오늘 밤에 모두에게 보내드리겠습니다.', lc: 'Hi all, tomorrow\'s meeting has been moved to 4 p.m. I\'ll send everyone the slides tonight.', yk: '皆さん、明日の会議は午後4時に変更になりました。スライドは今夜皆さんにお送りします。' }
};
const LIS = {
  jm: { lang: 'ko-KR', cls: 'ko', tags: { group: ['韩语朗读', '敬语 · 해요체'], formal: ['韩语朗读', '敬语 · 합쇼체'] } },
  lc: { lang: 'en-US', cls: 'en', tags: { group: ['English voice', '同辈 · 随意'], formal: ['English voice', '正式'] } },
  yk: { lang: 'ja-JP', cls: 'ja', tags: { group: ['日本語の音声', '同辈 · 丁寧語'], formal: ['日本語の音声', '丁寧語 · 改まった'] } }
};
const hold = $('#hold'), wave = $('#wave'), transcript = $('#transcript'), cleaned = $('#cleaned'), clText = $('#clText'), removed = $('#removed');
const recTime = $('#recTime'), recTip = $('#recTip'), langs = $('#langs'), listenCard = $('#listenCard'), pipe = $('#pipe');
for (let i = 0; i < 32; i++) wave.appendChild(document.createElement('i'));
const bars = $$('i', wave);
const vs = { state: 'idle', tone: 'group', listener: 'jm', idx: 0, t0: 0, timer: null, raf: null, restored: new Set() };
let pipeT = null;
function setPipe(n) {
  clearTimeout(pipeT);
  const apply = k => { $$('.stage', pipe).forEach(s => { const i = +s.dataset.s; s.classList.toggle('on', i === k || (n === 4 && k === 4 && i === 3)); s.classList.toggle('done', i < k && !(n === 4 && i === 3)); }); pipe.style.setProperty('--p', k ? (k - 1) / 3 : 0); };
  if (n === 4) { apply(3); pipeT = setTimeout(() => apply(4), RM.matches ? 0 : 420); } else apply(n);
}
function setListenEnabled(on, idle) {
  listenCard.classList.toggle('idle', !!idle);
  $('#vmsg').classList.toggle('dim', !on && !idle);
  [...listenSeg.btns, $('#pbtn'), $('#origSw')].forEach(b => b.disabled = !on);
}
function resetVoice() {
  vs.idx = 0; vs.restored.clear(); transcript.innerHTML = ''; cleaned.classList.remove('on'); removed.innerHTML = '';
  $$('span', langs).forEach(s => s.classList.remove('hit'));
  stopSpeak();
}
function startRec() {
  if (vs.state === 'rec' || vs.state === 'clean') return;
  const first = listenCard.classList.contains('idle');
  resetVoice(); vs.state = 'rec'; vs.t0 = performance.now();
  setListenEnabled(false, first); $('#vfoot').textContent = first ? '' : '正在听新的一句，整理好以后这里会更新。';
  setPipe(1);
  hold.classList.add('rec'); wave.classList.add('live'); recTip.textContent = '正在听… 松手结束';
  hold.setAttribute('aria-pressed', 'true');
  $$('span', langs)[0].classList.add('hit');
  const step = () => {
    if (vs.state !== 'rec') return;
    if (vs.idx < RAW.length) { addTok(RAW[vs.idx++]); vs.timer = setTimeout(step, RAW[vs.idx - 1].k === 'f' ? 360 : 260); }
    else recTip.textContent = '说完了，松手整理';
  };
  vs.timer = setTimeout(step, 320);
  const loop = now => {
    if (vs.state !== 'rec') return;
    const s = Math.floor((now - vs.t0) / 1000); recTime.textContent = `0:${String(s).padStart(2, '0')}`;
    bars.forEach((b, i) => { const amp = .25 + .75 * Math.abs(Math.sin(now / 170 + i * .7) * Math.sin(now / 410 + i * .33)); b.style.transform = `scaleY(${RM.matches ? .5 : Math.max(.08, amp * (vs.idx < RAW.length ? 1 : .35))})`; });
    vs.raf = requestAnimationFrame(loop);
  };
  vs.raf = requestAnimationFrame(loop);
}
function addTok(tk, quick) {
  const s = document.createElement('span'); s.className = `tok ${tk.k}${tk.en ? ' en' : ''}${quick ? '' : ' in'}`; s.textContent = tk.t; s.dataset.k = tk.k;
  transcript.appendChild(s);
  if (tk.en) $$('span', langs)[1].classList.add('hit');
}
const PH = '<span class="ph">按住下面的按钮（或按住空格键），像发语音一样说一句。演示会模拟一段真实的口语：混着英文、带口癖、还说错了一次。</span>';
async function stopRec() {
  if (vs.state !== 'rec') return;
  clearTimeout(vs.timer); cancelAnimationFrame(vs.raf);
  hold.classList.remove('rec'); wave.classList.remove('live'); hold.setAttribute('aria-pressed', 'false');
  bars.forEach(b => b.style.transform = 'scaleY(.08)');
  const held = performance.now() - vs.t0;
  if (vs.idx < 2 && held < 450) {
    vs.state = 'idle'; recTip.textContent = '要按住不放，像发语音那样'; transcript.innerHTML = '<span class="ph">按住按钮（或空格键）说话，松开就会整理。</span>';
    anim(hold, [{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 260 });
    const hadMsg = !!clText.textContent; setPipe(0);
    if (hadMsg && !listenCard.classList.contains('idle')) { vs.state = 'idle'; setListenEnabled(false, true); $('#vfoot').textContent = ''; clText.textContent = ''; }
    return;
  }
  vs.state = 'clean'; recTip.textContent = '正在整理…'; setPipe(2);
  while (vs.idx < RAW.length) { addTok(RAW[vs.idx++], true); await sleep(40); }
  await sleep(380);
  const drops = $$('.tok', transcript).filter(s => s.dataset.k !== 'k');
  for (const s of drops) { s.classList.add('drop'); await sleep(110); }
  await sleep(320);
  drops.forEach((s, i) => {
    if (s.dataset.k === 'f') return;
    const b = document.createElement('button'); b.className = 'restore'; b.textContent = '恢复'; b.dataset.i = i; b.setAttribute('aria-label', '恢复被删掉的“' + s.textContent.trim() + '”');
    s.after(b); b.style.display = 'inline';
  });
  const counts = { f: 0, r: 0, c: 0 }; drops.forEach(s => counts[s.dataset.k]++);
  removed.innerHTML = `<span>去掉口癖 <b>${counts.f}</b></span><span>去掉重复 <b>${counts.r}</b></span><span>说错重来 <b>${counts.c}</b></span><span>混说英文 <b>3</b> 处，保留了 slides</span>`;
  anim(removed, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 320 });
  cleaned.classList.add('on'); renderTone(false);
  anim(cleaned, [{ opacity: 0, transform: 'translateY(10px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: E.spring });
  vs.state = 'done'; recTip.textContent = '再按一次重新说';
  setPipe(4); setListenEnabled(true, false); renderListener(true);
  if (listenCard.getBoundingClientRect().top > innerHeight) $('#vfoot').textContent += ' 往下看看对方听到的。';
}
transcript.addEventListener('click', e => {
  const b = e.target.closest('.restore'); if (!b) return;
  const s = b.previousElementSibling; const on = !s.classList.contains('drop');
  s.classList.toggle('drop', on); b.textContent = on ? '恢复' : '去掉';
  const key = b.dataset.i; on ? vs.restored.delete(key) : vs.restored.add(key);
  renderTone(true); renderListener(true);
});
function cleanedZh() {
  let zh = TONE[vs.tone].zh;
  const drops = $$('.tok', transcript).filter(s => s.dataset.k !== 'k');
  drops.forEach(s => {
    if (s.classList.contains('drop')) return;
    if (s.dataset.k === 'c') zh = zh.replace(/(下午)?四点/, '三点，不对，$&');
    if (s.dataset.k === 'r' && s.textContent.includes('今晚')) zh = zh.replace('今晚', '今晚、今晚');
    if (s.dataset.k === 'r' && s.textContent.includes('我们')) zh = zh.replace('会议', '会议我们，');
  });
  return zh;
}
function renderTone(swap) {
  $('#toneName').textContent = TONE[vs.tone].name;
  const zh = cleanedZh();
  if (swap) anim(clText, [{ opacity: .2, filter: 'blur(2px)' }, { opacity: 1, filter: 'none' }], { duration: 300 });
  clText.textContent = zh;
  if (vs.restored.size) clText.insertAdjacentHTML('beforeend', '<div style="font-size:12px;color:#656E87;margin-top:4px">已按你的选择恢复了部分原话</div>');
}
Seg($('#toneSeg'), v => { vs.tone = v; if (vs.state === 'done') { renderTone(true); renderListener(true); } }, 'group');
const pwave = $('#pwave');
Array.from({ length: 44 }, (_, i) => .25 + .75 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * .37))).forEach(h => { const i = document.createElement('i'); i.style.height = Math.round(h * 100) + '%'; pwave.appendChild(i); });
const listenSeg = Seg($('#listenSeg'), v => { vs.listener = v; stopSpeak(); renderListener(true); }, 'jm');
let origMode = false;
const hasVoice = 'speechSynthesis' in window;
function renderListener(swap) {
  const L = LIS[vs.listener], T = TONE[vs.tone];
  const tags = origMode ? ['原声 · 中文', '未翻译', '包含口癖与说错的部分'] : [...L.tags[vs.tone], '通用合成音色 · 未保留音色'];
  $('#vtags').innerHTML = tags.map((t, i) => `<span class="${i === 2 && !origMode ? 'gen' : ''}">${t}</span>`).join('');
  const main = origMode ? RAW.map(r => r.t).join('') : T[vs.listener];
  $('#vtext').innerHTML = `<span class="${origMode ? '' : L.cls}" lang="${origMode ? 'zh-CN' : L.lang}">${esc(main)}</span><small>${origMode ? '整理后：' : '原文：'}${esc(cleanedZh())}</small>`;
  if (swap) anim($('#vtext'), [{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 300 });
  $('#vfoot').textContent = hasVoice ? '演示用浏览器自带的语音合成朗读。产品里用通用合成音色（Edge TTS）朗读译文，不模仿你的声音。' : '你的浏览器不支持语音合成，换 Chrome 或 Edge 可以听到声音。';
}
$('#origSw').addEventListener('click', e => { origMode = !origMode; e.currentTarget.setAttribute('aria-checked', String(origMode)); stopSpeak(); renderListener(true); });
let speaking = false, pwRaf = null;
function stopSpeak() {
  speaking = false; cancelAnimationFrame(pwRaf);
  if (hasVoice) speechSynthesis.cancel();
  $$('i', pwave).forEach(i => i.classList.remove('p'));
  $('#pbtn').innerHTML = ICON.play; $('#pbtn').setAttribute('aria-label', '播放');
}
$('#pbtn').addEventListener('click', () => {
  if (speaking) { stopSpeak(); return; }
  if (!hasVoice) { $('#vfoot').textContent = '你的浏览器不支持语音合成，换 Chrome 或 Edge 可以听到声音。'; return; }
  const L = LIS[vs.listener];
  const text = origMode ? RAW.map(r => r.t).join('') : TONE[vs.tone][vs.listener];
  const lang = origMode ? 'zh-CN' : L.lang;
  const u = new SpeechSynthesisUtterance(text); u.lang = lang;
  const voice = speechSynthesis.getVoices().find(v => v.lang && v.lang.replace('_', '-').toLowerCase().startsWith(lang.slice(0, 2)));
  if (voice) u.voice = voice; else $('#vfoot').textContent = `没有找到 ${lang} 的系统语音，浏览器会用默认声音朗读。`;
  speaking = true;
  $('#pbtn').innerHTML = ICON.stop; $('#pbtn').setAttribute('aria-label', '停止');
  const est = Math.max(2500, text.length * (lang.startsWith('en') ? 65 : 170)); const t0 = performance.now(); const pis = $$('i', pwave);
  const tick = now => { if (!speaking) return; const p = Math.min(1, (now - t0) / est); pis.forEach((el, i) => el.classList.toggle('p', i / pis.length <= p)); if (p < 1) pwRaf = requestAnimationFrame(tick); };
  pwRaf = requestAnimationFrame(tick);
  u.onend = u.onerror = () => { if (speaking) { pis.forEach(el => el.classList.add('p')); setTimeout(stopSpeak, 300); } };
  speechSynthesis.cancel(); speechSynthesis.speak(u);
});
if (hasVoice) { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices(); }
function nudgeHold() {
  const r = $('#recCard').getBoundingClientRect();
  if (r.top < 70 || r.bottom > innerHeight) $('#recCard').scrollIntoView({ block: 'center', behavior: RM.matches ? 'auto' : 'smooth' });
  hold.classList.remove('nudge'); void hold.offsetWidth; hold.classList.add('nudge');
  recTip.textContent = '按住这里说一句';
  setTimeout(() => hold.classList.remove('nudge'), 1400);
}
$('#vemptyBtn').addEventListener('click', nudgeHold);
hold.addEventListener('pointerdown', e => { if (e.button !== 0) return; e.preventDefault(); hold.setPointerCapture(e.pointerId); startRec(); });
hold.addEventListener('pointerup', stopRec); hold.addEventListener('pointercancel', stopRec); hold.addEventListener('lostpointercapture', stopRec);
hold.addEventListener('contextmenu', e => e.preventDefault());
let voiceInView = false;
new IntersectionObserver(es => es.forEach(e => voiceInView = e.intersectionRatio > .3), { threshold: [0, .3, .6] }).observe($('#recCard'));
const editable = el => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
document.addEventListener('keydown', e => {
  if (e.code !== 'Space' || e.repeat || editable(document.activeElement)) return;
  if (!voiceInView && document.activeElement !== hold) return;
  if (document.activeElement && document.activeElement.tagName === 'BUTTON' && document.activeElement !== hold) return;
  e.preventDefault(); startRec();
});
document.addEventListener('keyup', e => { if (e.code === 'Space' && vs.state === 'rec') { e.preventDefault(); stopRec(); } });
hold.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); vs.state === 'rec' ? stopRec() : startRec(); } });
transcript.innerHTML = PH;
setListenEnabled(false, true); renderListener(false); $('#vfoot').textContent = '';

/* ================= HOW: wires ================= */
function drawWires() {
  [['#wireL', '#fin', -1], ['#wireR', '#fout', 1]].forEach(([sid, col, dir]) => {
    const svg = $(sid); const box = svg.getBoundingClientRect(); if (!box.width) return;
    const core = $('.fcore').getBoundingClientRect();
    const ys = $$('.fbox', $(col)).map(b => { const r = b.getBoundingClientRect(); return r.top + r.height / 2 - box.top; });
    const cy = core.top + core.height / 2 - box.top; const W = box.width;
    svg.setAttribute('viewBox', `0 0 ${W} ${box.height}`);
    svg.innerHTML = ys.map((y, i) => {
      const [x1, y1, x2, y2] = dir < 0 ? [0, y, W, cy + (i - 1.5) * 10] : [0, cy + (i - 1.5) * 10, W, y];
      const d = `M${x1},${y1} C${W * .55},${y1} ${W * .45},${y2} ${x2},${y2}`;
      return `<path d="${d}"/>` + (RM.matches ? '' : `<circle r="3"><animateMotion dur="${2.4 + i * .35}s" repeatCount="indefinite" begin="${i * .5}s" path="${d}"/></circle>`);
    }).join('');
  });
}
new ResizeObserver(drawWires).observe($('.flow'));
if (document.fonts) document.fonts.ready.then(drawWires);

/* ================= copy ================= */
$('#copyBtn').addEventListener('click', async e => {
  const b = e.currentTarget;
  const text = $('#cmds').innerText.split('\n').filter(l => l.startsWith('$ ')).map(l => l.slice(2)).join('\n');
  try { await navigator.clipboard.writeText(text); b.textContent = '已复制'; }
  catch { const r = document.createRange(); r.selectNodeContents($('#cmds')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = '已选中，按 Ctrl+C'; }
  setTimeout(() => b.textContent = '复制', 1800);
});
})();
