// 言外 · 语音实验室
// 按住说话 → 识别（两个引擎）→ 校对 → 整理 → 发送 → 每个人听到自己母语的语音
import { Recorder, ClipPlayer, encodeWav, audioPeaks } from './recorder.js';
import { M, SP, spring, morph, stagger, reduced, wait } from './motion.js';

/* =====================================================================
   0 · helpers
   ===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hhmm = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const fmtDur = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const fmtS = (ms) => (ms == null ? '—' : ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`);
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

const P = {
  mic: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  send: '<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>',
  chev: '<path d="M6 9l6 6 6-6"/>',
  chevU: '<path d="M6 15l6-6 6 6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  alert: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2h.01"/>',
  redo: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a10 10 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  plug: '<path d="M9 7V3M15 7V3M6 7h12v4a6 6 0 0 1-12 0zM12 17v4"/>',
  micOff: '<path d="M3 3l18 18M9 9v2a3 3 0 0 0 5.1 2.1M15 10V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11.2 5.6M19 11a7 7 0 0 1-.6 2.8M12 18v3"/>',
  ear: '<path d="M7 9a5 5 0 0 1 10 0c0 3-3 4-3 7a3 3 0 0 1-5.5 1.6"/><path d="M10 9.5a2 2 0 0 1 4 0"/>',
  restore: '<path d="M12 5v14M5 12h14"/>',
  wave: '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2"/>',
};
const ic = (n, c = '') => `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;
const sealSm = '<span class="seal seal-sm" aria-hidden="true">言</span>';

/* =====================================================================
   1 · 演示数据（与 design/ui-facts.md 一致）
   ===================================================================== */
const PEOPLE = {
  kk: { id: 'kk', name: 'kk', mono: 'k', nativeLang: 'zh', region: '中国·上海',
    skills: [{ lang: 'zh', level: 'native' }, { lang: 'en', level: 'fluent' }, { lang: 'ko', level: 'beginner' }],
    relations: { jimin: 'junior', lucas: 'peer', yuki: 'peer' } },
  jimin: { id: 'jimin', name: '지민', mono: '지', nativeLang: 'ko', region: '韩国·首尔',
    skills: [{ lang: 'ko', level: 'native' }, { lang: 'zh', level: 'daily' }, { lang: 'en', level: 'daily' }],
    relations: { kk: 'senior', lucas: 'senior', yuki: 'peer' } },
  lucas: { id: 'lucas', name: 'Lucas', mono: 'L', nativeLang: 'en', region: '美国·奥斯汀',
    skills: [{ lang: 'en', level: 'native' }, { lang: 'zh', level: 'beginner' }],
    relations: { kk: 'peer', jimin: 'junior', yuki: 'peer' } },
  yuki: { id: 'yuki', name: 'Yuki', mono: 'Y', nativeLang: 'ja', region: '日本·东京',
    skills: [{ lang: 'ja', level: 'native' }, { lang: 'en', level: 'fluent' }, { lang: 'zh', level: 'beginner' }],
    relations: { kk: 'peer', lucas: 'peer', jimin: 'peer' } },
};
const ORDER = ['kk', 'jimin', 'lucas', 'yuki'];
const LANG = {
  zh: { n: '中文', tag: '中', bcp: 'zh-CN', nat: '中文' },
  ko: { n: '韩语', tag: '한', bcp: 'ko-KR', nat: '한국어' },
  en: { n: '英语', tag: 'EN', bcp: 'en-US', nat: 'English' },
  ja: { n: '日语', tag: '日', bcp: 'ja-JP', nat: '日本語' },
  yue: { n: '粤语', tag: '粤', bcp: 'zh-HK', nat: '粵語' },
};
const LEVEL = { native: '母语', fluent: '流利', daily: '日常', beginner: '入门', none: '不会' };
// relations[x] = 说话人对 x 而言是什么；反过来就是 x 对说话人而言是什么
const OTHER_IS = { junior: '前辈', senior: '后辈', peer: '同辈', friend: '朋友' };
const GLOSSARY = ['meeting', 'slides', 'deadline', 'demo', 'yyds', '绝绝子', '발표', 'SNA', '수고하셨습니다', '検討させてください'];
const GROUP_TITLE = '首尔×上海 联合课题组';

const SAMPLES = [
  { id: 'kk', who: 'kk', file: 'samples/kk.mp3', dur: 10, title: '改会议时间', desc: '中英混说 · 口癖 · 说错改口' },
  { id: 'meme', who: 'kk', file: 'samples/meme.mp3', dur: 11, title: '夸 Lucas 的 demo', desc: '网络梗：绝绝子、yyds' },
  { id: 'jimin', who: 'jimin', file: 'samples/jimin.mp3', dur: 11, title: '회의 전에 맞춰보기', desc: '韩语 · 改口「한 번 더, 아니…」' },
  { id: 'lucas', who: 'lucas', file: 'samples/lucas.mp3', dur: 10, title: 'Data part first', desc: '英语 · um / uh · 自谦' },
  { id: 'yuki', who: 'yuki', file: 'samples/yuki.mp3', dur: 10, title: 'グラフの色', desc: '日语 · 委婉的「検討させてください」' },
];

const SEED = {
  group: [
    { id: 's1', from: 'jimin', time: '20:41', lang: 'ko', text: '다들 발표 자료 준비하느라 수고하셨습니다! 내일 회의 전에 한 번 더 맞춰봐요.', gloss: '大家准备发表资料辛苦了！明天开会前我们再对一遍吧。' },
    { id: 's2', from: 'kk', time: '20:43', lang: 'zh', text: '我刚看了 Lucas 做的那版 PPT，绝绝子！数据那页 yyds' },
    { id: 's3', from: 'lucas', time: '20:44', lang: 'en', text: "Haha thanks!! Honestly the data page was kinda rushed, but it's not bad I guess 😅", gloss: '哈哈谢谢！！说实话数据那页做得有点赶，不过应该还行吧 😅' },
    { id: 's4', from: 'yuki', time: '20:46', lang: 'ja', text: 'データのページ、とても良いと思います。ただ、グラフの色はちょっと検討させてください。', gloss: '数据那页我觉得非常好。只是图表的颜色，请让我再斟酌一下。' },
  ],
  'dm:jimin|kk': [
    { id: 's5', from: 'jimin', time: '18:12', lang: 'ko', text: 'kk씨, 오늘 발표 진짜 잘했어요! 언제 밥 한번 먹어요 ㅎㅎ', gloss: 'kk，今天的发表讲得真好！改天一起吃顿饭吧 嘿嘿' },
  ],
};

const KIND = { filler: '口癖', repeat: '重复', 'false-start': '改口', other: '其他' };
const EMO = { happy: ['😄', '开心'], sad: ['😔', '低落'], angry: ['😠', '生气'], neutral: ['🙂', '平静'], fearful: ['😟', '紧张'], disgusted: ['😖', '反感'], surprised: ['😮', '惊讶'] };
const EVT = { laughter: '笑声', applause: '掌声', cough: '咳嗽', cry: '哭声', bgm: '背景音乐', sneeze: '喷嚏', breath: '呼吸声' };
const LEVELS = [['raw', '原话'], ['smooth', '通顺'], ['concise', '精炼']];
const STAGES = [
  { k: 'asr', l: '识别', idle: '两个引擎一起听' },
  { k: 'check', l: '校对', idle: '两份结果对照' },
  { k: 'polish', l: '整理', idle: '去口癖 · 调语气' },
  { k: 'speak', l: '翻译 · 合成', idle: '每人听母语' },
];

/* =====================================================================
   2 · state
   ===================================================================== */
const S = {
  speaker: 'kk',
  conv: 'group',
  level: 'smooth',
  phase: 'idle',
  health: null,
  msgs: JSON.parse(JSON.stringify(SEED)),
  take: null,
  hold: null,
  lastVoice: null,
};
let TAKE_ID = 0, NID = 0;
const rec = new Recorder();
const pp = (id) => PEOPLE[id];
const dmKey = (a, b) => 'dm:' + [a, b].sort().join('|');
const convOf = (key) => {
  if (key === 'group') return { key, type: 'group', title: GROUP_TITLE, members: [...ORDER] };
  const ids = key.slice(3).split('|');
  return { key, type: 'dm', title: ids.map((i) => pp(i).name).join(' ↔ '), members: ids };
};
const convsFor = (s) => ['group', ...ORDER.filter((o) => o !== s).map((o) => dmKey(s, o))];
const listenersOf = (key, s) => convOf(key).members.filter((m) => m !== s);
const relWord = (s, o) => OTHER_IS[pp(s).relations[o]] || '';
const avHTML = (id, cls = '') => `<span class="av ${cls}" style="--c:var(--c-${id})" aria-hidden="true">${esc(pp(id).mono)}</span>`;
const gavHTML = () => `<span class="gav" aria-hidden="true">${ORDER.map((id) => `<i style="--c:var(--c-${id})">${esc(pp(id).mono)}</i>`).join('')}</span>`;

function personObj(id) {
  const p = pp(id);
  return { id: p.id, name: p.name, nativeLang: p.nativeLang, region: p.region, skills: p.skills, relations: p.relations };
}
function buildContext(speaker, convKey) {
  const c = convOf(convKey);
  const recent = (S.msgs[convKey] || []).slice(-5).map((m) => ({ name: pp(m.from).name, text: m.text }));
  return {
    speaker: personObj(speaker),
    listeners: listenersOf(convKey, speaker).map(personObj),
    conversation: { type: c.type, title: c.type === 'group' ? GROUP_TITLE : `${pp(speaker).name} 与 ${pp(listenersOf(convKey, speaker)[0]).name} 的私聊` },
    recent,
    glossary: GLOSSARY.map((term) => ({ term })),
  };
}
function sendHint(speaker, convKey) {
  const ls = listenersOf(convKey, speaker);
  if (convOf(convKey).type !== 'group') {
    const o = pp(ls[0]);
    return o.nativeLang === pp(speaker).nativeLang ? `${o.name} 会直接听到你的原声` : `${o.name} 会听到${LANG[o.nativeLang]?.n || ''}语音，也能看原文`;
  }
  return `发出后 ${ls.length} 个人各自听到母语语音`;
}
function sceneLabel(speaker, convKey) {
  const c = convOf(convKey);
  if (c.type === 'group') return `群聊 · ${c.members.length} 人`;
  const o = listenersOf(convKey, speaker)[0];
  return `与 ${pp(o).name} 私聊`;
}

/* =====================================================================
   3 · API
   ===================================================================== */
class ApiError extends Error {
  constructor(status, detail) { super(detail || `HTTP ${status}`); this.status = status; }
}
async function api(path, opts = {}) {
  let r;
  // 每个请求都有超时：服务那头卡住（例如合成接口等不到网络）时，界面要能给出“重试”，而不是一直转圈
  const { timeout = 90000, signal, ...rest } = opts;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort('timeout'), timeout);
  if (signal) { if (signal.aborted) ac.abort(signal.reason); else signal.addEventListener('abort', () => ac.abort(signal.reason), { once: true }); }
  try { r = await fetch(path, { ...rest, signal: ac.signal }); } catch (e) {
    if (ac.signal.reason === 'timeout') throw new ApiError(408, `等了 ${Math.round(timeout / 1000)} 秒还没有结果，服务可能卡住了`);
    if (e.name === 'AbortError') throw e;
    throw new ApiError(0, '连不上语音服务');
  } finally { clearTimeout(timer); }
  if (!r.ok) {
    let d = '';
    try { const j = await r.json(); d = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail || j); } catch (e) { /* not json */ }
    throw new ApiError(r.status, d && !/^internal server error$/i.test(d) ? d : `语音服务内部出错（HTTP ${r.status}），可以再试一次`);
  }
  return r.json();
}
const postJSON = (path, body, signal, timeout) => api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal, timeout });

/* =====================================================================
   4 · 头部：服务状态
   ===================================================================== */
let healthTimer = 0;
async function checkHealth() {
  clearTimeout(healthTimer);
  const prev = S.health;
  try {
    const h = await api('/health');
    S.health = h;
  } catch (e) {
    S.health = { down: true };
  }
  renderHealth();
  if (S.health.down) healthTimer = setTimeout(checkHealth, 6000);
  else if (!(S.health.loaded || []).includes('sv')) healthTimer = setTimeout(checkHealth, 5000);
  if (!!prev?.down !== !!S.health.down && (S.phase === 'idle' || S.phase === 'down')) showIdle();
}
function renderHealth() {
  const h = S.health, el = $('#health');
  if (!h) return;
  if (h.down) {
    el.innerHTML = `<li class="hs bad" data-k="svc"><i></i><span>语音服务未连接</span></li>`;
    return;
  }
  const warming = !(h.loaded || []).includes('sv');
  el.innerHTML = [
    `<li class="hs ${warming ? 'wait' : 'ok'}" data-k="asr" title="${h.dualAsr ? 'SenseVoice 和 Whisper large-v3 同时听，言外再对照' : '只用 SenseVoice'}"><i></i><span>识别 <em>${h.dualAsr ? '双引擎' : 'SenseVoice'}${warming ? ' · 加载中' : ''}</em></span></li>`,
    `<li class="hs ${h.llm ? 'ok' : 'bad'}" data-k="llm"><i></i><span>整理·翻译 <em>${h.llm ? 'LLM' : '未配置'}</em></span></li>`,
    `<li class="hs ok" data-k="tts"><i></i><span>合成 <em>${esc((h.tts || []).join(' / ') || '—')}</em></span></li>`,
    `<li class="hs off" data-k="clone" title="这个演示不克隆任何人的声音：对方听到的是通用合成音色，只带上你的语速和情绪"><i></i><span>声音克隆 <em>不使用</em></span></li>`,
  ].join('');
}

