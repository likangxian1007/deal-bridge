import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alignKeyFacts, clauseWith, cnNumber, commitmentCheck, currenciesIn, extractNumbers, factsIn, numberDiff, termsIn, toHalfWidth, verifyKeyFact } from '../src/coordinator/keyfacts.js';

test('toHalfWidth converts full-width digits and punctuation', () => {
  assert.equal(toHalfWidth('１２．５元，５００个'), '12.5元,500个');
});

test('extractNumbers normalises separators, full-width digits and multipliers', () => {
  assert.deepEqual(extractNumbers('单价 ¥12.5/个，MOQ 500 个，下单后 15 天交货。'), ['12.5', '500', '15']);
  assert.deepEqual(extractNumbers('１０００ pcs / 1,000 pcs / 1’000'), ['1000']);
  assert.deepEqual(extractNumbers('总价 1,234,567.50 元'), ['1234567.5']);
  assert.deepEqual(extractNumbers('1.2万个'), ['12000']);
  assert.deepEqual(extractNumbers('5천 개, 3만원'), ['5000', '30000']);
  assert.deepEqual(extractNumbers('15k units, 5kg'), ['15000', '5']);
  assert.deepEqual(extractNumbers('12.50 vs 12.5'), ['12.5']);
  assert.deepEqual(extractNumbers('没有数字'), []);
});

test('currenciesIn detects currencies next to numbers, not stray words', () => {
  assert.ok(currenciesIn('¥12.5/个').includes('CNY'));
  assert.ok(currenciesIn('12.5위안').includes('CNY'));
  assert.deepEqual(currenciesIn('300개로 가능할까요? 원하시면'), []);
  assert.deepEqual(currenciesIn('3만원'), ['KRW']);
  assert.deepEqual(currenciesIn('$4.20 each'), ['USD']);
});

test('verifyKeyFact: numbers must survive translation', () => {
  const price = { kind: 'price' as const, value: '¥12.5/个', source: '单价 ¥12.5/个' };
  assert.equal(verifyKeyFact(price, '단가는 개당 12.5위안입니다'), true);
  assert.equal(verifyKeyFact(price, 'Unit price ¥12.5 each'), true);
  assert.equal(verifyKeyFact(price, '단가는 개당 12위안입니다'), false, 'changed number');
  assert.equal(verifyKeyFact(price, '단가는 개당 12.5달러입니다'), false, 'changed currency');
  assert.equal(verifyKeyFact(price, '단가는 개당 １２．５위안'), true, 'full-width digits');

  const qty = { kind: 'quantity' as const, value: '1000 个', source: '1,000 个' };
  assert.equal(verifyKeyFact(qty, '1000개'), true);
  assert.equal(verifyKeyFact(qty, '1,000 pieces'), true);
  assert.equal(verifyKeyFact(qty, '100 pieces'), false);
  const wan = { kind: 'quantity' as const, value: '1万 个', source: '1万个' };
  assert.equal(verifyKeyFact(wan, '10,000 pieces'), true);
  assert.equal(verifyKeyFact(wan, '1만 개'), true);

  const date = { kind: 'date' as const, value: '12月20日', source: '12 月 20 日前发货' };
  assert.equal(verifyKeyFact(date, '12월 20일 전에 발송'), true);
  assert.equal(verifyKeyFact(date, 'ship before December 20'), true);
  assert.equal(verifyKeyFact(date, 'ship before November 20'), false);
});

test('verifyKeyFact: terms and non-numeric facts', () => {
  const moq = { kind: 'term' as const, value: 'MOQ', source: 'MOQ' };
  assert.equal(verifyKeyFact(moq, 'MOQ 500개'), true);
  assert.equal(verifyKeyFact(moq, '최소 주문 수량 500개'), false);
  assert.equal(verifyKeyFact(moq, '최소 주문 수량 500개', '최소 주문 수량'), true);
  const fob = { kind: 'term' as const, value: 'FOB', source: 'fob 宁波' };
  assert.equal(verifyKeyFact(fob, 'FOB Ningbo'), true);
  const vague = { kind: 'price' as const, value: '希望下调', source: '단가도 조금만 조정' };
  assert.equal(verifyKeyFact(vague, '单价也希望稍微调整一下'), true, 'nothing to check without a target');
  assert.equal(verifyKeyFact(vague, '单价也希望稍微调整一下', '单价也希望稍微调整'), true);
  assert.equal(verifyKeyFact(vague, '数量也希望调整', '单价'), false);
});

