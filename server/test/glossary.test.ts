import { test } from 'node:test';
import assert from 'node:assert/strict';
import { glossaryLine, markGlossaryUsed, renderGlossary, selectGlossary, termOccurs } from '../src/coordinator/glossary.js';
import type { GlossaryEntry } from '../../shared/types.js';

let n = 0;
const entry = (term: string, p: Partial<GlossaryEntry> = {}): GlossaryEntry => ({
  id: `g${++n}`,
  term,
  lang: 'zh',
  kind: 'term',
  meanings: { zh: `${term} 的意思`, en: `meaning of ${term}`, ko: `${term} 뜻` },
  source: 'ai',
  version: 1,
  history: [],
  createdBy: 'ai',
  createdAt: 1000,
  updatedAt: 1000,
  ...p,
});

test('termOccurs: CJK by substring, Latin case-insensitive on word boundaries', () => {
  assert.ok(termOccurs('编码', '访谈稿的编码我今晚弄完'));
  assert.ok(termOccurs('绝绝子', '那版 PPT，绝绝子！'));
  assert.ok(termOccurs('존댓말', '존댓말을 써야 해요'), 'Hangul with a particle attached');
  assert.ok(termOccurs('検討します', '少し検討しますね'));
  assert.ok(!termOccurs('编码本', '访谈稿的编码我今晚弄完'));

  assert.ok(termOccurs('SNA', 'the sna graph'));
  assert.ok(termOccurs('sna', 'SNA 那张图明天跟 Lucas 对一下'));
  assert.ok(termOccurs('SNA', 'SNA那张图'), 'CJK right after a Latin term is a boundary');
  assert.ok(termOccurs('SNA', '(SNA)'));
  assert.ok(!termOccurs('SNA', 'snap a photo'), 'no match inside a longer word');
  assert.ok(!termOccurs('PR', 'APR rate'));
  assert.ok(termOccurs('MOQ', 'ＭＯＱ 500 个'), 'full-width letters are NFKC-normalised');
  assert.ok(termOccurs('pull request', 'open a Pull  Request please'), 'flexible whitespace');
  assert.ok(termOccurs('C++', 'we use c++ here'));
  assert.ok(termOccurs('yyds', '数据那页yyds'));
  assert.ok(!termOccurs('', 'anything'));
});

test('selectGlossary: message matches first, then context, locked (capped), recent, under the budget', () => {
  const sna = entry('SNA', { lockedBy: 'u_lucas', aliases: ['社会网络分析'] });
  const coding = entry('编码');
  const yyds = entry('yyds', { updatedAt: 5000 });
  const moq = entry('MOQ', { preset: true });
  const fob = entry('FOB', { preset: true, updatedAt: 3000 });
  const gone = entry('绝绝子', { removed: true });
  const filler = Array.from({ length: 200 }, (_, i) => entry(`术语${i}`, { updatedAt: 2000 + i }));
  const all = [...filler, sna, coding, yyds, moq, fob, gone];

  const sel = selectGlossary(all, { text: '访谈稿的编码我今晚弄完，社会网络分析的图明天对', context: '数据那页 yyds', budget: 3000, lockedCap: 1 });
  const terms = sel.entries.map((g) => g.term);
  assert.deepEqual(terms.slice(0, 3), ['SNA', '编码', 'yyds'], 'message (locked first, via alias) then context');
  assert.equal(terms[3], 'FOB', 'one locked/preset entry (cap 1), most recently used');
  assert.ok(!terms.includes('MOQ'), 'locked beyond the cap is left out unless used');
  assert.ok(!terms.includes('绝绝子'), 'removed entries never');
  assert.equal(terms[4], '术语199', 'then the most recently used');
  assert.ok(sel.lines.join('\n').length <= 3000);
  assert.ok(sel.omitted > 0);
  assert.deepEqual([...sel.inText].sort(), [sna.id, coding.id].sort());
  assert.match(renderGlossary(sel), /more entries not shown/);
});

test('selectGlossary keeps meanings of the member languages only and skips entries that do not fit', () => {
  const big = entry('长条目', { meanings: { zh: 'x'.repeat(500) } });
  const small = entry('短');
  const sel = selectGlossary([big, small], { text: '长条目 短', budget: 120, langs: ['zh', 'ko'] });
  assert.deepEqual(sel.entries.map((g) => g.term), ['短']);
  assert.ok(!sel.lines[0].includes('meaning of'), 'en meaning dropped');
  assert.ok(sel.lines[0].includes('ko:'));
  assert.equal(renderGlossary(selectGlossary([], {})), '(empty)');
});

test('a huge glossary stays within the budget and markGlossaryUsed promotes entries', () => {
  const all = Array.from({ length: 5000 }, (_, i) => entry(`term${i}`, { updatedAt: i }));
  const sel = selectGlossary(all, { text: 'please use term42 here', budget: 3000 });
  assert.equal(sel.entries[0].term, 'term42');
  assert.ok(sel.lines.join('\n').length <= 3000);
  assert.ok(markGlossaryUsed(all, [all[7].id], 10_000));
  assert.equal(selectGlossary(all, { budget: 3000 }).entries[0].term, 'term7', 'recently used ranks first');
  assert.match(glossaryLine(entry('X', { lockedBy: 'u' })), /MUST follow/);
});