/* =====================================================================
   5 · 谁在说 / 说给谁
   ===================================================================== */
function renderWho(animate) {
  const sp = $('#speakerPick');
  const ind = sp.querySelector('.lens-ind');
  if (!sp.querySelector('.lens-b')) {
    sp.insertAdjacentHTML('beforeend', ORDER.map((id) => {
      const p = pp(id);
      return `<button class="lens-b" role="radio" data-spk="${id}" aria-checked="false"><span class="av" style="--c:var(--c-${id})" aria-hidden="true">${esc(p.mono)}</span><span class="lens-t"><span>${esc(p.name)}</span><small>${esc(p.region.split('·')[1] || '')} · ${LANG[p.nativeLang].n}</small></span></button>`;
    }).join(''));
  }
  const locked = S.phase === 'rec' || S.phase === 'proc' || S.phase === 'review';
  $$('.lens-b', sp).forEach((b, i) => {
    const on = b.dataset.spk === S.speaker;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
    b.setAttribute('aria-disabled', String(locked && !on));
    if (on) {
      const x = b.offsetLeft - 4;
      ind.style.width = b.offsetWidth + 'px';
      if (animate) M(ind).to({ x }, SP.snap); else M(ind).set({ x });
    }
  });
  document.documentElement.style.setProperty('--own', `var(--c-${S.speaker})`);

  const cv = $('#convPick');
  cv.innerHTML = convsFor(S.speaker).map((k) => {
    const c = convOf(k), on = k === S.conv;
    if (c.type === 'group') return `<button class="cv" role="radio" data-conv="${k}" aria-checked="${on}" tabindex="${on ? 0 : -1}">${gavHTML()}<span>${esc(GROUP_TITLE)}</span><small>4 人</small></button>`;
    const o = listenersOf(k, S.speaker)[0];
    return `<button class="cv" role="radio" data-conv="${k}" aria-checked="${on}" tabindex="${on ? 0 : -1}">${avHTML(o, 'sm')}<span>${esc(pp(o).name)}</span><small>${esc(relWord(S.speaker, o))}</small></button>`;
  }).join('');
  renderCtx();
}
function renderCtx() {
  const s = S.speaker, c = convOf(S.conv), ls = listenersOf(S.conv, s);
  const seniors = ls.filter((o) => relWord(s, o) === '前辈');
  const juniors = ls.filter((o) => relWord(s, o) === '后辈');
  const langs = [...new Set(ls.map((o) => pp(o).nativeLang))].filter((l) => l !== pp(s).nativeLang);
  let rel = '';
  if (c.type === 'dm') {
    const o = ls[0], op = pp(o);
    const sk = op.skills.find((x) => x.lang === pp(s).nativeLang);
    rel = `<b>${esc(op.name)}</b> 是你的${esc(relWord(s, o))}，${LANG[op.nativeLang].n}母语${sk ? `，${LANG[pp(s).nativeLang].n}${LEVEL[sk.level]}` : ''}。`;
  } else {
    rel = seniors.length ? `群里有你的前辈 <b>${seniors.map((o) => esc(pp(o).name)).join('、')}</b>。` : juniors.length ? `群里 <b>${juniors.map((o) => esc(pp(o).name)).join('、')}</b> 是你的后辈。` : '群里都是同辈。';
  }
  $('#ctxLine').innerHTML = `${sealSm}<span>${c.type === 'group' ? '群聊 · 4 人。' : '私聊。'}${rel}言外会按这个场合整理语气，对方会听到${langs.length ? langs.map((l) => LANG[l].n).join('、') : '你的原声'}。</span>`;
}
function setSpeaker(id, { quiet } = {}) {
  if (id === S.speaker) return;
  const before = snapRows();
  S.speaker = id;
  if (S.conv !== 'group' && !convOf(S.conv).members.includes(id)) S.conv = 'group';
  renderWho(true);
  renderChat({ flipFrom: before });
  if (S.phase === 'idle') showIdle(true);
  if (!quiet) announce(`现在由 ${pp(id).name} 说话`);
}
function setConv(k) {
  if (k === S.conv) return;
  S.conv = k;
  renderWho(true);
  renderChat({ swap: true });
  if (S.phase === 'idle') showIdle(true);
  if (S.phase === 'review') { ctxChanged(); const h = $('#sendHint'); if (h && S.take) h.textContent = sendHint(S.take.speaker, S.conv); }
}

/* =====================================================================
   6 · 处理链
   ===================================================================== */
function renderRail() {
  $('#rail').innerHTML = STAGES.map((s, i) => `<li class="st" data-k="${s.k}" data-s="idle"><div class="st-top"><span class="st-n">${i + 1}</span><span class="st-l">${s.l}</span><span class="st-line" aria-hidden="true"></span></div><div class="st-s">${s.idle}</div></li>`).join('');
}
function setStage(k, s, sub, t0) {
  const el = $(`#rail .st[data-k="${k}"]`);
  if (!el) return;
  const was = el.dataset.s;
  el.dataset.s = s;
  const n = el.querySelector('.st-n');
  const idx = STAGES.findIndex((x) => x.k === k) + 1;
  n.innerHTML = s === 'done' ? ic('check') : s === 'err' ? '!' : String(idx);
  const subEl = el.querySelector('.st-s');
  if (s === 'run') subEl.innerHTML = `${esc(sub || '')} <span class="num" data-el="${t0 || performance.now()}">0.0s</span>`;
  else subEl.innerHTML = sub != null ? sub : STAGES[idx - 1].idle;
  if (s === 'done' && was !== 'done') announce(`${STAGES[idx - 1].l}完成`);
}
function resetRail() { STAGES.forEach((s) => setStage(s.k, 'idle')); }

// 所有“正在进行”的计时器都从真实起点读秒
setInterval(() => {
  const now = performance.now();
  $$('[data-el]').forEach((e) => { e.textContent = ((now - +e.dataset.el) / 1000).toFixed(1) + 's'; });
  $$('[data-slow]').forEach((e) => { if (now - +e.dataset.slow > 7000) e.hidden = false; });
}, 100);

/* =====================================================================
   7 · 工作台视图
   ===================================================================== */
const bench = $('#bench');
function setBench(html, { cls = '', after } = {}) {
  $('#app').dataset.phase = S.phase;
  morph(bench, () => {
    bench.className = 'bench ' + cls;
    bench.innerHTML = html;
  });
  after && after();
}

function idleHTML() {
  const s = S.speaker;
  const scene = sceneLabel(s, S.conv);
  const samples = SAMPLES.map((x) => {
    const other = x.who !== s;
    return `<button class="smp ${other ? 'other' : ''}" data-sample="${x.id}" ${other ? `title="这是 ${esc(pp(x.who).name)} 的录音，会切换成 ${esc(pp(x.who).name)} 来说"` : ''}>${avHTML(x.who)}<span class="smp-t"><b>${esc(x.title)}</b><span>${esc(x.desc)}</span></span><span class="num">${fmtDur(x.dur)}</span></button>`;
  }).join(''); // 固定顺序：换说话人时不重排，免得连点时点到别的
  return `<div class="idle">
    <div class="mic-w"><span class="mic-ring" aria-hidden="true"></span><span class="mic-ring" aria-hidden="true"></span>
      <button class="mic" id="mic" aria-label="按住说话（也可以按住空格键）" aria-describedby="idleP">${ic('mic')}</button></div>
    <div>
      <p class="idle-h">按住说话，松手交给言外</p>
      <p class="idle-p" id="idleP">几种语言混着说也行。嗯、啊、说错又改口的地方会被删掉，删了什么都摆给你看；语气按「${esc(scene)}」来调。</p>
      <p class="idle-k"><kbd>空格</kbd> 按住说话<span aria-hidden="true">·</span>上滑或 <kbd>Esc</kbd> 取消</p>
    </div>
    <div class="samples">
      <div class="samples-h"><b>没有麦克风？</b><span>用一段真实录音代替，会照常播放出来，后面走完全一样的流程</span></div>
      <div class="smp-g hscroll">${samples}</div>
    </div>
  </div>`;
}
function downHTML() {
  return `<div class="err" role="alert"><span class="err-i">${ic('plug')}</span><div>
    <h3>语音服务没连上</h3>
    <p>这一页要连本机的语音服务（<code>127.0.0.1:8790</code>）才能识别、整理和合成。请在 <code>voice-service</code> 目录启动它，这里每隔几秒会自动重连。</p>
    <div class="acts"><button class="btn pri" data-a="health">${ic('redo')}现在重试</button></div></div></div>`;
}
function showIdle(soft) {
  S.phase = S.health?.down ? 'down' : 'idle';
  S.take = null;
  renderWho(false);
  const html = S.phase === 'down' ? downHTML() : idleHTML();
  if (soft && bench.querySelector('.idle') && S.phase === 'idle') {
    // 只换文字和示例顺序，不整块重绘
    const tmp = document.createElement('div'); tmp.innerHTML = html;
    $('#idleP').innerHTML = tmp.querySelector('#idleP').innerHTML;
    $('.smp-g', bench).innerHTML = tmp.querySelector('.smp-g').innerHTML;
    return;
  }
  setBench(html);
  stagger($$('.idle > *, .err > *', bench), { y: 6, gap: 50 });
}

/* =====================================================================
   8 · 按住说话（麦克风 / 示例录音）
   ===================================================================== */
function recHTML(src, sample) {
  const isSample = src === 'sample';
  const SRc = window.SpeechRecognition || window.webkitSpeechRecognition;
  const cap = isSample
    ? `<small>示例录音 · ${esc(pp(sample.who).name)}</small><span class="ph">这是一段真实录音，正在播放。播完会和麦克风录音一样，原样交给识别引擎。</span>`
    : SRc ? `<small>实时预览 · 浏览器自带识别，仅供参考</small><span id="capT"></span><span class="caret"></span>`
      : `<span class="ph">说吧，我在听。这个浏览器没有实时预览，松手后才开始真正的识别。</span>`;
  return `<div class="bv">
    <div class="rec-h"><span class="rec-dot" aria-hidden="true"></span><b id="recTitle">${isSample ? '正在播放示例录音' : '正在听…'}</b><span class="rec-time" id="recTime">0:00</span><span class="sp"></span>
      <span class="rec-src">${avHTML(S.speaker, 'xs')}${esc(pp(S.speaker).name)} · ${esc(sceneLabel(S.speaker, S.conv))}</span></div>
    <div class="rec-cap" id="recCap">${cap}</div>
    <canvas class="wave-live" id="waveLive" aria-hidden="true"></canvas>
    <div class="rec-hint" id="recHint">${isSample
      ? `<span>播完自动交给言外</span><button class="btn sm ghost" data-a="cancel-rec">${ic('close')}取消 <kbd>Esc</kbd></button>`
      : `<span>松开 · 交给言外整理</span><span class="up">${ic('chevU')}上滑取消 · <kbd>Esc</kbd></span>`}</div>
  </div>`;
}

async function holdStart(trigger, y0 = 0) {
  if (S.phase !== 'idle' || S.hold) return;
  const H = (S.hold = { src: 'mic', y0, armed: false, released: false, trigger });
  trigger?.classList?.add('holding');
  // 第一次用麦克风时浏览器会弹权限框：说一声，而不是让人对着没反应的按钮按着
  const slow = setTimeout(() => { if (!H.dev) toast(`${ic('mic')}请在浏览器弹窗里允许使用麦克风`); }, 600);
  try {
    await rec.start();
  } catch (e) {
    clearTimeout(slow);
    if (S.hold === H) S.hold = null;
    trigger?.classList?.remove('holding');
    if (S.phase === 'idle') micError(e);
    return;
  }
  clearTimeout(slow);
  if (H.released || S.hold !== H || S.phase !== 'idle') {
    // 权限框弹出期间手已经松开：这次不算
    rec.stop();
    if (S.hold === H) S.hold = null;
    trigger?.classList?.remove('holding');
    if (S.phase === 'idle') toast(`${ic('check')}麦克风可以用了，再按住说一次`);
    return;
  }
  H.dev = rec;
  H.t0 = performance.now();
  enterRec(H);
  H.sr = startPreview();
}
function enterRec(H, sample) {
  S.phase = 'rec';
  // 上一条还在翻译合成：开始说新的一段就把它取消，处理链只属于这一段
  if (S.speakAc) S.speakAc.abort('superseded');
  resetRail();
  renderWho(false);
  setBench(recHTML(H.src, sample), { cls: 'live' });
  if (narrow()) $('#studio').scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
  stagger($$('.bv > *', bench), { y: 5, gap: 30 });
  const cv = $('#waveLive');
  const loop = () => {
    if (S.hold !== H) return;
    $('#recTime').textContent = fmtDur(H.dev.seconds);
    drawLive(cv, H.dev, H.armed);
    H.raf = requestAnimationFrame(loop);
  };
  loop();
}
function startPreview() {
  const C = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!C) return null;
  try {
    const r = new C();
    r.lang = LANG[pp(S.speaker).nativeLang].bcp;
    r.interimResults = true;
    r.continuous = true;
    r.onresult = (e) => {
      let fin = '', int = '';
      for (let i = 0; i < e.results.length; i++) {
        const x = e.results[i];
        if (x.isFinal) fin += x[0].transcript; else int += x[0].transcript;
      }
      const t = $('#capT');
      if (t) t.innerHTML = `${esc(fin)}<span class="fresh">${esc(int)}</span>`;
    };
    r.onerror = () => {};
    r.start();
    return r;
  } catch (e) { return null; }
}
function holdMove(clientY) {
  const H = S.hold;
  if (!H || H.src !== 'mic' || S.phase !== 'rec') return;
  const dy = clientY - H.y0;
  setArmed(dy < -70);
  M(bench).to({ y: Math.max(-22, Math.min(0, dy * 0.2)) }, SP.snap);
}
function setArmed(armed) {
  const H = S.hold;
  if (!H || armed === H.armed) return;
  H.armed = armed;
  bench.classList.toggle('armed', armed);
  bench.classList.toggle('live', !armed);
  const hint = $('#recHint');
  if (hint && H.src === 'mic') hint.innerHTML = armed ? '<span>松开 · 取消这段语音</span>' : `<span>松开 · 交给言外整理</span><span class="up">${ic('chevU')}上滑取消 · <kbd>Esc</kbd></span>`;
  $('#recTitle').textContent = armed ? '松开就取消' : H.src === 'mic' ? '正在听…' : '正在播放示例录音';
}
function stopPreview(H) { try { H.sr && H.sr.abort(); } catch (e) { /* ignore */ } }

