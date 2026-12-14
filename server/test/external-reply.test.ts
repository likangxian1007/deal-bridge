// 帮我回 · 写 (docs/ui/spec.md §6.1): the register follows the recipient, and the comparison / copied text all come
// from one result, so a comparison that does not match the final translation is dropped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickContrasts, replyRegister, untranslatedSpans } from '../src/coordinator/external.js';

const seoyeon = { name: '서연', persona: '首尔服装品牌 Soye 的代表，家里面料生意的客户', relation: { kind: 'junior' as const, closeness: 'formal' as const } };
const jimin = { name: '지민', persona: '课题组前辈，首尔大学传播学硕士生', relation: { kind: 'junior' as const, closeness: 'friendly' as const } };

test('replyRegister: 서연 (client) gets business 합쇼체, 지민 (senior at school) gets 해요체 + 선배님', () => {
  const b = replyRegister(seoyeon, 'ko');
  assert.equal(b.key, 'business');
  assert.match(b.label, /합쇼체/);
  assert.match(b.prompt, /합쇼체/);

  const j = replyRegister(jimin, 'ko');
  assert.equal(j.key, 'to-senior');
  assert.match(j.label, /해요체/);
  assert.match(j.label, /선배님/);
  assert.match(j.prompt, /NOT business/);
  assert.match(j.why, /后辈/);
});

test('replyRegister: ad-hoc description decides business vs polite; close peers are casual', () => {
  assert.equal(replyRegister({ name: '金社长', persona: '韩国买家，比我年长，第一次合作' }, 'ko').key, 'business');
  assert.equal(replyRegister({ name: '민수' }, 'ko', '第一次合作的客户').key, 'business', 'the background note counts too');
  assert.equal(replyRegister({ name: '민수', persona: '语言交换认识的朋友' }, 'ko').key, 'polite');
  assert.equal(replyRegister(undefined, 'ko').key, 'polite');
  assert.equal(replyRegister({ name: 'A', relation: { kind: 'peer', closeness: 'close' } }, 'ko').key, 'casual');
  assert.match(replyRegister(jimin, 'ja').label, /先輩/);
  assert.equal(replyRegister(jimin, 'en').key, 'to-senior');
});

test('pickContrasts keeps only comparisons that match the exact source and translation', () => {
  const draft = '部长，收到，马上安排';
  const tr = '부장님, 네, 알겠습니다. 바로 진행하겠습니다.';
  const got = pickContrasts(
    [
      { span: '部长', plain: '장관님', ours: '부장님' },
      { span: '收到', plain: '받았습니다', ours: '네, 알겠습니다' },
      { span: '收到', plain: 'dup', ours: '알겠습니다' },
      { span: '马上安排', plain: '즉시 배치', ours: '곧바로 처리하겠습니다' }, // not in the translation: dropped
      { span: '下周三', plain: 'x', ours: 'y' }, // not in the draft: dropped
      { span: '部长', plain: '부장님', ours: '부장님' }, // no difference
      'junk',
    ],
    draft,
    tr,
  );
  assert.deepEqual(
    got.map((c) => c.span),
    ['部长', '收到'],
  );
  assert.deepEqual(pickContrasts(null, draft, tr), []);
  assert.deepEqual(pickContrasts([{ span: '部长', plain: '장관님', ours: '부장님' }], draft, ''), []);
});

test('untranslatedSpans finds Chinese left inside a Korean translation (copy is blocked)', () => {
  assert.deepEqual(untranslatedSpans('선배님, 설문 부분은 内卷 때문에 내일 보완할게요', 'ko'), ['内卷']);
  assert.deepEqual(untranslatedSpans('선배님, 내일 보완할게요', 'ko'), []);
  assert.deepEqual(untranslatedSpans('明日補います', 'ja'), []);
});