test('alignKeyFacts matches model targets by source and verifies each', () => {
  const facts = [
    { kind: 'quantity' as const, value: '500 个', source: 'MOQ 500개' },
    { kind: 'quantity' as const, value: '300 个', source: '300개' },
  ];
  const out = alignKeyFacts(facts, 'MOQ 500 个对我们来说有点吃力。300 个可以吗？', [
    { source: '300개', target: '300 个' },
    { source: 'MOQ 500개', target: 'MOQ 500 个' },
  ]);
  assert.deepEqual(out.map((k) => [k.target, k.ok]), [['MOQ 500 个', true], ['300 个', true]]);
  const bad = alignKeyFacts(facts, 'MOQ 500 个对我们来说有点吃力。400 个可以吗？');
  assert.deepEqual(bad.map((k) => k.ok), [true, false]);
});

test('numberDiff and commitmentCheck flag numbers the rewrite adds or drops', () => {
  const draft = '亲，300 个真不行哈，这已经是最低价了，要不你再加点量？';
  const rewrite = '300 个的话我们成本压力会比较大。如果能定在 400 个，单价可以从 ¥12.5 降到 ¥12，您看可以吗？';
  assert.deepEqual(numberDiff(draft, rewrite), { added: ['400', '12.5', '12'], missing: [] });
  assert.equal(clauseWith(rewrite, '12.5'), '单价可以从 ¥12.5 降到 ¥12');

  // model already listed the offer: numbers covered, nothing duplicated
  const covered = commitmentCheck(draft, rewrite, ['400 个可以把单价从 ¥12.5 降到 ¥12']);
  assert.deepEqual(covered, { newCommitments: ['400 个可以把单价从 ¥12.5 降到 ¥12'], keyFactsChanged: [] });

  // model missed it: the server adds the clauses itself
  const missed = commitmentCheck(draft, rewrite, []);
  assert.deepEqual(missed.newCommitments, ['如果能定在 400 个', '单价可以从 ¥12.5 降到 ¥12']);

  // restating a number the sender already quoted earlier is not a new commitment
  const restated = commitmentCheck(draft, '300 个比较难，单价 ¥12.5 是按 500 个算的', [], ['12.5', '500', '15']);
  assert.deepEqual(restated, { newCommitments: [], keyFactsChanged: [] });

  // a dropped number is a changed key fact
  const dropped = commitmentCheck('单价 ¥12.5，MOQ 500 个，15 天交货', '单价 ¥12.5，MOQ 500 个，尽快交货');
  assert.deepEqual(dropped, { newCommitments: [], keyFactsChanged: ['15 天交货'] });

  // same numbers, different wording: nothing to flag
  assert.deepEqual(commitmentCheck('500 个起订', '起订量是 500 个'), { newCommitments: [], keyFactsChanged: [] });
});

test('cnNumber reads Chinese numerals', () => {
  assert.equal(cnNumber('五百'), 500);
  assert.equal(cnNumber('三百五十'), 350);
  assert.equal(cnNumber('一千二'), 1200);
  assert.equal(cnNumber('一百零五'), 105);
  assert.equal(cnNumber('十五'), 15);
  assert.equal(cnNumber('两万'), 20000);
  assert.equal(cnNumber('九'), 9);
  assert.equal(cnNumber('九五'), 95);
  assert.ok(Number.isNaN(cnNumber('起订')));
});

test('factsIn keeps units: price, quantity, percent, discount, days', () => {
  const f = (t: string) => factsIn(t).map((x) => `${x.n}${x.unit ? ' ' + x.unit : ''}`);
  assert.deepEqual(f('单价 ¥12.5/个，MOQ 500 个，下单后 15 天交货'), ['12.5 CNY', '500 pcs', '15 day']);
  assert.deepEqual(f('300개로 가능할까요? 10% 할인'), ['300 pcs', '10 pct']);
  assert.deepEqual(f('五百件起订，可以打九折'), ['500 pcs', '9 zhe']);
  // Chinese numerals without a unit stay words: 一起 / 一下 / 一个答复
  assert.deepEqual(f('我们一起看一下，给您一个答复'), []);
});