function holdEnd(cancel) {
  const H = S.hold;
  if (!H) return;
  H.trigger?.classList?.remove('holding');
  $('#mic')?.classList.remove('holding');
  if (!H.dev) { H.released = true; if (H.src === 'mic') S.hold = null; return; }
  S.hold = null;
  cancelAnimationFrame(H.raf);
  stopPreview(H);
  M(bench).to({ y: 0 }, SP.snap);
  if (H.src === 'sample') {
    H.dev.stop();
    if (cancel || H.armed) { H.dev.close(); cancelled(); return; }
    const peaks = downsample(H.dev.peaks, 44);
    const blob = H.dev.blob;
    const dur = H.dev.duration;
    H.dev.close();
    runTake({ blob, mime: blob.type || 'audio/mpeg', peaks, dur, src: 'sample', sample: H.sample });
    return;
  }
  const secs = rec.seconds;
  const pcm = rec.stop();
  if (cancel || H.armed) { cancelled(); return; }
  if (secs < 0.6) { tooShort(); return; }
  runTake({ blob: encodeWav(pcm), mime: 'audio/wav', peaks: downsample(H.dev.peaks, 44), dur: secs, src: 'mic' });
}
function cancelled() {
  bench.classList.remove('armed');
  toast(`${ic('close')}已取消，这段语音没有发出`);
  showIdle();
}
function tooShort() {
  S.phase = 'short';
  setBench(`<div class="err"><span class="err-i soft">${ic('mic')}</span><div><h3>太短了，没听清</h3><p>按住久一点再说；松开以后言外才开始整理。</p></div></div>`);
  bench.classList.add('nudge');
  setTimeout(() => { bench.classList.remove('nudge'); if (S.phase === 'short') showIdle(); }, 1500);
}
function micError(e) {
  S.phase = 'micerr';
  const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
  const none = e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError');
  const title = denied ? '麦克风被拒绝了' : none ? '没找到麦克风' : '麦克风打不开';
  const body = denied
    ? '浏览器没有给这个页面麦克风权限。点地址栏左边的图标，把「麦克风」改成允许，再回来按住说话。'
    : none ? '这台设备好像没有接麦克风。可以先用下面的示例录音体验完整流程。' : `浏览器报告：${esc(e?.message || e?.name || '未知错误')}`;
  setBench(`<div class="err" role="alert"><span class="err-i">${ic('micOff')}</span><div><h3>${title}</h3><p>${body}</p>
    <div class="acts"><button class="btn pri" data-a="idle">${ic('undo')}回去用示例录音</button></div></div></div>`);
}

async function startSample(id) {
  if (S.phase !== 'idle' || S.hold) return;
  const sm = SAMPLES.find((x) => x.id === id);
  if (sm.who !== S.speaker) { setSpeaker(sm.who, { quiet: true }); toast(`换成 ${esc(pp(sm.who).name)} 来说 · 这是 TA 的录音`); }
  const pl = new ClipPlayer();
  const H = (S.hold = { src: 'sample', sample: sm, dev: null, armed: false });
  try {
    await pl.load(sm.file);
  } catch (e) {
    S.hold = null;
    toast(`${ic('alert')}${esc(e.message)}`);
    return;
  }
  if (S.hold !== H || H.released) { pl.close(); if (S.hold === H) S.hold = null; return; }
  H.dev = pl;
  pl.onended = () => { if (S.hold === H) holdEnd(false); };
  enterRec(H, sm);
  await pl.start();
}

/* live waveform：最新的在右边，旧的往左走并渐淡 */
function drawLive(cv, dev, armed) {
  const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (!w) return;
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const bw = 3, gap = 3, n = Math.floor(w / (bw + gap));
  const data = dev.peaks.slice(-(n - 1)).concat([dev.level]);
  const off = n - data.length;
  const col = armed ? '224,72,77' : '77,107,254'; // --bad / --acc
  for (let i = 0; i < n; i++) {
    const v = i < off ? 0 : data[i - off];
    const bh = Math.max(2.5, v * (h - 4));
    const x = i * (bw + gap);
    const a = 0.25 + 0.75 * Math.min(1, i / (n * 0.35));
    g.fillStyle = `rgba(${col},${i < off ? 0.18 : a})`;
    const y = (h - bh) / 2;
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, bw, bh, 1.5); else g.rect(x, y, bw, bh);
    g.fill();
  }
}
function downsample(peaks, n) {
  if (!peaks || !peaks.length) return Array.from({ length: n }, () => 0.12);
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * peaks.length) / n), b = Math.max(a + 1, Math.floor(((i + 1) * peaks.length) / n));
    out.push(Math.max(...peaks.slice(a, b)));
  }
  const mx = Math.max(...out, 0.01);
  return out.map((p) => Math.max(0.08, Math.pow(p / mx, 0.8)));
}

/* =====================================================================
   9 · 识别 → 校对 → 整理
   ===================================================================== */
async function runTake({ blob, mime, peaks, dur, src, sample }) {
  const t = (S.take = {
    id: ++TAKE_ID, blob, mime, peaks, dur, src, sample,
    speaker: S.speaker, convAt: S.conv, pols: {}, pol: null, polState: 'idle',
    restored: new Set(), dirty: false, ms: {}, ac: null, stash: {}, ins: {},
  });
  S.phase = 'proc';
  renderWho(false);
  const t0 = performance.now();
  setStage('asr', 'run', '两个引擎在听', t0);
  setBench(`<div class="proc">
    <div class="proc-h"><span class="seal seal-sm breathe" aria-hidden="true">言</span><b>两个引擎正在听这段录音</b><span class="sp"></span><span class="rec-time" data-el="${t0}">0.0s</span></div>
    <div class="proc-wave" aria-hidden="true">${peaks.map((h) => `<i style="--h:${h.toFixed(2)}"></i>`).join('')}</div>
    <p class="proc-p">SenseVoice 擅长中英混说，还能听出情绪和笑声；Whisper large-v3 用群词典和成员名字做提示，专抓专有名词。两份结果一起交给言外核对。</p>
    <p class="proc-p" data-slow="${t0}" hidden>${ic('info')} 第一次调用要先把模型载入显存，可能要 20 秒左右，之后每次两三秒。</p>
    <div class="sk" style="width:86%"></div><div class="sk" style="width:62%"></div>
  </div>`);
  await runASR(t);
}

async function runASR(t) {
  const t0 = performance.now();
  setStage('asr', 'run', '两个引擎在听', t0);
  const vocab = [...ORDER.map((id) => pp(id).name), ...GLOSSARY].map(encodeURIComponent).join(',');
  let asr;
  try {
    asr = await api(`/asr?save=1&vocab=${vocab}`, { method: 'POST', headers: { 'Content-Type': t.mime }, body: t.blob });
  } catch (e) {
    if (S.take !== t) return;
    t.ms.asr = null;
    setStage('asr', 'err', '没有完成');
    stageError(t, 'asr', e);
    return;
  }
  if (S.take !== t) return;
  t.ms.asr = performance.now() - t0;
  t.asr = asr;
  t.audioUrl = asr.audioUrl;
  if (!asr.text || !asr.text.trim()) {
    setStage('asr', 'done', '没听到说话');
    S.phase = 'empty';
    setBench(`<div class="err"><span class="err-i soft">${ic('ear')}</span><div><h3>没听到有人说话</h3><p>这段录音里两个引擎都没识别出字（${fmtDur(asr.durationMs / 1000)}，可能太安静或离麦克风太远）。靠近一点再说一次？</p>
      <div class="acts"><button class="btn pri" data-a="idle">${ic('mic')}再说一次</button></div></div></div>`);
    return;
  }
  setStage('asr', 'done', `<span class="num">${fmtS(t.ms.asr)}</span> · ${langTags(asr).map((l) => LANG[l]?.tag || l).join(' ')}`);

  // ② 校对：两份识别结果逐词对照（本地、真实计算）
  const c0 = performance.now();
  setStage('check', 'run', '对照两份结果', c0);
  t.raw = asr.text;
  t.disp = normPunct(asr.text);
  const other = (asr.hypotheses || []).find((h) => h.text && normPunct(h.text) !== t.disp);
  t.other = other || null;
  t.diff = other ? tokenDiff(t.disp, normPunct(other.text)) : { aGaps: [], bGaps: [], count: 0 };
  t.ms.check = performance.now() - c0;
  await wait(260); // 让“对照”这一步在链上被看见，而不是一闪而过
  if (S.take !== t) return;
  const hypN = (asr.hypotheses || []).filter((h) => h.text).length;
  setStage('check', 'done', hypN < 2 ? '只有一个引擎' : t.diff.count ? `${t.diff.count} 处听得不一样` : '两份完全一致');

  S.phase = 'review';
  renderReview(t, true);
  runPolish(t, S.level, true);
}

function langTags(asr) {
  const l = asr.langs && asr.langs.length ? asr.langs : [asr.lang || 'zh'];
  return [...new Set(l)];
}

async function runPolish(t, level, first) {
  if (t.ac) t.ac.abort();
  const ac = (t.ac = new AbortController());
  t.level = level;
  t.polState = 'run';
  t.ctxKey = S.speaker + '|' + S.conv;
  t.convAt = S.conv;
  const p0 = performance.now();
  setStage('polish', 'run', level === 'raw' ? '保留原话' : `按「${sceneLabel(t.speaker, S.conv)}」整理`, p0);
  polishLoading(t, true);
  let pol = t.pols[level + '|' + t.ctxKey];
  if (!pol) {
    try {
      pol = await postJSON('/polish', {
        raw: t.raw, level, context: buildContext(t.speaker, S.conv), emotion: t.asr.emotion,
        prosody: t.asr.prosody, hypotheses: t.asr.hypotheses, events: t.asr.events,
      }, ac.signal);
    } catch (e) {
      if (e.name === 'AbortError' || S.take !== t) return;
      t.polState = 'err';
      setStage('polish', 'err', '没有完成');
      polishLoading(t, false);
      polishError(t, e);
      return;
    }
    pol.ms = performance.now() - p0;
    t.pols[level + '|' + t.ctxKey] = pol;
  }
  if (S.take !== t || t.ac !== ac) return;
  t.ms.polish = pol.ms;
  t.pol = pol;
  t.polState = 'done';
  t.restored.clear();
  t.ins = {};
  t.dirty = false;
  t.guess = false;
  t.rem = locateRemoved(t);
  setStage('polish', 'done', `<span class="num">${fmtS(pol.ms)}</span> · ${level === 'raw' ? '一字不改' : `删\u00a0${pol.removed?.length || 0} · 改\u00a0${pol.fixed?.length || 0}`}`);
  polishLoading(t, false);
  await applyPolish(t, first);
  // 之前在这个级别改过的草稿，切回来时原样找回
  const st = t.stash[level + '|' + t.ctxKey];
  if (st && S.take === t && t.pol === pol) {
    delete t.stash[level + '|' + t.ctxKey];
    t.dirty = st.dirty; t.restored = st.restored; t.ins = st.ins;
    t.restored.forEach((i) => { $(`.chip[data-r="${i}"]`)?.setAttribute('aria-pressed', 'true'); $(`#ms .rm[data-r="${i}"]`)?.classList.add('back'); });
    setDraft(st.value, true);
    toast(`${ic('undo')}找回了你在「${esc(lvName(level))}」里改过的草稿`);
  }
}

