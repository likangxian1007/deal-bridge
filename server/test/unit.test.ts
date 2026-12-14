import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guessLang } from '../src/coordinator/lang.js';
import { parseJSON } from '../src/llm.js';
import { locateRemoved } from '../src/voice/index.js';

test('guessLang picks the dominant script', () => {
  assert.equal(guessLang('我刚看了 Lucas 做的那版 PPT，绝绝子！数据那页 yyds'), 'zh');
  assert.equal(guessLang('다들 발표 자료 준비하느라 수고하셨습니다!'), 'ko');
  assert.equal(guessLang('グラフの色はちょっと検討させてください。'), 'ja');
  assert.equal(guessLang("Haha thanks!! it's not bad I guess 😅"), 'en');
});

test('parseJSON tolerates fences and prose', () => {
  assert.deepEqual(parseJSON<{ a: number }>('Sure:\n```json\n{"a": 1}\n```'), { a: 1 });
  assert.deepEqual(parseJSON<{ a: number }>('noise {"a": 2} trailing'), { a: 2 });
});

test('locateRemoved maps removed fragments to raw offsets in order', () => {
  const raw = '嗯……那个，明天的 meeting 我们，呃，我们改到三点，不对，四点吧。';
  const spans = locateRemoved(raw, [
    { text: '嗯', reason: 'filler' },
    { text: '那个', reason: 'filler' },
    { text: '呃', reason: 'filler' },
    { text: '三点，不对，', reason: 'false-start' },
    { text: 'not present', reason: 'other' },
  ]);
  assert.equal(spans.length, 4);
  for (const s of spans) assert.equal(raw.slice(s.start, s.end), s.text);
  assert.ok(spans.every((s, i) => i === 0 || s.start >= spans[i - 1].start));
});
