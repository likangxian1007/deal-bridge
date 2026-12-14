// 版式自动检查：每个身份 × 每个页面 × 桌面/手机（× 主题），报告
//   text-overflow : 文字 scrollWidth > clientWidth 且没有省略/滚动处理
//   squeeze       : 文字被挤成一字一行的竖排
//   escape-x      : 元素水平越出最近的“可见盒子”（有背景/边框/阴影/裁切的祖先）
//   ind-escape    : 选中态滑块越出所在分段控件
//   page-hscroll  : 整页出现横向滚动
// 用法：node qa-layout.mjs   （结果为 0 才算过；退出码 1 = 有问题）
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const req = createRequire(path.join(process.env.APPDATA, 'npm/node_modules/@playwright/mcp/node_modules/x.js'));
const { chromium } = req('playwright');
const file = pathToFileURL(path.resolve('prototype.html')).href;
const out = path.resolve('shots/layout'); fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1248/chrome-win64/chrome.exe') });

const CHECK = () => {
  const res = [];
  const W = innerWidth, H = innerHeight;
  const lab = el => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.classList.length ? '.' + [...el.classList].join('.') : ''} «${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28)}»`;
  const isBox = cs => cs.overflowX !== 'visible' || cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(cs.borderLeftWidth) > 0 || parseFloat(cs.borderRightWidth) > 0;
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('.leaving,.scroller.ghost,svg,#toasts,.fly')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (r.bottom < 0 || r.top > H || r.right < 0 || r.left > W) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden') continue;
    const hasText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (hasText && cs.display !== 'inline') {
      if (el.scrollWidth > el.clientWidth + 1 && !['auto', 'scroll'].includes(cs.overflowX) && cs.textOverflow !== 'ellipsis' && !/^(TEXTAREA|INPUT)$/.test(el.tagName))
        res.push(['text-overflow', lab(el), `${el.scrollWidth}>${el.clientWidth}`]);
      const fs = parseFloat(cs.fontSize), txt = el.textContent.trim();
      if (txt.length >= 3 && r.width < fs * 1.9 && r.height > fs * 3.2) res.push(['squeeze', lab(el), `${Math.round(r.width)}x${Math.round(r.height)}`]);
    }
    if (['absolute', 'fixed', 'sticky'].includes(cs.position)) continue;
    let p = el.parentElement, box = null;
    while (p && p !== document.body) { const pc = getComputedStyle(p); if (isBox(pc)) { box = p; break; } if (['absolute', 'fixed'].includes(pc.position)) break; p = p.parentElement; }
    if (!box) continue;
    const b = box.getBoundingClientRect();
    if (r.left < b.left - 1 || r.right > b.right + 1) res.push(['escape-x', lab(el), 'in ' + lab(box), `L${Math.round(r.left - b.left)} R${Math.round(b.right - r.right)}`]);
  }
  for (const ind of document.querySelectorAll('.lens-ind,.p-ind,.seg-ind')) {
    const r = ind.getBoundingClientRect(), b = ind.parentElement.getBoundingClientRect();
    if (r.width < 1 || getComputedStyle(ind).opacity === '0') continue;
    if (r.left < b.left - 0.5 || r.right > b.right + 0.5) res.push(['ind-escape', lab(ind.parentElement), `L${(r.left - b.left).toFixed(1)} R${(b.right - r.right).toFixed(1)}`]);
  }
  for (const btn of document.querySelectorAll('button,[role=button],a[href],input,textarea')) {
    if (btn.closest('.leaving,.scroller.ghost,.half.them,[inert]') || btn.disabled) continue;
    const r = btn.getBoundingClientRect(); if (r.width < 4 || r.height < 4) continue;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2; if (cx < 0 || cy < 0 || cx > W || cy > H) continue;
    const cs = getComputedStyle(btn); if (cs.visibility === 'hidden' || cs.pointerEvents === 'none' || +cs.opacity === 0) continue;
    let anc = btn.parentElement, clipped = false; while (anc && anc !== document.body) { const ac = getComputedStyle(anc); if (ac.overflowY !== 'visible' || ac.overflowX !== 'visible') { const ar = anc.getBoundingClientRect(); if (cy < ar.top || cy > ar.bottom || cx < ar.left || cx > ar.right) { clipped = true; break; } } anc = anc.parentElement; }
    if (clipped) continue;
    const hit = document.elementFromPoint(cx, cy);
    if (hit && !btn.contains(hit) && !hit.contains(btn) && !hit.closest('#layer,.sheet,.modal,#scrim,.toasts,.fly,.card.check,.scn,.dock,.float,.banner')) res.push(['covered', lab(btn), 'by ' + lab(hit)]);
  }
  if (document.documentElement.scrollWidth > W + 1) res.push(['page-hscroll', String(document.documentElement.scrollWidth)]);
  return res;
};

const VIEWERS = ['kk', 'jimin', 'lucas', 'yuki', 'seoyeon'];
const errors = []; let checks = 0; const problems = [];
async function run(w, h, theme, full) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w < 820 });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(`[${w}/${theme}] ${e.message}`));
  pg.on('console', m => { if (m.type() === 'error') errors.push(`[${w}/${theme}] console ${m.text()}`); });
  await pg.goto(file); await pg.waitForTimeout(500);
  await pg.evaluate(t => window.__yw.setTheme(t), theme); await pg.waitForTimeout(600);
  const tag = `${w}-${theme}`;
  const check = async (page, shot) => {
    await pg.waitForTimeout(750);
    const r = await pg.evaluate(CHECK); checks++;
    r.forEach(x => problems.push([tag, page, ...x]));
    if (shot) await pg.screenshot({ path: path.join(out, `${tag}-${page}.png`) });
  };
  for (const v of VIEWERS) {
    await pg.evaluate(v => { window.__yw.closePanel(); window.__yw.setViewer(v); }, v); await pg.waitForTimeout(400);
    const convs = await pg.evaluate(v => ['group', 'dm', 'biz'].filter(c => ({ group: ['kk', 'jimin', 'lucas', 'yuki'], dm: ['kk', 'jimin'], biz: ['kk', 'seoyeon'] })[c].includes(v)), v);
    if (w < 820) { await pg.evaluate(() => window.__yw.showList(true)); await check(`${v}-list`, full); await pg.evaluate(() => window.__yw.showList(false)); }
    for (const c of convs) {
      await pg.evaluate(c => window.__yw.setConv(c), c); await pg.waitForTimeout(500);
      await check(`${v}-chat-${c}`, full || c === 'biz');
      if (!full) continue;
      for (const [tab, view, name] of [['margin', null, 'margin'], ['dict', null, 'dict'], ['members', null, 'members'], ['members', { type: 'member', id: v }, 'profile'], ['settings', null, 'settings']]) {
        if (c !== convs[0] && !['margin', 'dict'].includes(name)) continue;
        await pg.evaluate(([t, vw]) => window.__yw.openPanel(t, vw), [tab, view]);
        await check(`${v}-${c}-${name}`, name === 'members' || name === 'profile');
        if (w < 1180) { await pg.evaluate(() => window.__yw.closePanel()); await pg.waitForTimeout(300); }
      }
    }
  }
  await pg.evaluate(() => { window.__yw.closePanel(); window.__yw.setViewer('kk'); });
  for (const sc of ['invite', 'reply', 'f2f', 'confirm']) {
    await pg.evaluate(s => window.__yw.openScene(s), sc); await pg.waitForTimeout(500);
    if (sc === 'reply') { await pg.click('[data-act=wr-sample]').catch(() => {}); await pg.evaluate(() => document.querySelector('[data-act=rp-mode][data-m=write]').click()); await pg.waitForTimeout(500); await pg.click('[data-act=wr-sample]'); await pg.click('[data-act=wr-go]'); await pg.waitForTimeout(1600); }
    if (sc === 'f2f') { await pg.locator('[data-act=f2f-consent]').first().click(); }
    await check(`scene-${sc}`, true);
    if (sc === 'invite') { await pg.click('[data-act=inv-step][data-n="1"]'); await check('scene-invite-form', full); }
  }
  await pg.evaluate(() => window.__yw.closeScene());
  await ctx.close();
}
for (const [w, h] of [[1440, 900], [1024, 768], [390, 844]]) await run(w, h, 'deepseek', true);
for (const th of ['night', 'paper']) for (const [w, h] of [[1440, 900], [390, 844]]) await run(w, h, th, w === 390);
await browser.close();
const uniq = new Map(); problems.forEach(p => { const k = p.slice(2).join(' | '); if (!uniq.has(k)) uniq.set(k, p); });
console.log(`checks: ${checks}  problems: ${problems.length} (unique ${uniq.size})  page errors: ${errors.length}`);
[...uniq.values()].slice(0, 80).forEach(p => console.log(' -', p.join(' | ')));
errors.slice(0, 20).forEach(e => console.log(' ! ', e));
process.exit(problems.length || errors.length ? 1 : 0);