/* ---------- 文本工具 ---------- */
// 识别结果里夹在中文中间的半角标点换成全角（逐字一一替换，偏移量不变）
function normPunct(s) {
  const map = { ',': '，', '?': '？', '!': '！', ':': '：', ';': '；', '.': '。' };
  const cjk = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
  return [...String(s)].map((ch, i, a) => {
    if (!map[ch]) return ch;
    if (ch === '.' && /\d/.test(a[i + 1] || '')) return ch;
    if (/[\uac00-\ud7af]/.test(a[i - 1] || '')) return ch; // 韩语用半角标点
    return cjk.test(a[i - 1] || '') ? map[ch] : ch;
  }).join('');
}
const TOK = /[\u3400-\u9fff\u3040-\u30ff]|[A-Za-z0-9'\u00C0-\u024F\uac00-\ud7af]+/g;
function tokens(s) { const out = []; let m; TOK.lastIndex = 0; while ((m = TOK.exec(s))) out.push({ t: m[0].toLowerCase(), s: m.index, e: m.index + m[0].length }); return out; }
/** 逐词（中日文逐字）对照两份识别结果，返回双方各自不一致的区间 */
function tokenDiff(a, b) {
  const A = tokens(a), B = tokens(b), n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i].t === B[j].t ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const pairs = [];
  let i = 0, j = 0;
  while (i < n && j < m) { if (A[i].t === B[j].t) { pairs.push([i, j]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  pairs.push([n, m]);
  const aGaps = [], bGaps = [];
  let pi = -1, pj = -1, count = 0;
  for (const [ci, cj] of pairs) {
    const ai = [pi + 1, ci], bj = [pj + 1, cj];
    const aHas = ai[1] > ai[0], bHas = bj[1] > bj[0];
    if (aHas || bHas) {
      count++;
      const bText = bHas ? b.slice(B[bj[0]].s, B[bj[1] - 1].e) : '';
      const aText = aHas ? a.slice(A[ai[0]].s, A[ai[1] - 1].e) : '';
      if (aHas) aGaps.push({ s: A[ai[0]].s, e: A[ai[1] - 1].e, other: bText });
      if (bHas) bGaps.push({ s: B[bj[0]].s, e: B[bj[1] - 1].e, other: aText });
    }
    pi = ci; pj = cj;
  }
  return { aGaps, bGaps, count };
}
/** 把言外给的删除区间定位到识别原文上（偏移不准时按文字就近查找） */
function locateRemoved(t) {
  const raw = t.disp, used = [];
  const free = (s, e) => !used.some(([a, b]) => s < b && e > a);
  return (t.pol.removed || []).map((r) => {
    const frag = normPunct(r.text || '');
    let loc = null;
    if (r.start != null && r.end != null && raw.slice(r.start, r.end) === frag && free(r.start, r.end)) loc = [r.start, r.end];
    const tryFind = (f) => {
      if (!f) return null;
      let best = null, bd = Infinity, i = raw.indexOf(f);
      while (i >= 0) { if (free(i, i + f.length)) { const d = Math.abs(i - (r.start ?? i)); if (d < bd) { bd = d; best = [i, i + f.length]; } } i = raw.indexOf(f, i + 1); }
      return best;
    };
    if (!loc) loc = tryFind(frag);
    if (!loc) loc = tryFind(frag.replace(/[\s，,。.、；;：:！!？?]+$/u, '').replace(/^[\s，,、]+/u, ''));
    // 删掉的口癖后面紧跟的逗号一起划掉，不然原文里会剩一串孤零零的“，”
    if (loc && !/[，,、。.\s]$/u.test(raw.slice(loc[0], loc[1])) && /[，,、]/u.test(raw[loc[1]] || '') && free(loc[1], loc[1] + 1)) loc = [loc[0], loc[1] + 1];
    if (loc) used.push(loc);
    return { ...r, text: frag, loc };
  });
}
function locateFixes(t) {
  const raw = t.disp;
  return (t.pol.fixed || []).map((f) => {
    const from = normPunct(f.from || ''), to = f.to || '';
    let loc = null, where = '';
    if (f.start != null && f.end != null && raw.slice(f.start, f.end) === from) loc = [f.start, f.end];
    else if (from && raw.indexOf(from) >= 0) loc = [raw.indexOf(from), raw.indexOf(from) + from.length];
    if (loc) where = '识别原文里';
    else {
      const h = (t.asr.hypotheses || []).find((x) => x.text && normPunct(x.text).includes(from));
      where = h ? `${h.engine} 听成这样` : '';
    }
    return { from, to, why: f.why || '', loc, where };
  });
}

/* ---------- 审阅视图 ---------- */
function bars(peaks, flat) {
  const b = peaks.map((h, i) => `<i style="--h:${h.toFixed(2)};--d:${i * 9}ms"></i>`).join('');
  return `<div class="wave ${flat ? 'flat' : ''}" role="presentation"><div class="wb">${b}</div><div class="wb fill" style="clip-path:inset(0 100% 0 0)">${b}</div></div>`;
}
function tagsHTML(asr) {
  const out = langTags(asr).map((l) => `<span class="tg lang" title="识别到${LANG[l]?.n || l}">${esc(LANG[l]?.tag || l)}</span>`);
  if (asr.emotion && EMO[asr.emotion] && asr.emotion !== 'neutral') out.push(`<span class="tg emo" title="SenseVoice 从声音里听出的情绪">${EMO[asr.emotion][0]} ${EMO[asr.emotion][1]}</span>`);
  else if (asr.emotion === 'neutral') out.push(`<span class="tg">${EMO.neutral[0]} 平静</span>`);
  (asr.events || []).forEach((e) => out.push(`<span class="tg emo" title="SenseVoice 听到的声音事件">${e === 'laughter' ? '😆 ' : ''}${esc(EVT[e] || e)}</span>`));
  const pr = asr.prosody;
  if (pr && pr.rateRel) {
    const r = pr.rateRel > 1.15 ? '语速偏快' : pr.rateRel < 0.85 ? '语速偏慢' : '语速正常';
    out.push(`<span class="tg" title="每秒 ${pr.rate} 个音节，相对这门语言的常速 ×${pr.rateRel}">${r}</span>`);
  }
  return out.join('');
}

function renderReview(t, first) {
  const asr = t.asr;
  const hyps = (asr.hypotheses || []).filter((h) => h.text || h.error);
  const html = `
  <div class="take">
    <button class="play" data-play="take" aria-label="播放你的录音">${ic('play')}</button>
    ${bars(t.peaks)}
    <span class="dur">${fmtDur(asr.durationMs / 1000)}</span>
  </div>
  <div class="sec">
    <div class="sec-h"><span class="lbl"><b>你说的</b>· 识别原文</span><span class="tags">${tagsHTML(asr)}</span>
      ${hyps.length > 1 ? `<button class="disc" id="hypBtn" aria-expanded="false" aria-controls="hyps">两个引擎听到的${ic('chev')}</button>` : ''}</div>
    <p class="ms" id="ms" lang="${esc(asr.lang || 'zh')}"></p>
    <div class="ms-legend" id="legend"></div>
    <div class="hyps" id="hyps" hidden>${hyps.map((h, i) => hypHTML(t, h, i)).join('')}
      <p class="hyp-n">${sealSm} 黄色是两个引擎听得不一样的地方，言外整理时会参考两份结果和群词典来定字。</p></div>
    <ul class="fixes" id="fixes"></ul>
    <div class="rmv" id="rmv"></div>
  </div>
  <div class="draft-sec">
    <div class="sec-h"><span class="lbl"><b>将要发送</b></span><span class="sp"></span>
      <div class="seg" id="lvSeg" role="radiogroup" aria-label="整理程度"><span class="seg-ind" aria-hidden="true"></span>${LEVELS.map(([k, n]) => `<button role="radio" data-lv="${k}" aria-checked="${k === S.level}" tabindex="${k === S.level ? 0 : -1}">${n}</button>`).join('')}</div></div>
    <div class="draft-w" id="draftW"><textarea class="draft" id="draft" rows="2" aria-label="整理后的文字，可以直接改" spellcheck="false"></textarea></div>
    <div class="draft-meta" id="draftMeta"></div>
    <div id="noteBox"></div>
    <div class="acts">
      <button class="btn zhu" id="sendBtn" data-a="send" disabled>${ic('send')}发送语音<kbd>Ctrl ↵</kbd></button>
      <button class="btn sec" data-a="redo">${ic('mic')}重说</button>
      <span class="sp"></span><span class="hint" id="sendHint">${esc(sendHint(t.speaker, S.conv))}</span>
      <button class="btn ghost" data-a="discard">不发了</button>
    </div>
  </div>`;
  setBench(html);
  renderMS(t, false);
  syncSeg($('#lvSeg'));
  autosize();
  if (first) stagger($$('#bench > *'), { y: 10, gap: 60 });
  if (first && narrow()) $('#studio').scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
}
function hypHTML(t, h, i) {
  if (!h.text) return `<div class="hyp"><div class="hyp-h"><b>${esc(h.engine)}</b><span>没有结果</span></div><p class="hyp-n">${esc(h.error || '')}</p></div>`;
  const isPrimary = normPunct(h.text) === t.disp;
  const txt = normPunct(h.text);
  const gaps = t.other ? (isPrimary ? t.diff.aGaps : t.diff.bGaps) : [];
  let out = '', p = 0;
  gaps.forEach((g) => { out += esc(txt.slice(p, g.s)) + `<mark title="另一个引擎：${esc(g.other || '（没有）')}">${esc(txt.slice(g.s, g.e))}</mark>`; p = g.e; });
  out += esc(txt.slice(p));
  return `<div class="hyp"><div class="hyp-h"><b>${esc(h.engine)}</b><span class="num">${fmtS(h.ms)}</span>${isPrimary ? '<span class="pick">作为识别原文</span>' : ''}</div><p lang="${esc(t.asr.lang || 'zh')}">${out}</p></div>`;
}

/** 手稿：删除线、改字（ruby 注在上方）、两引擎分歧（点线） */
function renderMS(t, pending) {
  const raw = t.disp;
  const marks = [];
  const rem = t.polState === 'done' ? t.rem : [];
  const fixes = t.polState === 'done' ? locateFixes(t) : [];
  t.fixesLoc = fixes;
  rem.forEach((r, i) => r.loc && marks.push({ s: r.loc[0], e: r.loc[1], k: 'rm', i }));
  fixes.forEach((f, i) => { if (f.loc && !marks.some((m) => f.loc[0] < m.e && f.loc[1] > m.s)) marks.push({ s: f.loc[0], e: f.loc[1], k: 'fx', i }); });
  (t.diff.aGaps || []).forEach((g) => { if (!marks.some((m) => g.s < m.e && g.e > m.s)) marks.push({ s: g.s, e: g.e, k: 'df', other: g.other }); });
  marks.sort((a, b) => a.s - b.s);
  let html = '', p = 0;
  for (const m of marks) {
    html += esc(raw.slice(p, m.s));
    const txt = esc(raw.slice(m.s, m.e));
    if (m.k === 'rm') html += `<span class="rm ${pending ? 'pending' : ''} ${t.restored.has(m.i) ? 'back' : ''}" data-r="${m.i}" title="${esc(KIND[rem[m.i].kind] || '删掉')}">${txt}</span>`;
    else if (m.k === 'fx') html += `<ruby class="fx ${pending ? 'pending' : ''}" title="${esc(fixes[m.i].why)}">${txt}<rt>${esc(fixes[m.i].to)}</rt></ruby>`;
    else html += `<span class="df" title="另一个引擎听成「${esc(m.other || '（没听到）')}」">${txt}</span>`;
    p = m.e;
  }
  html += esc(raw.slice(p));
  $('#ms').innerHTML = html;
  const has = (k) => marks.some((m) => m.k === k);
  $('#legend').innerHTML = [
    has('rm') ? '<span><i class="lg-rm"></i>言外删掉的</span>' : '',
    has('fx') ? '<span><i class="lg-fx">正字</i>听错、已改</span>' : '',
    has('df') ? '<span><i class="lg-df"></i>两个引擎听得不一样</span>' : '',
  ].join('');
}

function polishLoading(t, on) {
  const w = $('#draftW');
  if (!w) return;
  w.classList.toggle('loading', on);
  const d = $('#draft');
  d.readOnly = on;
  d.classList.toggle('redo', on && !!d.value);
  if (on && !d.value) d.placeholder = '言外正在整理…';
  $('#lvSeg')?.classList.toggle('busy', on);
  const sb = $('#sendBtn');
  if (sb) sb.disabled = on;
  if (on) {
    $('#rmv').innerHTML = `<span class="rmv-l">${sealSm} 正在找口癖、重复和说错改口的地方…</span>`;
    $('#noteBox').innerHTML = '';
    $('#draftMeta').innerHTML = t.pol ? `<span>${sealSm} 言外正在按「${esc(lvName(t.level))}」重写，灰色的是上一版</span>` : '';
  }
}
function polishError(t, e) {
  $('#draft').value = t.disp;
  autosize();
  $('#sendBtn').disabled = false;
  $('#rmv').innerHTML = '';
  $('#noteBox').innerHTML = `<div class="note ctxchg" role="alert">${ic('alert')}<div class="note-b"><span>整理没有完成（${esc(e.message)}）。草稿先放了识别原文，你可以自己改，也可以再试一次。</span>
    <div class="note-f"><button class="btn sm sec" data-a="repolish">${ic('redo')}再整理一次</button></div></div></div>`;
}

async function applyPolish(t, animate) {
  const pol = t.pol;
  renderMS(t, animate);
  // 改字说明
  const fx = t.fixesLoc;
  $('#fixes').innerHTML = fx.map((f) => `<li class="fix"><span class="fix-w"><s>${esc(f.from)}</s>${ic('arrow')}<em>${esc(f.to)}</em></span><span class="fix-why">${f.where ? esc(f.where) + ' · ' : ''}${esc(f.why)}</span></li>`).join('');
  // 被删片段
  const rem = t.rem;
  $('#rmv').innerHTML = rem.length
    ? `<span class="rmv-l">去掉了 <b>${rem.length}</b> 处</span>${rem.map((r, i) => `<button class="chip" data-r="${i}" aria-pressed="false" title="${r.loc ? '点一下放回草稿' : '点一下放回草稿（原文里没定位到这段）'}"><i>${esc(KIND[r.kind] || '删掉')}</i><s>${esc(r.text.replace(/[，,。、\s]+$/u, ''))}</s></button>`).join('')}<span class="rmv-h">点一下放回草稿</span>`
    : t.level === 'raw' ? '<span class="rmv-l">原话模式：一个字都不删</span>' : '<span class="rmv-l">没有需要删的口癖或改口</span>';
  renderNote(t);
  if (animate && !reduced()) {
    const els = $$('#ms .rm.pending, #ms .fx.pending');
    els.forEach((el, i) => setTimeout(() => el.classList.remove('pending'), 80 + i * 110));
    await wait(els.length * 110 + 320);
    if (S.take !== t) return;
  } else $$('#ms .pending').forEach((el) => el.classList.remove('pending'));
  setDraft(pol.text, true);
  stagger($$('#rmv > *, #fixes > *'), { y: 6, gap: 35, s: 0.96 });
  $('#sendBtn').disabled = false;
}
function renderNote(t) {
  const pol = t.pol;
  const scene = sceneLabel(t.speaker, t.convAt);
  const text = t.level === 'raw' ? '原话模式：识别出来什么就发什么，口癖和改口都会保留。' : pol.notes || '整理好了。';
  $('#noteBox').innerHTML = `<div class="note">${sealSm}<div class="note-b"><span class="serif">${esc(text)}</span>
    <div class="note-f">${pol.style ? `<span>语气：<em>${esc(pol.style)}</em></span><span aria-hidden="true">·</span>` : ''}<span>按「${esc(scene)}」整理</span><span class="sp"></span><span class="priv">${ic('eyeOff')}只有你看得到</span></div></div></div>`;
}
function ctxChanged() {
  const t = S.take;
  if (!t || t.polState !== 'done' || t.level === 'raw') return;
  const nowKey = S.speaker + '|' + S.conv;
  if (nowKey === t.ctxKey) { renderNote(t); return; }
  $('#noteBox').innerHTML = `<div class="note ctxchg">${sealSm}<div class="note-b"><span>场合换成了「${esc(sceneLabel(t.speaker, S.conv))}」，这段是按「${esc(sceneLabel(t.speaker, t.convAt))}」整理的。语气要跟着换吗？</span>
    <div class="note-f"><button class="btn sm pri" data-a="repolish">${ic('redo')}按新场合重新整理</button><span>不换也可以直接发</span></div></div></div>`;
  stagger($$('#noteBox > *'), { y: 6 });
}

/* ---------- 草稿 ---------- */
function setDraft(text, ink) {
  const d = $('#draft');
  if (!d) return;
  d.value = text;
  d.classList.remove('redo');
  d.placeholder = '';
  autosize();
  if (ink) { d.classList.remove('reink'); void d.offsetWidth; d.classList.add('reink'); }
  renderDraftMeta();
}
function autosize() {
  const d = $('#draft');
  if (!d) return;
  d.style.height = 'auto';
  d.style.height = d.scrollHeight + 2 + 'px';
}
function renderDraftMeta() {
  const t = S.take, d = $('#draft');
  if (!t || !d || !t.pol) return;
  const lang = t.asr?.lang || pp(t.speaker).nativeLang;
  const n = lang === 'en' ? (d.value.trim().match(/\S+/g) || []).length : [...d.value.trim()].length;
  const unit = lang === 'en' ? '词' : '字';
  let st;
  if (t.dirty) st = `<span>你改过文字</span><button class="btn sm ghost" data-a="revert">${ic('undo')}恢复言外的版本</button>`;
  else if (t.restored.size && t.guess) st = `<span>放回了 ${t.restored.size} 处 · 最后这段的位置是猜的，选中了，看看对不对</span><button class="btn sm ghost" data-a="revert">${ic('undo')}全部撤回</button>`;
  else if (t.restored.size) st = `<span>放回了 ${t.restored.size} 处，其余仍是言外的措辞</span><button class="btn sm ghost" data-a="revert">${ic('undo')}全部撤回</button>`;
  else st = `<span>${t.level === 'raw' ? '原话' : '言外整理的版本'} · 可以直接改</span>`;
  if (!n) st = '<span>草稿是空的，写点什么再发</span>';
  $('#draftMeta').innerHTML = `${st}<span class="sp"></span><span class="num">${n} ${unit}</span>`;
  const sb = $('#sendBtn');
  if (sb && t.polState !== 'run') sb.disabled = !n;
}
/* ---------- 把删掉的片段放回草稿 ----------
   草稿是言外重写过的句子（会加空格、换词），所以不能从原文重新拼——那样会把言外的其他修改也丢掉。
   做法：在草稿里找这段原本“后面紧跟的话”（忽略空格和标点），把片段插在它前面；
   如果片段开头和插入点前面的字重叠（言外的删除区间有时偏大），只插不重叠的部分。 */
function rebuildFromRaw(t) {
  const raw = t.disp;
  const cuts = t.rem.map((r, i) => (r.loc && !t.restored.has(i) ? r.loc : null)).filter(Boolean).sort((a, b) => a[0] - b[0]);
  let out = '', p = 0;
  cuts.forEach(([s, e]) => { if (s >= p) out += raw.slice(p, s); p = Math.max(p, e); });
  out += raw.slice(p);
  (t.fixesLoc || []).forEach((f) => { if (f.from && f.from !== f.to && out.includes(f.from)) out = out.replace(f.from, f.to); });
  return out.replace(/^[，,。、\s]+/u, '').replace(/([，,、])\s*(?=[，,。！？!?、])/gu, '').replace(/([。！？])[，,、]/gu, '$1').trim();
}
const SKIP = /[\s，,。.、；;：:！!？?"“”'‘’]/u;
function squash(s) {
  const n = [], map = [];
  [...s].forEach((ch, i) => { if (!SKIP.test(ch)) { n.push(ch.toLowerCase()); map.push(i); } });
  return { n: n.join(''), map };
}
function visibleAfter(t, i, dir) {
  // 原文里这段之后（或之前）的文字，去掉其他仍然删掉的片段
  const raw = t.disp, r = t.rem[i];
  const cut = t.rem.map((x, j) => (j !== i && x.loc && !t.restored.has(j) ? x.loc : null)).filter(Boolean);
  let s = '';
  const [a, b] = dir > 0 ? [r.loc[1], raw.length] : [0, r.loc[0]];
  for (let k = a; k < b; k++) if (!cut.some(([x, y]) => k >= x && k < y)) s += raw[k];
  return s;
}
/**
 * 把第 i 个被删片段映射回“言外整理后的句子”里：
 * 用它在原文里前后紧挨着、且仍然保留的文字做锚点，在整理稿里找到这两个锚点。
 * 两个锚点在整理稿里相邻（中间只有标点空格）= 有把握（conf），直接插回，言外的其他措辞一个字不动；
 * 两个锚点中间已经是这段话 = 言外其实没删（already）；
 * 其余情况没把握，由调用方让言外带着“保留这段”的要求重新整理。
 */
const CJK = /[\u3040-\u30ff\u3400-\u9fff]/;
const SPACED = (lang) => lang === 'en' || lang === 'ko';
function insertFrag(t, i, text) {
  const r = t.rem[i];
  let frag = r.loc ? t.disp.slice(r.loc[0], r.loc[1]) : r.text;
  const core = squash(frag).n;
  const D = squash(text);
  let bPos = -1, bL = 0, aPos = -1, aL = 0, before = '', after = '';
  if (r.loc) {
    const target = (r.loc[0] / Math.max(1, t.disp.length)) * D.n.length;
    const near = (needle) => {
      let best = -1, bd = Infinity, k = D.n.indexOf(needle);
      while (k >= 0) { const dd = Math.abs(k - target); if (dd < bd) { bd = dd; best = k; } k = D.n.indexOf(needle, k + 1); }
      return best;
    };
    before = squash(visibleAfter(t, i, -1)).n;
    for (let L = Math.min(8, before.length); L >= 2 && bPos < 0; L--) {
      const k = near(before.slice(-L));
      if (k >= 0) { bL = L; bPos = D.map[k + L - 1] + 1; }
    }
    after = squash(visibleAfter(t, i, 1)).n;
    for (let L = Math.min(8, after.length); L >= 1 && aPos < 0; L--) {
      const k = near(after.slice(0, L));
      if (k >= 0 && (bPos < 0 || D.map[k] >= bPos)) { aL = L; aPos = D.map[k]; }
    }
  }
  const mid = bPos >= 0 && aPos >= 0 ? squash(text.slice(bPos, aPos)).n : null;
  if (core && mid && mid.includes(core)) return { text, ins: '', already: true, conf: true };
  // 整理稿在两个锚点之间保留了这段的开头（例如改口「改到3点，不对，」后言外留下了「改到」）：只补没出现的部分，插在保留的字后面
  if (mid) {
    // 片段开头若和锚点前面的字重叠（如重复的「我们」），先去掉重叠部分再比
    let f2 = frag;
    const preS = squash(text.slice(0, bPos)).n;
    for (let k = frag.length - 1; k >= 1; k--) { const p = squash(frag.slice(0, k)).n; if (p.length >= 2 && preS.endsWith(p)) { f2 = frag.slice(k); break; } }
    if (squash(f2).n.startsWith(mid)) {
      let k = 0; while (k < f2.length && squash(f2.slice(0, k)).n.length < mid.length) k++;
      const j = joinFrag(t, text.slice(0, aPos), f2.slice(k), text.slice(aPos));
      if (!squash(j).n) return { text, ins: '', already: true, conf: true };
      return { text: text.slice(0, aPos) + j + text.slice(aPos), ins: j, at: aPos, conf: true };
    }
  }
  const conf = !!r.loc && (
    (mid === '' && bL >= 2) ||
    (!before && aPos >= 0 && aL >= 3 && !squash(text.slice(0, aPos)).n) ||
    (!after && bPos >= 0 && bL >= 3 && !squash(text.slice(bPos)).n));
  let pos;
  if (aPos >= 0 && (conf || bPos < 0 || aL > bL)) pos = aPos; // 插在后锚点前面：前一句末尾的标点留在原处
  else if (bPos >= 0) {
    pos = bPos;
    // 原文里这段前面是句号/问号 = 它是下一句的开头：插到整理稿这句话的句末标点后面
    const sentStart = r.loc && /[。！？.!?]\s*$/u.test(t.disp.slice(0, r.loc[0]));
    const skip = sentStart ? /[，,、\s。！？.!?]/u : /[，,、\s]/u;
    while (pos < text.length && skip.test(text[pos])) pos++;
  }
  else pos = /^[\s，,]*$/u.test(text) ? text.length : 0;
  // 和插入点两边重叠的部分不重复（至少两个字才算重叠）
  const post = squash(text.slice(pos)).n, pre = squash(text.slice(0, pos)).n;
  for (let k = 1; k < frag.length; k++) { const s = squash(frag.slice(k)).n; if (s.length >= 2 && post.startsWith(s)) { frag = frag.slice(0, k); break; } }
  for (let k = frag.length - 1; k >= 1; k--) { const p = squash(frag.slice(0, k)).n; if (p.length >= 2 && pre.endsWith(p)) { frag = frag.slice(k); break; } }
  frag = joinFrag(t, text.slice(0, pos), frag, text.slice(pos));
  if (!squash(frag).n) return { text, ins: '', already: true, conf: true };
  return { text: text.slice(0, pos) + frag + text.slice(pos), ins: frag, at: pos, conf };
}
/** 片段两端的标点和空格按插入处的上下文修干净 */
function joinFrag(t, L, frag, R) {
  const lang = t.asr.lang || pp(t.speaker).nativeLang;
  frag = frag.trim();
  if (/[，,、\s]$/u.test(L) || !L) frag = frag.replace(/^[，,、]+/u, '');
  if (!R.trim() || /^[\s]*[。！？.!?，,、]/u.test(R)) frag = frag.replace(/[，,、\s]+$/u, '');
  else if (!/[，,、。！？.!?]$/u.test(frag)) frag += CJK.test(frag.slice(-1)) ? '，' : ',';
  if (!L && /^[a-z]/.test(frag) && SPACED(lang)) frag = frag[0].toUpperCase() + frag.slice(1);
  const spacedZh = /[A-Za-z0-9] [\u3400-\u9fff]|[\u3400-\u9fff] [A-Za-z0-9]/.test(t.pol?.text || '');
  const needL = L && !/\s$/.test(L) && (SPACED(lang) ? !/^[，,。.!?！？]/u.test(frag) : spacedZh && /[A-Za-z0-9]$/.test(L) && CJK.test(frag[0]));
  const needR = R && !/^\s/.test(R) && (SPACED(lang) ? /^[\p{L}\p{N}]/u.test(R) : spacedZh && /^[A-Za-z0-9]/.test(R) && CJK.test(frag.slice(-1)));
  return (needL ? ' ' : '') + frag + (needR ? ' ' : '');
}
function tidyPunct(s) {
  return s.replace(/[ \t]{2,}/g, ' ').replace(/^[\s，,、]+/u, '').replace(/[，,、]\s*(?=[，,。！？.!?、])/gu, '').replace(/\s+([，。！？、])/gu, '$1');
}
function toggleChip(i) {
  const t = S.take;
  if (!t || t.polState !== 'done') return;
  const r = t.rem[i];
  const back = !t.restored.has(i);
  const d = $('#draft');
  t.ins ||= {};
  let guess = false;
  // 始终在言外整理后的句子上原位插回 / 拿掉，言外的其他措辞不动
  if (back) {
    const res = insertFrag(t, i, d.value);
    t.ins[i] = res.ins;
    d.value = tidyPunct(res.text);
    t.restored.add(i);
    guess = !res.conf;
    if (res.ins) {
      const at = d.value.indexOf(res.ins.trim());
      if (at >= 0 && !reduced()) { try { d.setSelectionRange(at, at + res.ins.trim().length); } catch (e) { /* ignore */ } }
    }
  } else {
    const ins = t.ins[i];
    if (ins) {
      const k = d.value.indexOf(ins) >= 0 ? d.value.indexOf(ins) : d.value.indexOf(ins.trim());
      const len = d.value.indexOf(ins) >= 0 ? ins.length : ins.trim().length;
      if (k >= 0) d.value = tidyPunct(d.value.slice(0, k) + d.value.slice(k + len));
    }
    t.restored.delete(i);
    delete t.ins[i];
  }
  t.guess = guess;
  const chip = $(`.chip[data-r="${i}"]`);
  chip.setAttribute('aria-pressed', String(back));
  chip.title = back ? '已放回草稿，再点一下重新删掉' : '点一下放回草稿';
  $(`#ms .rm[data-r="${i}"]`)?.classList.toggle('back', back);
  if (!t.restored.size && !t.dirty) d.value = t.pol.text;
  autosize();
  renderDraftMeta();
  const w = $('#draftW');
  w.classList.remove('flash'); void w.offsetWidth; w.classList.add('flash');
  // 改动发生在草稿里：让草稿进入视野，结果就在眼前
  const wr = w.getBoundingClientRect();
  if (wr.top < 60 || wr.bottom > innerHeight - 70) w.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
  if (back && !t.ins[i]) toast(`${sealSm}「${esc(r.text.replace(/[，,。、\s]+$/u, ''))}」其实还在言外的草稿里，没有再加一遍`);
  announce(back ? `放回了「${r.text}」` : `重新删掉「${r.text}」`);
}
function revertDraft() {
  const t = S.take;
  if (!t || !t.pol) return;
  t.restored.clear();
  t.ins = {};
  t.dirty = false;
  $$('.chip[data-r]').forEach((c) => c.setAttribute('aria-pressed', 'false'));
  $$('#ms .rm.back').forEach((s) => s.classList.remove('back'));
  setDraft(t.pol.text, true);
}

function syncSeg(seg, animate) {
  if (!seg) return;
  const ind = seg.querySelector('.seg-ind'), b = seg.querySelector('button[aria-checked=true]');
  if (!ind || !b) return;
  ind.style.width = b.offsetWidth + 'px';
  if (animate) M(ind).to({ x: b.offsetLeft }, SP.snap); else M(ind).set({ x: b.offsetLeft });
}
const lvName = (lv) => LEVELS.find((x) => x[0] === lv)[1];
function markLevel(lv, animate = true) {
  $$('#lvSeg button').forEach((b) => { const on = b.dataset.lv === lv; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
  syncSeg($('#lvSeg'), animate);
}
/** 切换整理程度。改过草稿时先在原地问一句，确认后才换；改过的文字按级别存着，切回来还在。 */
function setLevel(lv, confirmed) {
  const t = S.take;
  if (!t) return;
  if (lv === S.level && t.polState !== 'err') { if ($('#draftMeta .ask')) renderDraftMeta(); return; }
  const edited = t.polState === 'done' && (t.dirty || t.restored.size > 0);
  if (edited && !confirmed) {
    markLevel(S.level, false);
    $('#draftMeta').innerHTML = `<span class="ask" role="alert">${ic('alert')}切到「${esc(lvName(lv))}」会用言外的新版本替换你改过的草稿（切回「${esc(lvName(S.level))}」还能找回）</span><span class="sp"></span>
      <button class="btn sm pri" data-a="lv-ok" data-lv-to="${lv}">切换</button><button class="btn sm ghost" data-a="lv-no">不切了</button>`;
    $('#draftMeta [data-a=lv-no]').focus();
    return;
  }
  if (edited) t.stash[S.level + '|' + t.ctxKey] = { value: $('#draft').value, dirty: t.dirty, restored: new Set(t.restored), ins: { ...t.ins } };
  S.level = lv;
  markLevel(lv);
  runPolish(t, lv, false);
}

function stageError(t, stage, e) {
  S.phase = 'error';
  const down = e.status === 0;
  setBench(`<div class="err" role="alert"><span class="err-i">${ic(down ? 'plug' : 'alert')}</span><div>
    <h3>${stage === 'asr' ? '识别没有完成' : '没有完成'}</h3>
    <p>${down ? '连不上语音服务（127.0.0.1:8790），它可能刚好重启了。' : esc(e.message)}${t.src === 'mic' ? ' 录音还在，不用重说。' : ''}</p>
    <div class="acts"><button class="btn pri" data-a="retry-asr">${ic('redo')}再试一次</button><button class="btn ghost" data-a="idle">放弃这段</button></div></div></div>`);
  if (down) checkHealth();
}

/* =====================================================================
   10 · 发送：草稿飞进聊天，然后为每个人翻译 + 合成
   ===================================================================== */
async function send() {
  const t = S.take, d = $('#draft');
  if (!t || !d || S.phase !== 'review') return;
  const text = d.value.trim();
  if (t.polState === 'run') { toast(`${sealSm}言外还在整理这一版，稍等一下再发`); return; }
  if (!text) { $('#draftW').classList.add('nudge'); setTimeout(() => $('#draftW')?.classList.remove('nudge'), 400); d.focus(); return; }
  if (t.ac && t.polState === 'run') t.ac.abort();
  const from = $('#draftW').getBoundingClientRect();
  const conv = S.conv;
  const msg = {
    id: 'm' + ++NID, from: t.speaker, conv, time: hhmm(), lang: t.asr.lang || pp(t.speaker).nativeLang, text,
    voice: { url: t.audioUrl, peaks: t.peaks, dur: (t.asr.durationMs || t.dur * 1000) / 1000 },
    raw: t.disp, edited: t.dirty || t.restored.size > 0, level: t.level, style: t.pol?.style,
    asr: t.asr, ms: { asr: t.ms.asr, polish: t.ms.polish }, rend: null, state: 'speaking', t0: performance.now(), open: true,
    listeners: listenersOf(conv, t.speaker),
  };
  (S.msgs[conv] ||= []).forEach((m) => { m.open = false; });
  S.msgs[conv].push(msg);
  S.lastVoice = msg.id;
  S.take = null;
  setStage('speak', 'run', `${msg.listeners.length} 人`, msg.t0);
  // 1) 聊天里先长出这条消息，放在草稿的位置上
  const row = appendRow(msg);
  const col = row.querySelector('.col'), bub = row.querySelector('.bubble');
  bub.classList.add('inflight');
  const sc = SC.el();
  sc.scrollTop = rowAnchor(row);
  const to = bub.getBoundingClientRect();
  const fan = row.querySelector('.fan');
  if (fan) M(fan).set({ o: 0, y: -6 });
  // 2) 工作台收起，气泡从草稿处飞过去，途中由纸色变成说话人的颜色
  M(col).set({ x: from.left - to.left, y: from.top - to.top, s: 1.0, o: 1 });
  S.phase = 'idle';
  showIdle();
  await nextFrame();
  M(col).to({ x: 0, y: 0 }, SP.flight, () => landed(row, msg));
  setTimeout(() => bub.classList.remove('inflight'), reduced() ? 0 : 160);
  if (reduced()) landed(row, msg);
  speak(msg);
}
function landed(row, msg) {
  if (row.__landed) return;
  row.__landed = true;
  const bub = row.querySelector('.bubble');
  M(bub).set({ sy: 0.965 }).to({ sy: 1 }, SP.card);
  const w = bub.querySelector('.wave');
  w && w.classList.remove('flat');
  const fan = row.querySelector('.fan');
  if (fan) {
    M(fan).to({ o: 1, y: 0 }, SP.card);
    stagger($$('.fc', fan), { y: -10, gap: 70, s: 0.97 });
  }
}

async function speak(msg) {
  const ctx = buildContext(msg.from, msg.conv);
  if (S.speakAc) S.speakAc.abort('superseded');
  const ac = (S.speakAc = new AbortController());
  try {
    const res = await postJSON('/speak', {
      text: msg.text, srcLang: msg.lang, emotion: msg.asr.emotion, prosody: msg.asr.prosody,
      style: msg.style, events: msg.asr.events, context: ctx, audioId: msg.asr.audioId, refText: msg.asr.text,
    }, ac.signal, 60000);
    if (ac.signal.aborted) throw Object.assign(new Error('superseded'), { name: 'AbortError' });
    // 每条合成语音先解码出真实波形，再一起亮出来
    await Promise.all(res.renditions.map(async (r) => {
      if (r.sameLang) { r.peaks = msg.voice.peaks.slice(0, 36); r.dur = msg.voice.dur; return; }
      try { const pk = await audioPeaks(r.audioUrl, 36); r.peaks = pk.peaks.map((p) => Math.max(0.08, p)); r.dur = pk.duration; } catch (e) { r.peaks = Array(36).fill(0.2); r.dur = 0; }
    }));
    msg.rend = res.renditions;
    msg.ms.translate = res.timings.translate;
    msg.ms.tts = Math.max(0, ...res.renditions.map((r) => r.timings?.tts || 0));
    msg.ms.speakTotal = performance.now() - msg.t0;
    msg.state = 'done';
    if (S.phase === 'idle' || S.phase === 'review') setStage('speak', 'done', `<span class="num">${fmtS(msg.ms.speakTotal)}</span> · ${res.renditions.length} 人`);
  } catch (e) {
    msg.state = 'err';
    if (e.name === 'AbortError') {
      msg.err = '你开始说下一段了，这条的翻译合成先停下';
    } else {
      msg.err = e.message;
      if (S.speakAc === ac) setStage('speak', 'err', '没有完成');
    }
  }
  if (S.speakAc === ac) S.speakAc = null;
  updateFan(msg);
}
function updateFan(msg) {
  const row = $(`.row[data-k="${msg.id}"]`);
  if (!row) return;
  const fan = row.querySelector('.fan');
  if (!fan) return;
  morph(fan, () => { fan.innerHTML = fanInner(msg); }, SP.card);
  $$('.fc-in', fan).forEach((el, i) => { el.style.setProperty('--d', `${i * 80}ms`); el.classList.add('reink'); });
  const meta = row.querySelector('.meta .st');
  if (meta) meta.innerHTML = metaState(msg);
  if (S.conv === msg.conv) setTimeout(() => scrollChat(rowAnchor(row, true)), reduced() ? 0 : 60);
}
/* 宽屏：聊天列自己滚；窄屏：整页只有一个滚动容器（文档本身） */
function narrow() { return matchMedia('(max-width:980px)').matches; }
const SC = {
  el: () => (narrow() ? document.scrollingElement : $('#scroller')),
  top: (sc) => (sc === document.scrollingElement ? 0 : sc.getBoundingClientRect().top),
  h: (sc) => (sc === document.scrollingElement ? innerHeight : sc.clientHeight),
};
/** 让这条消息的气泡停在聊天列顶部附近；下面的卡片能露多少露多少 */
function rowAnchor(row) {
  const sc = SC.el();
  const y0 = row.getBoundingClientRect().top - SC.top(sc) + sc.scrollTop - (narrow() ? 64 : 0);
  const top = y0 - 14;
  const fan = row.querySelector('.fan');
  const h = row.offsetHeight + (fan ? fan.scrollHeight - fan.offsetHeight : 0); // 卡片还在长高时按最终高度算
  const bottom = y0 + h + 24 - SC.h(sc); // 整条都露出来所需的位置
  return Math.max(0, Math.min(top, bottom));
}
let chatSpring = null;
function scrollChat(y) {
  const sc = SC.el();
  y = Math.max(0, y); // 不按当前 scrollHeight 截断：卡片还在长高，浏览器会逐帧夹住
  if (reduced()) { sc.scrollTop = y; return; }
  if (chatSpring) chatSpring.stop();
  chatSpring = spring(sc.scrollTop, (v) => { sc.scrollTop = v; }, SP.soft, 0.5);
  chatSpring.to(y, { onDone: () => { chatSpring = null; } });
}

/* =====================================================================
   11 · 聊天列
   ===================================================================== */
function renderChatHead() {
  const c = convOf(S.conv);
  const head = $('#chatHead');
  if (c.type === 'group') head.innerHTML = `${gavHTML()}<div class="head-t"><b>${esc(GROUP_TITLE)}</b><small>kk · 지민 · Lucas · Yuki</small></div><span class="head-v">${avHTML(S.speaker, 'xs')}以 ${esc(pp(S.speaker).name)} 的视角</span>`;
  else {
    const o = listenersOf(S.conv, S.speaker)[0];
    head.innerHTML = `${avHTML(o)}<div class="head-t"><b>${esc(pp(o).name)}</b><small>${esc(pp(o).region)} · ${LANG[pp(o).nativeLang].n}母语 · 你的${esc(relWord(S.speaker, o))}</small></div><span class="head-v">${avHTML(S.speaker, 'xs')}以 ${esc(pp(S.speaker).name)} 的视角</span>`;
  }
}
function rowHTML(m, prev) {
  const out = m.from === S.speaker;
  const p = pp(m.from);
  const first = !prev || prev.from !== m.from;
  let body = '';
  if (m.voice) {
    body = `<div class="vlab">${ic('mic')}<span>语音 · ${fmtDur(m.voice.dur)}${m.edited ? ' · 文字改过' : m.level !== 'raw' ? ' · 经言外整理' : ''}</span></div>
      <div class="vp"><button class="play" data-play="msg:${m.id}" aria-label="播放 ${esc(p.name)} 的原声">${ic('play')}</button>${bars(m.voice.peaks, !m.__shown)}<span class="dur">${fmtDur(m.voice.dur)}</span></div>
      <div class="tx" lang="${esc(m.lang)}">${esc(m.text)}</div>`;
  } else {
    body = `<div class="tx" lang="${esc(m.lang)}">${esc(m.text)}</div>${m.gloss ? `<div class="gloss">${esc(m.gloss)}</div>` : ''}`;
  }
  const meta = `<div class="meta"><time>${esc(m.time)}</time>${m.voice ? `<span class="st">${metaState(m)}</span>` : ''}</div>`;
  return `<div class="row ${out ? 'out' : 'in'}" data-k="${m.id}">
    <div class="avc">${first ? avHTML(m.from) : ''}</div>
    <div class="col">${first && !out ? `<div class="who-n"><b>${esc(p.name)}</b><span>${esc(p.region)}</span></div>` : ''}
      <div class="bubble">${body}${meta}</div>
      ${m.voice ? `<div class="fan" data-fan="${m.id}">${fanInner(m)}</div>` : ''}
    </div></div>`;
}
function metaState(m) {
  if (m.state === 'speaking') return `${sealSm}<span>正在为 ${m.listeners.length} 人翻译、合成</span>`;
  if (m.state === 'err') return `<span>翻译没有完成</span>`;
  return `<span class="ai">${ic('check')}${m.listeners.length} 人各自听到母语</span>`;
}
function fanInner(m) {
  const ls = m.listeners;
  if (!m.open && m.state === 'done') {
    return `<div class="fan-h"><button class="ob" data-a="fan" data-id="${m.id}" aria-expanded="false">各自听到的 · ${ls.map((id) => esc(pp(id).name)).join('、')}${ic('chev')}</button></div>`;
  }
  const head = `<div class="fan-h">${m.state === 'done' ? `<button class="ob" data-a="fan" data-id="${m.id}" aria-expanded="true">各自听到的${ic('chev')}</button>` : `<span>各自听到的</span>`}</div>`;
  if (m.state === 'err') {
    return head + `<div class="fan-err" role="alert">${ic('alert')}<span>翻译或合成没有完成：${esc(m.err)}</span><span class="sp"></span><button class="btn sm sec" data-a="respeak" data-id="${m.id}">${ic('redo')}重试</button></div>`;
  }
  const cards = ls.map((id) => {
    const o = pp(id);
    const r = m.rend && m.rend.find((x) => x.userId === id);
    if (!r) {
      const same = o.nativeLang === m.lang;
      return `<div class="fc sk" data-u="${id}"><div class="fc-h">${avHTML(id, 'xs')}<b>${esc(o.name)}</b><span>${same ? `同是${LANG[o.nativeLang].n}，听原声` : `将听到${LANG[o.nativeLang].n}语音`} · ${esc(relWord(m.from, id))}</span></div>
        <div class="fc-wait"><span class="seal seal-sm breathe" aria-hidden="true">言</span><span>${same ? '准备原声' : `正在译成${LANG[o.nativeLang].n}并合成`}</span><span class="num" data-el="${m.t0}">0.0s</span></div>
        <div class="sk" style="width:92%"></div><div class="sk" style="width:58%"></div></div>`;
    }
    return `<div class="fc ${r.sameLang ? 'same' : ''}" data-u="${id}"><div class="fc-in">${cardInner(m, r, id)}</div></div>`;
  }).join('');
  const tm = m.ms;
  const foot = m.state === 'done' ? `<div class="fan-t"><span>识别 ${fmtS(tm.asr)}</span> · <span>整理 ${fmtS(tm.polish)}</span> · <span>翻译 ${fmtS(tm.translate)}</span> · <span>合成 ${fmtS(tm.tts)}</span></div>` : '';
  return head + cards + foot;
}
function cardInner(m, r, id) {
  const o = pp(id), L = LANG[r.lang] || { n: r.lang };
  if (r.sameLang) {
    return `<div class="fc-h">${avHTML(id, 'xs')}<b>${esc(o.name)}</b><span>同是${esc(L.n)} · ${esc(relWord(m.from, id))}</span></div>
      <div class="vp"><button class="play" data-play="msg:${m.id}" aria-label="播放给 ${esc(o.name)} 的原声">${ic('play')}</button>${bars(r.peaks)}<span class="dur">${fmtDur(r.dur)}</span></div>
      <p class="honest">${ic('mic')}<span><b>你的原声</b> · 没有翻译、没有合成</span></p>
      <p class="fc-t" lang="${esc(m.lang)}">${esc(m.text)}</p>`;
  }
  const loc = (r.localized || []).filter((x) => x.dst && r.text.includes(x.dst));
  let txt = esc(r.text);
  loc.forEach((x, i) => { txt = txt.replace(esc(x.dst), `<span class="mk" role="button" tabindex="0" data-mk="${m.id}|${id}|${i}" aria-haspopup="dialog">${esc(x.dst)}<sup>注</sup></span>`); });
  const carry = [...(r.kept || [])];
  if (r.params?.rate && r.params.rate !== '+0%') carry.push(`语速 ${r.params.rate}`);
  if (r.params?.pitch && r.params.pitch !== '+0Hz') carry.push(`音高 ${r.params.pitch}`);
  const honest = `通用合成音色（${esc(r.engine || 'TTS')}），不是 ${esc(pp(m.from).name)} 本人的声音${carry.length ? `；带上了 ${carry.map((k) => `<b>${esc(k)}</b>`).join('、')}` : ''}`;
  return `<div class="fc-h">${avHTML(id, 'xs')}<b>${esc(o.name)}</b><span>听${esc(L.n)} · ${esc(relWord(m.from, id))}</span>${r.emotionTag ? `<span class="tg emo" lang="${esc(r.lang)}" title="${esc(o.name)} 看到的情绪标签">${esc(r.emotionTag)}</span>` : ''}</div>
    <div class="vp"><button class="play" data-play="r:${m.id}:${id}" aria-label="播放 ${esc(o.name)} 听到的${esc(L.n)}语音">${ic('play')}</button>${bars(r.peaks)}<span class="dur">${fmtDur(r.dur)}</span></div>
    <p class="honest" title="这个演示不克隆声音">${ic('wave')}<span>${honest}</span></p>
    <p class="fc-t" lang="${esc(r.lang)}">${txt}</p>
    <div class="fc-a"><button class="ob" data-a="orig" aria-expanded="false">原文${ic('chev')}</button>${loc.length ? `<span class="loc-l">本地化了 ${loc.length} 个说法 · 点虚线看 ${esc(o.name)} 读到的解释</span>` : ''}</div>
    <div class="fc-o" data-l="原文 · ${esc(LANG[m.lang]?.n || m.lang)}" lang="${esc(m.lang)}" hidden>${esc(m.text)}</div>
    ${r.toneNote ? `<p class="tnote" title="只有你看得到">${sealSm}<span class="serif">${esc(r.toneNote)}</span>${ic('eyeOff', 'tn-e')}</p>` : ''}`;
}
function snapRows() {
  const map = new Map();
  $$('#list .row').forEach((r) => { const c = r.querySelector('.col'); const b = c.getBoundingClientRect(); map.set(r.dataset.k, { l: b.left, r: b.right, t: b.top, out: r.classList.contains('out') }); });
  return map;
}
function renderChat({ flipFrom, swap } = {}) {
  renderChatHead();
  const list = $('#list');
  const msgs = S.msgs[S.conv] || [];
  if (!msgs.length) {
    const o = convOf(S.conv).type === 'dm' ? listenersOf(S.conv, S.speaker)[0] : null;
    list.innerHTML = `<div class="empty"><b>还没有消息</b>按住说一句，看看 ${o ? esc(pp(o).name) : '大家'} 会听到什么。</div>`;
    if (swap) stagger($$('.empty', list), { y: 8 });
    return;
  }
  msgs.forEach((m) => { if (m.voice) m.__shown = true; });
  list.innerHTML = `<div class="day">今天</div>` + msgs.map((m, i) => rowHTML(m, msgs[i - 1])).join('');
  const sc = $('#scroller');
  sc.scrollTop = sc.scrollHeight;
  if (narrow() && !renderChat.done) { renderChat.done = true; requestAnimationFrame(() => { document.scrollingElement.scrollTop = 1e6; }); }
  if (flipFrom) {
    $$('#list .row').forEach((r) => {
      const f = flipFrom.get(r.dataset.k);
      if (!f) return;
      const c = r.querySelector('.col'), b = c.getBoundingClientRect(), out = r.classList.contains('out');
      const dx = out === f.out ? (out ? f.r - b.right : f.l - b.left) : (f.out ? f.r - b.right : f.l - b.left);
      const dy = f.t - b.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) M(c).set({ x: dx, y: dy }).to({ x: 0, y: 0 }, SP.lens);
    });
  } else if (swap) {
    stagger($$('#list .row').slice(-4), { y: 10, gap: 45 });
  }
}
function appendRow(msg) {
  const list = $('#list');
  const msgs = S.msgs[msg.conv];
  if (list.querySelector('.empty')) list.innerHTML = '<div class="day">今天</div>';
  list.insertAdjacentHTML('beforeend', rowHTML(msg, msgs[msgs.length - 2]));
  msg.__shown = true;
  // 之前的语音消息收起各自听到的
  $$('#list .fan').forEach((f) => { if (f.dataset.fan !== msg.id) { const m = msgs.find((x) => x.id === f.dataset.fan); if (m && m.state === 'done') morph(f, () => { f.innerHTML = fanInner(m); }, SP.close); } });
  return list.lastElementChild;
}

/* =====================================================================
   12 · 播放
   ===================================================================== */
const PL = { a: new Audio(), key: null, btn: null, wave: null, dur: null, raf: 0, total: 0 };
function audioFor(key) {
  if (key === 'take') return S.take?.audioUrl;
  const [k, mid, uid] = key.split(':');
  const m = Object.values(S.msgs).flat().find((x) => x.id === mid);
  if (!m) return null;
  if (k === 'msg') return m.voice.url;
  return m.rend?.find((r) => r.userId === uid)?.audioUrl;
}
function stopPlay() {
  if (!PL.key) return;
  PL.a.pause();
  cancelAnimationFrame(PL.raf);
  if (PL.btn && PL.btn.isConnected) { PL.btn.innerHTML = ic('play'); PL.btn.setAttribute('aria-label', PL.btn.getAttribute('aria-label').replace('停止', '播放')); }
  if (PL.wave) $('.wb.fill', PL.wave).style.clipPath = 'inset(0 100% 0 0)';
  if (PL.dur) PL.dur.textContent = fmtDur(PL.total);
  PL.key = null;
}
async function togglePlay(btn, seek) {
  const key = btn.dataset.play;
  if (PL.key === key && PL.btn === btn && seek == null) { stopPlay(); return; }
  stopPlay();
  const url = audioFor(key);
  if (!url) { toast(`${ic('alert')}这段音频还没准备好`); return; }
  const vp = btn.closest('.vp, .take');
  PL.key = key; PL.btn = btn; PL.wave = vp.querySelector('.wave'); PL.dur = vp.querySelector('.dur');
  PL.total = 0;
  PL.a.src = url;
  btn.innerHTML = ic('stop');
  btn.setAttribute('aria-label', btn.getAttribute('aria-label').replace('播放', '停止'));
  try {
    await new Promise((res, rej) => { PL.a.onloadedmetadata = res; PL.a.onerror = () => rej(new Error('音频加载失败')); });
    PL.total = PL.a.duration;
    if (seek != null) PL.a.currentTime = seek * PL.a.duration;
    await PL.a.play();
  } catch (e) {
    if (PL.key === key) { stopPlay(); toast(`${ic('alert')}${esc(e.message || '播放失败')}`); }
    return;
  }
  const tick = () => {
    if (PL.key !== key) return;
    const f = PL.a.duration ? PL.a.currentTime / PL.a.duration : 0;
    if (PL.wave) $('.wb.fill', PL.wave).style.clipPath = `inset(0 ${(100 - f * 100).toFixed(2)}% 0 0)`;
    if (PL.dur) PL.dur.textContent = fmtDur(PL.a.currentTime);
    PL.raf = requestAnimationFrame(tick);
  };
  tick();
  PL.a.onended = () => { if (PL.key === key) stopPlay(); };
}

/* =====================================================================
   13 · 浮层：本地化说明
   ===================================================================== */
let POP = null;
function openMk(el) {
  const [mid, uid, i] = el.dataset.mk.split('|');
  const m = Object.values(S.msgs).flat().find((x) => x.id === mid);
  const r = m?.rend?.find((x) => x.userId === uid);
  const loc = (r?.localized || []).filter((x) => x.dst && r.text.includes(x.dst))[+i];
  if (!loc) return;
  if (POP && POP.anchor === el) { closePop(); return; }
  closePop(true);
  const o = pp(uid), sk = o.skills.find((x) => x.lang === m.lang);
  const pop = document.createElement('div');
  pop.className = 'pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', `${loc.src} 的解释`);
  pop.tabIndex = -1;
  pop.innerHTML = `<button class="ib" data-a="pop-close" aria-label="关闭">${ic('close')}</button>
    <div class="ex-h">${sealSm}<span class="ex-cat">说法本地化</span></div>
    <div class="ex-term"><s lang="${esc(m.lang)}">${esc(loc.src)}</s>${ic('arrow')}<b lang="${esc(r.lang)}">${esc(loc.dst)}</b></div>
    <p class="ex-body" lang="${esc(r.lang)}">${esc(loc.explain || '')}</p>
    <div class="ex-lv">${ic('eyeOff')}<span>${esc(o.name)} 点开这个说法时看到的解释${sk ? `；TA 的${LANG[m.lang]?.n || ''}是「${LEVEL[sk.level]}」水平，原词 TA 未必认得，所以言外换成了 TA 母语里意思相当的说法` : ''}。</span></div>`;
  document.body.append(pop);
  const a = el.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
  let left = Math.min(innerWidth - pw - 12, Math.max(12, a.left + a.width / 2 - pw / 2));
  let top = a.bottom + 8, up = false;
  if (top + ph > innerHeight - 12) { top = a.top - ph - 8; up = true; }
  pop.style.left = left + 'px';
  pop.style.top = Math.max(12, top) + 'px';
  pop.style.transformOrigin = `${a.left + a.width / 2 - left}px ${up ? '100%' : '0'}`;
  M(pop).set({ s: 0.94, o: 0, y: up ? 6 : -6 }).to({ s: 1, o: 1, y: 0 }, SP.pop);
  el.classList.add('on');
  POP = { el: pop, anchor: el };
  pop.focus({ preventScroll: true });
}
function closePop(instant) {
  if (!POP) return;
  const { el, anchor } = POP;
  POP = null;
  anchor.classList.remove('on');
  if (instant) { el.remove(); return; }
  el.style.pointerEvents = 'none';
  M(el).to({ s: 0.96, o: 0 }, SP.close, () => el.remove());
  if (document.activeElement === el || el.contains(document.activeElement)) anchor.focus({ preventScroll: true });
}

/* =====================================================================
   14 · toast / 读屏
   ===================================================================== */
function toast(html, { action, ms = 3200 } = {}) {
  const host = $('#toasts');
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `<span>${html}</span>${action ? `<button class="btn sm ghost" style="color:#F6C9B9">${esc(action.label)}</button>` : ''}`;
  host.append(t);
  M(t).set({ y: 14, o: 0, s: 0.97 }).to({ y: 0, o: 1, s: 1 }, SP.card);
  const close = () => { t.style.pointerEvents = 'none'; M(t).to({ y: 10, o: 0 }, SP.close, () => t.remove()); };
  if (action) t.querySelector('button').onclick = () => { action.fn(); close(); };
  setTimeout(close, action ? ms + 2000 : ms);
}
const announce = (s) => { $('#live').textContent = s; };

/* =====================================================================
   15 · 事件
   ===================================================================== */
// 谁在说（radiogroup：方向键切换）
$('#speakerPick').addEventListener('click', (e) => {
  const b = e.target.closest('[data-spk]');
  if (!b) return;
  if (S.phase === 'rec' || S.phase === 'proc' || S.phase === 'review') {
    if (b.dataset.spk !== S.speaker) { toast('先发出或放弃这段录音，再换人说'); bench.classList.add('nudge'); setTimeout(() => bench.classList.remove('nudge'), 400); }
    return;
  }
  setSpeaker(b.dataset.spk);
});
$('#convPick').addEventListener('click', (e) => { const b = e.target.closest('[data-conv]'); if (b) setConv(b.dataset.conv); });
function radioKeys(group, sel, act) {
  group.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const bs = $$(sel, group), i = bs.findIndex((b) => b.getAttribute('aria-checked') === 'true');
    const n = bs[(i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + bs.length) % bs.length];
    e.preventDefault();
    act(n);
    requestAnimationFrame(() => $$(sel, group).find((b) => b.getAttribute('aria-checked') === 'true')?.focus());
  });
}
radioKeys($('#speakerPick'), '.lens-b', (b) => b.click());
radioKeys($('#convPick'), '.cv', (b) => b.click());

// 工作台：按住说话
bench.addEventListener('pointerdown', (e) => {
  const mic = e.target.closest('#mic');
  if (!mic || e.button > 0 || mic.disabled) return;
  e.preventDefault();
  try { mic.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
  holdStart(mic, e.clientY);
});
window.addEventListener('pointermove', (e) => { if (S.hold) holdMove(e.clientY); });
window.addEventListener('pointerup', () => { if (S.hold && S.hold.src === 'mic' && !S.hold.key) holdEnd(false); });
window.addEventListener('pointercancel', () => { if (S.hold && S.hold.src === 'mic' && !S.hold.key) holdEnd(true); });
bench.addEventListener('contextmenu', (e) => { if (e.target.closest('#mic')) e.preventDefault(); });

// 空格：按住说话（不在输入框、不在别的按钮上时）
const typing = (el) => el && el.closest && el.closest('input, textarea, select, [contenteditable]');
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (POP) { closePop(); return; }
    if (S.hold) { holdEnd(true); return; }
  }
  if ((e.key === ' ' || e.code === 'Space') && !e.repeat && !typing(e.target)) {
    const onOtherBtn = e.target.closest && e.target.closest('button, [role=button], a') && e.target.id !== 'mic';
    if (onOtherBtn || S.phase !== 'idle') return;
    e.preventDefault();
    const mic = $('#mic');
    if (!mic || mic.disabled) return;
    holdStart(mic, 0).then(() => { if (S.hold) S.hold.key = true; });
    if (S.hold) S.hold.key = true;
  }
  if ((e.key === 'Enter') && (e.ctrlKey || e.metaKey) && S.phase === 'review') { e.preventDefault(); send(); }
});
window.addEventListener('keyup', (e) => {
  if ((e.key === ' ' || e.code === 'Space') && S.hold && S.hold.key) { e.preventDefault(); holdEnd(false); }
});
window.addEventListener('blur', () => { if (S.hold && S.hold.src === 'mic') holdEnd(true); });

