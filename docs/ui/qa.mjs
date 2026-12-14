// 本地 QA 脚本：打开原型、跑一串真实交互、收集控制台错误、截图。
// 用法：node qa.mjs [steps|shots]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const req = createRequire(path.join(process.env.APPDATA, 'npm/node_modules/@playwright/mcp/node_modules/x.js'));
const { chromium } = req('playwright');
const file = pathToFileURL(path.resolve('prototype.html')).href;
const out = path.resolve('shots'); fs.mkdirSync(out, { recursive: true });
const errors = [];
const browser = await chromium.launch({ executablePath: path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1248/chrome-win64/chrome.exe') });
async function page(w, h, touch) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: !!touch });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(`[${w}] pageerror: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error') errors.push(`[${w}] console: ${m.text()}`); });
  await p.goto(file, { waitUntil: 'load' });
  await p.waitForTimeout(700);
  return p;
}
const mode = process.argv[2] || 'steps';
const shot = async (p, n) => { await p.waitForTimeout(650); await p.screenshot({ path: path.join(out, n + '.png') }); };
const step = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, String(e.message).split('\n')[0]); errors.push(name + ': ' + e.message.split('\n')[0]); } };

const d = await page(1440, 900);
await shot(d, 'desktop-01-group-kk');
await step('own mark (biz first screen)', async () => { await d.click('.row.out .mk[data-mark=kezhong]'); await shot(d, 'desktop-01b-own-mark'); await d.keyboard.press('Escape'); await d.click('[data-conv=group]'); await d.waitForTimeout(900); });
await step('mark popover', async () => { await d.click('.row .tx .mk >> nth=0'); await shot(d, 'desktop-02-explain'); await d.keyboard.press('Escape'); });
await step('orig toggle', async () => { await d.click('[data-act=orig] >> nth=0'); await d.waitForTimeout(500); await d.click('[data-act=orig] >> nth=0'); });
await step('fan', async () => { await d.click('[data-act=fan] >> nth=0'); await shot(d, 'desktop-03-fan'); await d.click('[data-act=fan] >> nth=0'); });
await step('lens lucas', async () => { await d.click('[data-lens=lucas]'); await shot(d, 'desktop-04-lucas'); });
await step('hint fill + send', async () => { await d.click('[data-act=hint-fill]'); await d.waitForTimeout(500); await d.click('#sendBtn'); await d.waitForTimeout(700); await shot(d, 'desktop-05-checking'); await d.waitForTimeout(2600); await shot(d, 'desktop-06-sent'); });
await step('lens yuki', async () => { await d.click('[data-lens=yuki]'); await d.waitForTimeout(400); });
await step('voice play + vsrc', async () => { await d.click('[data-act=play] >> nth=0'); await d.waitForTimeout(400); await d.click('[data-act=vsrc][data-v=orig] >> nth=0'); await d.waitForTimeout(300); await d.click('[data-act=play] >> nth=0'); });
await step('lens kk + dm + check', async () => { await d.click('[data-lens=kk]'); await d.click('[data-conv=dm]'); await d.waitForTimeout(900); await d.click('#sendBtn'); await d.waitForTimeout(1700); await shot(d, 'desktop-07-check'); await d.click('[data-see=asis]'); await d.click('[data-ck=use]'); await d.waitForTimeout(1300); await shot(d, 'desktop-08-dm-sent'); });
await step('ask ai', async () => { await d.click('.row.in [data-act=ask] >> nth=0'); await d.waitForTimeout(400); await d.click('[data-act=ask-q] >> nth=0'); await d.waitForTimeout(1300); await shot(d, 'desktop-09-ask'); await d.click('[data-act=fill]'); await d.waitForTimeout(500); });
await step('preview', async () => { await d.click('#eyeBtn'); await shot(d, 'desktop-10-preview'); await d.keyboard.press('Escape'); });
await step('voice record', async () => { await d.click('[data-conv=group]'); await d.waitForTimeout(500); const b = await d.$('#micBtn'); const bb = await b.boundingBox(); await d.mouse.move(bb.x + 10, bb.y + 10); await d.mouse.down(); await d.waitForTimeout(3500); await shot(d, 'desktop-11-recording'); await d.waitForTimeout(3000); await d.mouse.up(); await d.waitForTimeout(2600); await shot(d, 'desktop-12-cleaned'); await d.click('[data-tone=jimin]'); await d.click('[data-rvv=before]'); await d.waitForTimeout(300); await d.click('[data-rva=send]'); await d.waitForTimeout(2200); await shot(d, 'desktop-13-voice-sent'); });
await step('dict', async () => { await d.click('[data-ptab=dict]'); await d.waitForTimeout(500); await shot(d, 'desktop-14-dict'); await d.click('[data-act=dict-add]'); await d.fill('#dTerm', '信效度'); await d.fill('.dform textarea', '研究里测量是否可靠、有效'); await d.click('.dform .btn.pri'); await d.waitForTimeout(400); await d.click('[data-act=dict-del] >> nth=1'); await d.waitForTimeout(600); await d.click('.toast .tbtn'); await d.fill('#dictQ', 'zzz'); await d.waitForTimeout(300); await d.fill('#dictQ', ''); await d.click('[data-act=dict-lock] >> nth=0'); });
await step('members', async () => { await d.click('[data-ptab=members]'); await d.waitForTimeout(400); await d.click('[data-act=member][data-id=kk]'); await d.waitForTimeout(500); await d.click('[data-act=lvl][data-l=ko][data-v=daily]'); await shot(d, 'desktop-15-member'); });
await step('settings', async () => { await d.click('[data-ptab=settings]'); await d.waitForTimeout(400); await d.click('[data-k=fail]'); await d.fill('#ta', '测试一下网络异常'); await d.keyboard.press('Enter'); await d.waitForTimeout(3200); await shot(d, 'desktop-16-failed'); await d.click('[data-act=retry]'); await d.waitForTimeout(1600); });
await step('recall + undo', async () => { const own = await d.$$('.row.out .bubble'); await own[own.length - 1].click({ button: 'right' }); await d.waitForTimeout(300); await d.click('.menu [data-act=recall]'); await d.waitForTimeout(700); await d.click('.toast .tbtn'); await d.waitForTimeout(500); });
await step('biz conv', async () => { await d.click('[data-ptab=margin]'); await d.click('[data-lens=kk]'); await d.click('[data-conv=biz]'); await d.waitForTimeout(900); await shot(d, 'desktop-17-biz'); await d.click('.tx .mk[data-mark=moq]'); await shot(d, 'desktop-18-moq-profile'); await d.keyboard.press('Escape'); });
await step('biz check', async () => { await d.click('#sendBtn'); await d.waitForTimeout(1800); await shot(d, 'desktop-19-biz-check'); await d.click('[data-ck=use]', { force: true }); await d.waitForTimeout(900); await shot(d, 'desktop-19b-biz-need-confirm'); await d.click('[data-ck=confirm]', { timeout: 4000 }); await d.click('[data-ck=use]'); await d.waitForTimeout(1500); await shot(d, 'desktop-20-biz-sent'); });
await step('profile', async () => { await d.click('[data-ptab=members]'); await d.waitForTimeout(400); await shot(d, 'desktop-21-profile-root'); await d.click('.hero'); await d.waitForTimeout(500); await shot(d, 'desktop-22-profile-me'); await d.click('[data-act=fact-ok] >> nth=0'); await d.waitForTimeout(600); await d.click('[data-act=fact-edit] >> nth=0'); await d.fill('#fText', '复旦大学研究生，社会计算方向（跨文化沟通）'); await d.click('.fform .btn.pri'); await d.waitForTimeout(300); await d.click('[data-act=fact-add]'); await d.fill('#fText', '常用问卷星和 Python 做数据分析'); await d.click('.fform .btn.pri'); await d.waitForTimeout(300); await d.click('[data-act=fact-del] >> nth=0'); await d.waitForTimeout(700); await d.click('.toast .tbtn'); await d.waitForTimeout(400); await shot(d, 'desktop-23-profile-edited'); });
await step('lens seoyeon', async () => { await d.click('[data-lens=seoyeon]'); await d.waitForTimeout(900); await shot(d, 'desktop-24-seoyeon'); await d.click('[data-lens=kk]'); });
const must = (c, msg) => { if (!c) throw new Error(msg); };
await step('r2 biz tag describes the other side', async () => { await d.click('[data-lens=kk]'); await d.click('[data-conv=biz]'); await d.waitForTimeout(700); must((await d.textContent('#headTitle .biz-tag')) === '服装品牌采购', 'kk 看 서연 应为 服装品牌采购'); await d.click('[data-lens=seoyeon]'); await d.waitForTimeout(800); must((await d.textContent('#headTitle .biz-tag')) === '面料供应商', '서연 看 kk 应为 面料供应商'); await d.click('[data-lens=kk]'); await d.waitForTimeout(600); });
await step('r2 group: meme not up front, new-word banner is a term', async () => { await d.click('[data-conv=group]'); await d.waitForTimeout(800); const rows = await d.$$eval('.row .bubble .tx', els => els.map(e => e.textContent)); must(rows.length > 2 && !/绝绝子|yyds/.test(rows.slice(0, 3).join('')), '前三条不应有梗'); const tag = await d.textContent('.tag-dict'); must(/信效度/.test(tag) && !/绝绝子|yyds/.test(tag), '新收录横幅应为术语'); await d.click('[data-ptab=dict]'); await d.waitForTimeout(500); must(/信效度/.test(await d.textContent('.drow.fresh')), '词典新标应在术语上'); await d.click('[data-ptab=margin]'); });
await step('r2 reply read keeps every sentence', async () => { await d.evaluate(() => window.__yw.openScene('reply')); await d.waitForTimeout(700); await d.fill('#rdText', '네, 내부적으로 한번 검토해 볼게요. 결정되면 다시 연락드릴게요. 그리고 지난번 샘플은 평량이 조금 낮아서 고객 반응이 별로였습니다.'); await d.click('[data-act=rd-go]'); await d.waitForTimeout(1500); must((await d.$$('.rd-ss li')).length === 3, '应列出 3 句'); must((await d.$$('.rd-ss li.miss')).length === 1, '1 句标未接模型'); must(/평량/.test(await d.textContent('#rdOut')), '평량 应被认出'); await shot(d, 'desktop-25-reply-read'); });
await step('r2 reply write: one source, follows recipient', async () => { await d.evaluate(() => document.querySelector('[data-act=rp-mode][data-m=write]').click()); await d.waitForTimeout(500);
  await d.fill('#wrText', '好的收到'); await d.click('[data-act=wr-go]'); await d.waitForTimeout(1800); must(/알겠습니다/.test(await d.textContent('#wrOut .see-t')), '서연 会读到 应与对照一致'); must(await d.$('#wrOut [data-act=wr-copy][data-v=gen]'), '应可复制');
  await d.click('[data-act=rp-who][data-w=jimin]'); await d.fill('#wrText', '前辈，收到，辛苦了！'); await d.click('[data-act=wr-go]'); await d.waitForTimeout(1800); const o = await d.textContent('#wrOut'); must(/선배님/.test(o) && /课题组前辈/.test(o) && !/商务敬语/.test(o), '口吻应跟着 지민 变'); must((await d.textContent('#wrOut .see-h .av')) === '지', '头像应为 지'); await shot(d, 'desktop-26-reply-jimin');
  await d.fill('#wrText', '好的收到，明天我把信效度那部分发群里'); await d.click('[data-act=wr-go]'); await d.waitForTimeout(1800); must(!(await d.$('#wrOut [data-act=wr-copy]')) && await d.$('#wrOut .wr-why'), '译不全时不给复制并说明原因'); await d.click('.scn-h [data-act=scene-close]'); await d.waitForTimeout(700); });
await step('r2 f2f hints toggle shows something', async () => { await d.evaluate(() => window.__yw.openScene('f2f')); await d.waitForTimeout(700); await d.locator('[data-act=f2f-consent]').first().click(); await d.waitForTimeout(300); await d.click('.chip[data-act=f2f-hints]'); await d.waitForTimeout(500); must(await d.isVisible('#logMe .f-hint'), '打开提示后应看到提示或说明'); await d.click('.chip[data-act=f2f-hints]'); await d.click('.scn-h [data-act=scene-close]'); await d.waitForTimeout(700); });
await step('reset', async () => { await d.click('[data-ptab=settings]'); await d.waitForTimeout(300); await d.click('[data-act=reset]'); await d.waitForTimeout(400); await d.click('.modal [data-m="1"]'); await d.waitForTimeout(600); });

const m = await page(390, 844, true);
await shot(m, 'mobile-01-chat');
await step('m mark sheet', async () => { await m.click('.row .tx .mk >> nth=0'); await shot(m, 'mobile-02-sheet'); await m.click('#scrim', { position: { x: 20, y: 40 } }); await m.waitForTimeout(500); });
await step('m list', async () => { await m.click('#backBtn'); await shot(m, 'mobile-03-list'); await m.click('[data-conv=dm]'); await m.waitForTimeout(900); await shot(m, 'mobile-04-dm'); });
await step('m check', async () => { await m.click('#sendBtn'); await m.waitForTimeout(1800); await shot(m, 'mobile-05-check'); await m.click('[data-ck=edit]'); });
await step('m panel', async () => { await m.click('.panel-tog'); await shot(m, 'mobile-06-panel'); await m.click('#pClose'); await m.waitForTimeout(500); });
await step('m voice mode', async () => { await m.click('[data-conv]').catch(() => {}); await m.click('#vtBtn'); await shot(m, 'mobile-07-voice'); });
await step('m profile', async () => { await m.click('#lensMini'); await m.waitForTimeout(300); await m.click('.sheet [data-lens=kk]'); await m.waitForTimeout(500); await m.click('#headTitle'); await m.waitForTimeout(600); await shot(m, 'mobile-09-profile'); await m.click('#pClose'); await m.waitForTimeout(400); });
await step('m lens sheet', async () => { await m.click('#lensMini'); await m.waitForTimeout(400); await m.click('.sheet [data-lens=jimin]'); await m.waitForTimeout(450); const b = await m.$eval('#banner .banner-in', e => { const r = e.getBoundingClientRect(), h = document.querySelector('.chat-head').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, hb: h.bottom, lines: Math.round(e.querySelector('.bt').getBoundingClientRect().height / 18) }; }); must(b.bottom <= b.hb + 1 && b.lines <= 1, '手机切身份提示应在顶栏内、只占一行'); await shot(m, 'mobile-08-jimin'); });
console.log('\nERRORS:', errors.length); errors.forEach(e => console.log(' -', e));
await browser.close();
