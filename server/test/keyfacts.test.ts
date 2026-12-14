import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alignKeyFacts, clauseWith, commitmentCheck, currenciesIn, extractNumbers, numberDiff, toHalfWidth, verifyKeyFact } from '../src/coordinator/keyfacts.js';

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