test('termsIn finds commitment terms in zh / ko / en', () => {
  assert.deepEqual(termsIn('MOQ 500 个'), ['moq']);
  assert.deepEqual(termsIn('我们可以包邮'), ['free_shipping']);
  assert.deepEqual(termsIn('배송비 무료로 해드릴게요'), ['free_shipping']);
  assert.deepEqual(termsIn('FOB Shanghai, 30% deposit'), ['fob', 'deposit']);
});

test('commitmentCheck: the live c_trade 300 / 500 MOQ case', () => {
  const earlier = ['您好！样品已经顺丰寄出，单价 ¥12.5/个，MOQ 500 个，下单后 15 天交货。'];
  const draft = '亲，300 个真不行哈，这已经是最低价了，要不你再加点量？';

  // the rewrite kk saw: restates MOQ 500 from the first message → nothing new, nothing dropped
  const restate = '박서연您好，感谢您反馈样品情况。关于 300 个，我们这边确实比较难安排，因为 MOQ 500 个是按成本和产线来定的；价格方面目前给您的已经是最低价了。如果数量能再往上加一些，我们可以再一起看看怎么配合，您看方便吗？';
  assert.deepEqual(commitmentCheck(draft, restate, [], earlier), { newCommitments: [], keyFactsChanged: [] });

  // the model left new_commitments empty but the rewrite meets her halfway at 400 → flagged by the server
  const halfway = '300 个确实做不了，不过如果您能做到 400 个，我们可以按 400 个起订安排，您看可以吗？';
  const r1 = commitmentCheck(draft, halfway, [], earlier);
  assert.deepEqual(r1.newCommitments, ['不过如果您能做到 400 个']);
  assert.deepEqual(r1.keyFactsChanged, []);

  // without the earlier quote, MOQ 500 in the rewrite is itself new (the draft never said it)
  const r2 = commitmentCheck(draft, restate, []);
  assert.deepEqual(r2.newCommitments, ['因为 MOQ 500 个是按成本和产线来定的']);

  // the rewrite turns 300 个 into 300 箱: the draft's quantity changed
  const r3 = commitmentCheck(draft, '300 箱确实比较难安排，您看能不能再加一些？', [], earlier);
  assert.deepEqual(r3.keyFactsChanged, ['300 个真不行哈']);
  assert.ok(r3.newCommitments.includes('300 箱确实比较难安排'));
});

test('commitmentCheck: new terms are commitments, merged and deduped with the model list', () => {
  const draft = '300 个真不行，要不你再加点量？';
  const rewrite = '300 个确实比较难，如果加到 500 个，我们可以包邮，并且给您打九五折';
  const r = commitmentCheck(draft, rewrite, ['加到 500 个可以包邮'], []);
  // 500 and 包邮 are covered by the model's line (not repeated); 九五折 is added by the server
  assert.deepEqual(r, { newCommitments: ['加到 500 个可以包邮', '并且给您打九五折'], keyFactsChanged: [] });

  // a percent discount the draft never mentioned
  const p = commitmentCheck('价格就是这个了', '价格方面我们可以再让 5%，您看可以吗', [], []);
  assert.deepEqual(p.newCommitments, ['价格方面我们可以再让 5%']);

  // a promise the sender already made earlier is a restatement
  const q = commitmentCheck('那就这样定了', '那就按之前说的，包邮发货', [], ['这批我们包邮']);
  assert.deepEqual(q, { newCommitments: [], keyFactsChanged: [] });

  // a dropped term is a changed key fact
  const d = commitmentCheck('FOB 上海，单价 ¥12.5', '单价 ¥12.5', [], []);
  assert.deepEqual(d.keyFactsChanged, ['FOB 上海']);
});

test('commitmentCheck: dates and quantities in Korean rewrites keep their units', () => {
  const draft = '下单后 15 天交货，MOQ 500 个';
  assert.deepEqual(commitmentCheck(draft, '下单后 15 天交货，MOQ 500 个起', [], []), { newCommitments: [], keyFactsChanged: [] });
  const r = commitmentCheck(draft, '下单后 10 天交货，MOQ 500 个', [], []);
  assert.deepEqual(r, { newCommitments: ['下单后 10 天交货'], keyFactsChanged: ['下单后 15 天交货'] });
});
