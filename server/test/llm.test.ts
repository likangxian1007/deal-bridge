import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { config } from '../src/config.js';
import { LLMError, Limiter, backoffDelay, chat, chatJSON, parseRetryAfter } from '../src/llm.js';

// ---------------------------------------------------------------- pure helpers

test('parseRetryAfter reads seconds, HTTP dates and retry-after-ms', () => {
  assert.equal(parseRetryAfter('2'), 2000);
  assert.equal(parseRetryAfter('0.5'), 500);
  const now = Date.parse('2026-01-01T00:00:00Z');
  assert.equal(parseRetryAfter('Thu, 01 Jan 2026 00:00:03 GMT', now), 3000);
  assert.equal(parseRetryAfter('Wed, 31 Dec 2025 23:00:00 GMT', now), 0, 'a date in the past means now');
  assert.equal(parseRetryAfter(null, now, '750'), 750);
  assert.equal(parseRetryAfter('soon'), undefined);
  assert.equal(parseRetryAfter(undefined), undefined);
});

test('backoffDelay: exponential, equal jitter, capped, Retry-After as a lower bound', () => {
  const o = { baseMs: 100, maxMs: 1000 };
  assert.equal(backoffDelay(0, { ...o, random: () => 0 }), 50);
  assert.equal(backoffDelay(0, { ...o, random: () => 1 }), 100);
  assert.equal(backoffDelay(1, { ...o, random: () => 1 }), 200);
  assert.equal(backoffDelay(2, { ...o, random: () => 1 }), 400);
  assert.equal(backoffDelay(10, { ...o, random: () => 1 }), 1000, 'capped at maxMs');
  for (let i = 0; i < 50; i++) {
    const d = backoffDelay(3, o);
    assert.ok(d >= 400 && d <= 800, `jitter within [exp/2, exp]: ${d}`);
  }
  assert.equal(backoffDelay(0, { ...o, retryAfterMs: 3000, random: () => 1 }), 3000, 'Retry-After wins when longer');
  assert.equal(backoffDelay(2, { ...o, retryAfterMs: 0, random: () => 1 }), 400, 'Retry-After: 0 falls back to backoff');
  assert.equal(backoffDelay(0, { ...o, retryAfterMs: 10 * 60_000, random: () => 0 }), 60_000, 'absurd Retry-After is capped');
});

test('Limiter caps concurrency, serves FIFO and drops aborted waiters', async () => {
  const lim = new Limiter(2);
  let running = 0;
  let peak = 0;
  const started: number[] = [];
  const task = (i: number) =>
    lim.run(async () => {
      started.push(i);
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 15));
      running--;
      return i;
    });
  const ctrl = new AbortController();
  const all = [task(0), task(1), task(2), lim.run(async () => 'never', ctrl.signal), task(4), task(5)];
  assert.equal(lim.running, 2);
  assert.equal(lim.waiting, 4);
  ctrl.abort(new Error('cancelled'));
  const results = await Promise.allSettled(all);
  assert.equal(peak, 2);
  assert.deepEqual(started, [0, 1, 2, 4, 5], 'FIFO, aborted waiter skipped');
  assert.equal(results[3].status, 'rejected');
  assert.equal(lim.running, 0);
  assert.equal(lim.waiting, 0);
});

// ---------------------------------------------------------------- chat() against a scripted fake endpoint

type Reply = { status?: number; headers?: Record<string, string>; body?: string; delayMs?: number };
let script: Reply[] = [];
let calls = 0;
let server: http.Server;
const saved = { ...config.llm };

const ok = (content: string): Reply => ({ body: JSON.stringify({ choices: [{ message: { content } }] }) });

before(async () => {
  server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const r = script[Math.min(calls, script.length - 1)] ?? ok('{}');
      calls++;
      setTimeout(() => {
        if (res.destroyed) return;
        res.writeHead(r.status ?? 200, { 'Content-Type': 'application/json', ...(r.headers ?? {}) });
        res.end(r.body ?? '{"error":"x"}');
      }, r.delayMs ?? 0);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  config.llm.baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  config.llm.retryBaseMs = 10;
  config.llm.retryMaxMs = 40;
  config.llm.maxRetries = 2;
  config.llm.timeoutMs = 2000;
});

after(() => {
  Object.assign(config.llm, saved);
  server.closeAllConnections();
  server.close();
});

const run = (r: Reply[]) => {
  script = r;
  calls = 0;
};

test('429 is retried after Retry-After, then succeeds', async () => {
  run([{ status: 429, headers: { 'Retry-After': '0' } }, ok('hello')]);
  assert.equal(await chat({ system: 's', user: 'u' }), 'hello');
  assert.equal(calls, 2);
});

test('5xx is retried up to LLM_MAX_RETRIES, then the error surfaces', async () => {
  run([{ status: 503 }]);
  await assert.rejects(chat({ system: 's', user: 'u' }), (e: any) => e instanceof LLMError && e.status === 503);
  assert.equal(calls, 3, '1 attempt + 2 retries');
});

test('other 4xx is not retried', async () => {
  run([{ status: 400 }]);
  await assert.rejects(chat({ system: 's', user: 'u' }), (e: any) => e.status === 400);
  assert.equal(calls, 1);
});

test('a timeout is never retried (chat and chatJSON)', async () => {
  config.llm.timeoutMs = 120;
  try {
    run([{ ...ok('{"a":1}'), delayMs: 400 }]);
    const t0 = Date.now();
    await assert.rejects(chatJSON({ system: 's', user: 'u' }), (e: any) => e instanceof LLMError && e.kind === 'timeout');
    assert.equal(calls, 1);
    assert.ok(Date.now() - t0 < 400);
  } finally {
    config.llm.timeoutMs = 2000;
  }
});

test('deadline budget: no retry when Retry-After does not fit, attempt cut at the deadline', async () => {
  run([{ status: 503, headers: { 'Retry-After': '5' } }, ok('late')]);
  let t0 = Date.now();
  await assert.rejects(chat({ system: 's', user: 'u', deadlineMs: 2000 }), (e: any) => e.status === 503);
  assert.equal(calls, 1);
  assert.ok(Date.now() - t0 < 1000, 'gave up immediately instead of waiting 5 s');

  run([{ ...ok('slow'), delayMs: 1500 }]);
  t0 = Date.now();
  await assert.rejects(chatJSON({ system: 's', user: 'u', deadlineMs: 300 }), (e: any) => e.kind === 'timeout');
  assert.ok(Date.now() - t0 < 1000, 'the per-attempt timeout shrinks to the remaining budget');
});

test('chatJSON asks again once for unparsable output', async () => {
  run([ok('sorry, no json here'), ok('{"a": 2}')]);
  assert.deepEqual(await chatJSON<{ a: number }>({ system: 's', user: 'u' }), { a: 2 });
  assert.equal(calls, 2);
});

test('an aborted call stops without retrying', async () => {
  run([{ ...ok('{}'), delayMs: 500 }]);
  const ctrl = new AbortController();
  setTimeout(() => ctrl.abort(), 50);
  await assert.rejects(chatJSON({ system: 's', user: 'u', signal: ctrl.signal }), (e: any) => e.kind === 'aborted');
  assert.equal(calls, 1);
});
