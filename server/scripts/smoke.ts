// End-to-end smoke test against a running server with the demo seed (npm run smoke).
// Exercises: rendering, misunderstanding hints, pre-send check, private Q&A, voice polish.
import WebSocket from 'ws';

const BASE = process.env.BASE_URL || 'http://localhost:8787';
const post = async (path: string, body: unknown) => {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json() as Promise<any>;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function listen(userId: string, onEvent: (ev: any) => void): Promise<WebSocket> {
  return new Promise((resolve) => {
    const ws = new WebSocket(BASE.replace(/^http/, 'ws') + '/ws');
    ws.on('open', () => ws.send(JSON.stringify({ type: 'hello', userId })));
    ws.on('message', (d) => {
      const ev = JSON.parse(String(d));
      if (ev.type === 'ready') resolve(ws);
      onEvent(ev);
    });
  });
}

const t0 = Date.now();
const ts = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
const insights: any[] = [];

const yuki = await listen('u_yuki', (ev) => {
  if (ev.type === 'insight') insights.push(ev.insight);
});
const lucas = await listen('u_lucas', (ev) => {
  if (ev.type === 'insight') insights.push(ev.insight);
});
const kk = await listen('u_kk', (ev) => {
  if (ev.type === 'message' || ev.type === 'message:update') {
    const r = ev.message.renderings?.u_kk;
    if (ev.message.authorId === 'u_lucas' && r?.text) console.log(ts(), `[kk sees${r.refining ? ' (quick)' : ''}]`, r.text, r.annotations?.map((a: any) => `${a.kind}:${a.anchor}`).join(', '));
  }
});

console.log('--- 1. Lucas replies to Yuki (misunderstanding expected)');
lucas.send(JSON.stringify({ type: 'send', convId: 'c_group', clientId: 'x1', text: 'Sure, take your time! No rush 😊' }));
for (let i = 0; i < 40 && insights.filter((x) => x.kind === 'misunderstanding').length < 2; i++) await sleep(500);
for (const i of insights.filter((x) => x.kind === 'misunderstanding')) console.log(ts(), `[hint → ${i.userId} as ${i.role}, ${i.confidence}]`, i.answer, '\n   suggestion:', i.suggestion, '\n   preview:', i.suggestionPreview);

console.log('\n--- 2. Pre-send check: kk → 지민 (senior), blunt draft');
let t = Date.now();
const pc = await post('/api/precheck', { convId: 'c_dm_kk_jimin', userId: 'u_kk', draft: '你昨天改的那版结构不太行，太乱了，我按我的思路重新改了。' });
console.log(`(${Date.now() - t} ms)`, JSON.stringify(pc, null, 1));

console.log('\n--- 3. Pre-send check: harmless message');
t = Date.now();
console.log(`(${Date.now() - t} ms)`, JSON.stringify(await post('/api/precheck', { convId: 'c_group', userId: 'u_kk', draft: '好的，明天见！' })));

console.log('\n--- 4. Private Q&A');
const q = await post('/api/ask', { convId: 'c_dm_kk_jimin', userId: 'u_kk', question: '她说改天吃饭是真的约我吗？' });
const kk2 = await listen('u_kk', (ev) => {
  if (ev.type === 'insight' && ev.insight.id === q.id && ev.insight.status !== 'pending') console.log(ts(), '[answer]', ev.insight.answer, '| suggestion:', ev.insight.suggestion);
});
await sleep(9000);

console.log('\n--- 5. Voice polish');
t = Date.now();
console.log(
  `(${Date.now() - t} ms)`,
  JSON.stringify(
    await post('/api/voice/polish', {
      convId: 'c_group',
      userId: 'u_kk',
      raw: '嗯……那个，明天的 meeting 我们，呃，我们改到三点，不对，四点吧。然后 slides 我今晚、今晚 send 给大家。',
    }),
    null,
    1,
  ),
);

for (const ws of [yuki, lucas, kk, kk2]) ws.close();
process.exit(0);
