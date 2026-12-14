// Edits racing renders: the render of the pre-edit text must never land after (or over) the edited one.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { config } from '../src/config.js';

// never touch the real data/db.json: the store reads config.dataDir lazily
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'subtext-render-'));
config.dataDir = tmp;

const { resetStore, store } = await import('../src/store.js');
const { attach, broadcastMessage } = await import('../src/hub.js');
const { beginRender, cancelRender, renderGeneration, renderMessage } = await import('../src/coordinator/index.js');
import type { Message, ServerEvent, User } from '../../shared/types.js';

let server: http.Server;
let requests: { kind: string; marker: string; aborted: boolean }[] = [];

/** Fake LLM: the pre-edit text ("OLD") answers slowly, the edited text ("NEW") quickly. */
before(async () => {
  server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = JSON.parse(raw);
      const system: string = body.messages[0].content;
      const user: string = body.messages[1].content;
      // look only at the message being rendered, not at the recent-context lines
      const focus = user.includes('NEW message') ? user.slice(user.lastIndexOf('NEW message')) : user;
      const marker = focus.includes('ZZSLOW') ? 'SLOW' : focus.includes('ZZOLD') ? 'OLD' : 'NEW';
      const kind = system.startsWith('Translate the NEW chat message') ? 'quick' : system.includes('TASK: render ONE new message') ? 'full' : 'other';
      const rec = { kind, marker, aborted: false };
      requests.push(rec);
      res.on('close', () => {
        if (!res.writableFinished) rec.aborted = true;
      });
      const content =
        kind === 'quick'
          ? JSON.stringify({ u_b: `QUICK-${marker}` })
          : kind === 'full'
            ? JSON.stringify({ source_lang: 'zh', renderings: [{ recipient_id: 'u_b', text: `FULL-${marker}`, annotations: [] }], key_facts: [] })
            : `PLAIN-${marker}`;
      // SLOW: the quick pass hangs, the full rendering arrives after the user-facing deadline
      const delay =
        marker === 'SLOW' ? (kind === 'quick' ? 3000 : kind === 'full' ? 500 : 20) : marker === 'OLD' ? (kind === 'quick' ? 250 : 400) : kind === 'quick' ? 30 : 80;
      setTimeout(() => {
        if (res.destroyed) return;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content } }] }));
      }, delay);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  config.llm.baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  config.llm.timeoutMs = 5000;

  resetStore();
  const user = (id: string, lang: string): User => ({ id, name: id, avatar: id, color: '#000', nativeLang: lang, region: '', levels: {}, relations: {}, createdAt: 0, persona: [] });
  store.putUser(user('u_a', 'zh'));
  store.putUser(user('u_b', 'ko'));
  store.putConversation({
    id: 'c_t',
    kind: 'dm',
    title: 't',
    memberIds: ['u_a', 'u_b'],
    createdAt: 0,
    glossary: [],
    settings: { precheck: true, discloseAiRewrite: true, autoCollectGlossary: false, condition: 'B' },
  });
});

after(() => {
  server.closeAllConnections();
  server.close();
  setTimeout(() => fs.rmSync(tmp, { recursive: true, force: true }), 500).unref();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('beginRender supersedes the previous generation of the same message only', () => {
  const a = beginRender('m1');
  const other = beginRender('m2');
  assert.ok(a.live());
  const b = beginRender('m1');
  assert.ok(!a.live() && a.signal.aborted, 'old generation is stale and its LLM calls aborted');
  assert.ok(b.live() && other.live());
  assert.equal(renderGeneration('m1'), b.gen);
  cancelRender('m1');
  assert.ok(!b.live() && b.signal.aborted);
  cancelRender('m2');
});

test('editing a message drops the pre-edit quick pass, full rendering and their broadcasts', async () => {
  const sent: ServerEvent[] = [];
  attach('u_b', { readyState: 1, send: (d: string) => sent.push(JSON.parse(d)) } as any);
  const m: Message = { id: 'msg1', convId: 'c_t', authorId: 'u_a', createdAt: Date.now(), original: { text: '旧的消息内容 ZZOLD' }, sentVia: 'typed', renderings: {} };
  store.addMessage(m);

  const first = renderMessage(m);
  await sleep(40); // the OLD quick pass and full rendering are in flight

  // what POST /api/messages/:id/edit does
  cancelRender(m.id);
  m.versions = [{ text: m.original.text, createdAt: m.createdAt }];
  m.original = { text: '新的消息内容 ZZNEW' };
  m.renderings = {};
  broadcastMessage(m);
  const editAt = sent.length;
  const second = renderMessage(m);

  await Promise.all([first, second]);
  await sleep(600); // past every OLD response time: nothing stale may arrive late

  assert.equal(m.renderings.u_b.status, 'done');
  assert.equal(m.renderings.u_b.text, 'FULL-NEW');
  assert.ok(!m.renderings.u_b.fallback);
  const after = sent
    .slice(editAt)
    .filter((e): e is Extract<ServerEvent, { type: 'message:update' }> => e.type === 'message:update')
    .map((e) => e.message.renderings.u_b?.text)
    .filter(Boolean);
  assert.ok(after.length >= 1);
  assert.ok(after.every((t) => t!.endsWith('NEW')), `no OLD rendering broadcast after the edit: ${after.join(', ')}`);
  assert.equal(after[after.length - 1], 'FULL-NEW', 'the last broadcast carries the edited rendering');
  const old = requests.filter((r) => r.marker === 'OLD');
  assert.ok(old.length >= 2 && old.every((r) => r.aborted), `the OLD LLM calls were aborted, freeing their slots: ${JSON.stringify(requests)}`);
  assert.equal(renderGeneration(m.id), undefined, 'no render left in flight');
});

test('past RENDER_DEADLINE_MS a waiting recipient gets a literal fallback; the full rendering still replaces it', async () => {
  const saved = config.renderDeadlineMs;
  config.renderDeadlineMs = 150;
  const sent: ServerEvent[] = [];
  attach('u_b', { readyState: 1, send: (d: string) => sent.push(JSON.parse(d)) } as any);
  try {
    const m: Message = { id: 'msg3', convId: 'c_t', authorId: 'u_a', createdAt: Date.now(), original: { text: '慢 ZZSLOW' }, sentVia: 'typed', renderings: {} };
    store.addMessage(m);
    await renderMessage(m);
    const texts = sent
      .filter((e): e is Extract<ServerEvent, { type: 'message:update' }> => e.type === 'message:update' && e.message.id === 'msg3')
      .map((e) => e.message.renderings.u_b)
      .filter((r) => r?.text)
      .map((r) => `${r!.text}${r!.refining ? ' (refining)' : ''}`);
    assert.deepEqual(texts, ['PLAIN-SLOW (refining)', 'FULL-SLOW']);
    assert.ok(!m.renderings.u_b.fallback && !m.renderings.u_b.refining);
  } finally {
    config.renderDeadlineMs = saved;
  }
});

test('a retry while rendering also supersedes the first render', async () => {
  requests = [];
  const m: Message = { id: 'msg2', convId: 'c_t', authorId: 'u_a', createdAt: Date.now(), original: { text: '旧的 ZZOLD' }, sentVia: 'typed', renderings: {} };
  store.addMessage(m);
  const first = renderMessage(m);
  await sleep(20);
  m.original = { text: '新的 ZZNEW' }; // (an edit without cancelRender: renderMessage itself supersedes)
  m.renderings = {};
  await Promise.all([first, renderMessage(m)]);
  await sleep(500);
  assert.equal(m.renderings.u_b.text, 'FULL-NEW');
});