bench.addEventListener('click', (e) => {
  const smp = e.target.closest('[data-sample]');
  if (smp) { startSample(smp.dataset.sample); return; }
  const chip = e.target.closest('.chip[data-r]');
  if (chip) { toggleChip(+chip.dataset.r); return; }
  const lv = e.target.closest('[data-lv]');
  if (lv) { setLevel(lv.dataset.lv); return; }
  const pl = e.target.closest('[data-play]');
  if (pl) { togglePlay(pl); return; }
  const hb = e.target.closest('#hypBtn');
  if (hb) {
    const open = hb.getAttribute('aria-expanded') !== 'true';
    hb.setAttribute('aria-expanded', String(open));
    const box = $('#hyps');
    morph(box.parentElement, () => { box.hidden = !open; });
    if (open) stagger($$('.hyp, .hyp-n', box), { y: -4, gap: 50 });
    return;
  }
  const btn = e.target.closest('[data-a]');
  const a = btn?.dataset.a;
  if (!a) return;
  if (a === 'cancel-rec') holdEnd(true);
  else if (a === 'send') send();
  else if (a === 'redo') { stopPlay(); S.take?.ac?.abort(); S.take = null; resetRail(); showIdle(); setTimeout(() => { const m = $('#mic'); if (m) { m.focus(); m.parentElement.classList.add('nudge'); } }, 350); }
  else if (a === 'discard') { stopPlay(); S.take?.ac?.abort(); S.take = null; resetRail(); toast(`${ic('close')}这段语音没有发出`); showIdle(); }
  else if (a === 'idle') { S.take = null; resetRail(); showIdle(); }
  else if (a === 'health') checkHealth();
  else if (a === 'revert') revertDraft();
  else if (a === 'lv-ok') setLevel(btn.dataset.lvTo, true);
  else if (a === 'lv-no') { renderDraftMeta(); $(`#lvSeg button[aria-checked=true]`)?.focus(); }
  else if (a === 'repolish') { const t = S.take; if (t) { setLevelUI(); runPolish(t, S.level, true); } }
  else if (a === 'retry-asr') {
    const t = S.take;
    if (t) { S.phase = 'proc'; setBench(`<div class="proc"><div class="proc-h"><span class="seal seal-sm breathe" aria-hidden="true">言</span><b>再试一次识别</b><span class="sp"></span><span class="rec-time" data-el="${performance.now()}">0.0s</span></div><div class="sk" style="width:80%"></div><div class="sk" style="width:55%"></div></div>`); runASR(t); }
  }
});
function setLevelUI() { $$('#lvSeg button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.lv === S.level))); syncSeg($('#lvSeg')); }
bench.addEventListener('input', (e) => {
  if (e.target.id !== 'draft') return;
  const t = S.take;
  if (t && t.pol) t.dirty = e.target.value !== t.pol.text;
  autosize();
  renderDraftMeta();
});
bench.addEventListener('keydown', (e) => {
  const seg = e.target.closest('#lvSeg');
  if (seg && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault();
    const i = LEVELS.findIndex((x) => x[0] === S.level);
    const n = LEVELS[(i + (e.key === 'ArrowLeft' ? -1 : 1) + LEVELS.length) % LEVELS.length][0];
    setLevel(n);
    requestAnimationFrame(() => $(`#lvSeg [data-lv="${n}"]`)?.focus());
  }
  // 示例录音的“按住”用键盘：Enter/空格直接开始播放
});

// 聊天列
$('#list').addEventListener('click', (e) => {
  const pl = e.target.closest('[data-play]');
  if (pl) { togglePlay(pl); return; }
  const wave = e.target.closest('.wave');
  if (wave) {
    const btn = wave.parentElement.querySelector('[data-play]');
    if (btn) { const b = wave.getBoundingClientRect(); togglePlay(btn, Math.max(0, Math.min(0.98, (e.clientX - b.left) / b.width))); }
    return;
  }
  const mk = e.target.closest('[data-mk]');
  if (mk) { openMk(mk); return; }
  const a = e.target.closest('[data-a]');
  if (!a) return;
  if (a.dataset.a === 'orig') {
    const card = a.closest('.fc'), o = card.querySelector('.fc-o');
    const open = a.getAttribute('aria-expanded') !== 'true';
    a.setAttribute('aria-expanded', String(open));
    morph(card, () => { o.hidden = !open; }, SP.card);
    if (open) { o.classList.remove('reink'); void o.offsetWidth; o.classList.add('reink'); }
  } else if (a.dataset.a === 'fan') {
    const m = (S.msgs[S.conv] || []).find((x) => x.id === a.dataset.id);
    if (!m) return;
    m.open = !m.open;
    const fan = a.closest('.fan');
    morph(fan, () => { fan.innerHTML = fanInner(m); }, m.open ? SP.open : SP.close);
    if (m.open) stagger($$('.fc', fan), { y: -8, gap: 50, s: 0.98 });
    fan.querySelector('[data-a=fan]')?.focus({ preventScroll: true });
  } else if (a.dataset.a === 'respeak') {
    const m = (S.msgs[S.conv] || []).find((x) => x.id === a.dataset.id);
    if (!m) return;
    m.state = 'speaking'; m.t0 = performance.now(); m.err = null;
    setStage('speak', 'run', `${m.listeners.length} 人`, m.t0);
    updateFan(m);
    speak(m);
  }
});
$('#list').addEventListener('keydown', (e) => {
  const mk = e.target.closest('[data-mk]');
  if (mk && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openMk(mk); }
});
document.addEventListener('pointerdown', (e) => { if (POP && !POP.el.contains(e.target) && !POP.anchor.contains(e.target)) closePop(); });
document.addEventListener('click', (e) => { if (e.target.closest('[data-a=pop-close]')) closePop(); });
$('#health').addEventListener('click', () => { if (S.health?.down) checkHealth(); });
$('#scroller').addEventListener('scroll', () => { if (POP) closePop(true); }, { passive: true });
addEventListener('scroll', () => { if (POP) closePop(true); }, { passive: true });
['wheel', 'touchstart'].forEach((ev) => addEventListener(ev, () => { if (chatSpring && narrow()) { chatSpring.stop(); chatSpring = null; } }, { passive: true }));
/* 横向滑动的行：滚到头之前右侧渐隐 */
function fadeEdges() {
  $$('.hscroll').forEach((el) => {
    const upd = () => el.classList.toggle('at-end', el.scrollLeft + el.clientWidth >= el.scrollWidth - 2);
    if (!el.__fe) { el.__fe = 1; el.addEventListener('scroll', upd, { passive: true }); }
    upd();
  });
}
new MutationObserver(fadeEdges).observe(document.body, { childList: true, subtree: true });
addEventListener('resize', fadeEdges);
['wheel', 'touchstart', 'pointerdown'].forEach((ev) => $('#scroller').addEventListener(ev, () => { if (chatSpring) { chatSpring.stop(); chatSpring = null; } }, { passive: true }));
window.addEventListener('resize', () => { renderWho(false); syncSeg($('#lvSeg')); autosize(); if (POP) closePop(true); });

/* =====================================================================
   16 · 启动
   ===================================================================== */
renderRail();
renderWho(false);
renderChat();
showIdle();
checkHealth();
if (document.fonts) document.fonts.ready.then(() => { renderWho(false); });
