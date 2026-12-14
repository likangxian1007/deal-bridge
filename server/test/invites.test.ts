import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  InviteError,
  findInvite,
  guestInputError,
  guestKeyOk,
  invitePreview,
  inviteState,
  inviteValid,
  joinViaInvite,
  makeGuest,
  makeInvite,
  revokeInvite,
} from '../src/invites.js';
import { publicUser, withoutSecret } from '../src/hub.js';
import { capConfidence, contextLevelOf, disclaimerFor, sheetSpan, verifySheetItem } from '../src/coordinator/external.js';
import type { Conversation, Message, User } from '../../shared/types.js';

const user = (id: string, nativeLang = 'zh'): User => ({
  id,
  name: id,
  avatar: id.slice(0, 1),
  color: '#000',
  nativeLang,
  region: '',
  levels: {},
  relations: {},
  createdAt: 0,
});

const conv = (over: Partial<Conversation> = {}): Conversation => ({
  id: 'c_x',
  kind: 'group',
  title: 'Test',
  memberIds: ['u_a', 'u_b'],
  createdAt: 0,
  glossary: [],
  settings: { precheck: true, discloseAiRewrite: true, autoCollectGlossary: true, condition: 'B' },
  ...over,
});

test('invite validity: fresh, revoked, expired', () => {
  const inv = makeInvite('u_a', { now: 1000 });
  assert.equal(inv.uses, 0);
  assert.ok(inv.token.length >= 16, 'token is long enough to be unguessable');
  assert.notEqual(makeInvite('u_a').token, makeInvite('u_a').token);
  assert.equal(inviteState(inv, 2000), 'valid');
  assert.equal(inviteValid(inv, 10 ** 13), true, 'no expiry by default');

  const ttl = makeInvite('u_a', { now: 1000, ttlMs: 500 });
  assert.equal(inviteState(ttl, 1499), 'valid');
  assert.equal(inviteState(ttl, 1500), 'expired');

  const c = conv({ invites: [inv] });
  assert.equal(revokeInvite(c, 'nope'), null);
  const r = revokeInvite(c, inv.token, 3000)!;
  assert.equal(r.revokedAt, 3000);
  assert.equal(inviteState(inv), 'revoked');
  revokeInvite(c, inv.token, 9999);
  assert.equal(inv.revokedAt, 3000, 'revoking twice keeps the first time');
});

test('findInvite locates the conversation of a token', () => {
  const a = makeInvite('u_a');
  const b = makeInvite('u_b');
  const c1 = conv({ id: 'c1', invites: [a] });
  const c2 = conv({ id: 'c2', invites: [b] });
  assert.equal(findInvite([c1, c2], b.token)?.conv.id, 'c2');
  assert.equal(findInvite([c1, c2], 'missing'), null);
  assert.equal(findInvite([c1, c2], ''), null);
});

test('invite preview exposes names and languages only, never messages', () => {
  const inv = makeInvite('u_a');
  const c = conv({ invites: [inv] });
  const p = invitePreview(c, inv, [user('u_a', 'zh'), user('u_b', 'ko'), user('u_c', 'zh')]);
  assert.equal(p.valid, true);
  assert.deepEqual(p.languages, ['zh', 'ko']);
  assert.deepEqual(Object.keys(p.members[0]).sort(), ['avatar', 'color', 'id', 'name', 'nativeLang', 'region']);
  assert.equal(JSON.stringify(p).includes('glossary'), false);
  revokeInvite(c, inv.token);
  assert.deepEqual([invitePreview(c, inv, []).valid, invitePreview(c, inv, []).state], [false, 'revoked']);
});

test('guest join: validation, identity, membership, uses', () => {
  assert.equal(guestInputError({ nativeLang: 'ko' }), 'name required');
  assert.match(guestInputError({ name: 'x', nativeLang: 'Korean' })!, /nativeLang/);
  assert.equal(guestInputError({ name: '민수', nativeLang: 'ko' }), null);

  const { user: g, guestKey } = makeGuest({ name: '  김민수  ', nativeLang: 'ko', levels: { zh: 'beginner', ko: 'fluent', en: 'bogus' }, region: '서울' });
  assert.equal(g.guest, true);
  assert.equal(g.name, '김민수');
  assert.equal(g.avatar, '김민');
  assert.deepEqual(g.levels, { zh: 'beginner' }, 'native language and unknown levels are dropped');
  assert.equal(g.guestKey, guestKey);
  assert.ok(guestKey.length >= 24);

  const inv = makeInvite('u_a');
  const c = conv({ kind: 'dm', invites: [inv] });
  assert.deepEqual(joinViaInvite(c, inv, g), { alreadyMember: false });
  assert.deepEqual(c.memberIds, ['u_a', 'u_b', g.id]);
  assert.equal(c.kind, 'group', 'a dm with a third member becomes a group');
  assert.equal(inv.uses, 1);
  assert.deepEqual(joinViaInvite(c, inv, g), { alreadyMember: true });
  assert.equal(inv.uses, 1, 'joining again does not count');

  // an existing user can join too
  joinViaInvite(c, inv, user('u_existing'));
  assert.equal(inv.uses, 2);

  revokeInvite(c, inv.token);
  assert.throws(() => joinViaInvite(c, inv, user('u_late')), (e: unknown) => e instanceof InviteError && e.state === 'revoked');
  assert.ok(!c.memberIds.includes('u_late'));

  const expired = makeInvite('u_a', { now: 0, ttlMs: 1 });
  assert.throws(() => joinViaInvite(conv({ invites: [expired] }), expired, user('u_z')), /invite_expired/);
});

test('guest key: checked for guests only, never leaked by publicUser', () => {
  const { user: g, guestKey } = makeGuest({ name: 'g', nativeLang: 'en' });
  assert.equal(guestKeyOk(g, guestKey), true);
  assert.equal(guestKeyOk(g, 'wrong'), false);
  assert.equal(guestKeyOk(g, undefined), true, 'no key presented: demo-level, allowed');
  assert.equal(guestKeyOk(user('u_a'), 'anything'), true, 'non-guests are not checked');
  assert.equal(publicUser(g, g.id).guestKey, undefined);
  assert.equal(publicUser(g, 'u_other').guestKey, undefined);
  assert.equal(withoutSecret(g).guest, true);
  assert.equal(g.guestKey, guestKey, 'stripping does not mutate the stored user');
});

test('external interpret: context level and confidence cap', () => {
  assert.equal(contextLevelOf({}), 'none');
  assert.equal(contextLevelOf({ context: 'ok' }), 'none', 'a 2-char note is not context');
  assert.equal(contextLevelOf({ profile: true }), 'some');
  assert.equal(contextLevelOf({ context: '第三次谈价了' }), 'some');
  assert.equal(contextLevelOf({ context: '第三次谈价了', history: [1, 2] }), 'rich');
  assert.equal(capConfidence('high', 'none'), 'medium');
  assert.equal(capConfidence('low', 'none'), 'low');
  assert.equal(capConfidence('high', 'some'), 'high');
});

test('confirm sheet: items are verified against the original and every language', () => {
  const orig = '您好！样品已经顺丰寄出，单价 ¥12.5/个，MOQ 500 个，下单后 15 天交货。';
  const langs = ['zh', 'ko'];
  const price = { kind: 'price' as const, value: '¥12.5/个', source: '单价 ¥12.5/个', values: { zh: '¥12.5/个', ko: '개당 12.5위안' } };
  assert.deepEqual(verifySheetItem(price, orig, langs), { ok: true });
  assert.equal(verifySheetItem({ ...price, value: '¥12/个', source: '单价 ¥12/个' }, orig, langs).ok, false, 'number not in the original');
  assert.match(verifySheetItem({ ...price, values: { zh: '¥12.5/个', ko: '개당 12위안' } }, orig, langs).problem!, /韩语/);
  assert.equal(verifySheetItem({ ...price, values: { zh: '¥12.5/个', ko: '개당 12.5달러' } }, orig, langs).ok, false, 'currency changed');
  assert.equal(verifySheetItem(price, undefined, langs).ok, false, 'unknown source message');
  const duty = { kind: 'duty' as const, value: '卖方已顺丰寄出样品', source: '样品已经顺丰寄出', values: { ko: '판매자가 샘플 발송 완료' } };
  assert.deepEqual(verifySheetItem(duty, orig, langs), { ok: true });
  const qty = { kind: 'quantity' as const, value: '300 个', source: '300개로 가능할까요', values: {} };
  assert.equal(verifySheetItem(qty, orig, langs).ok, false, 'cited the wrong message');
  assert.ok(disclaimerFor(['zh', 'ko', 'fr']).fr.includes('not a contract'));
});

test('confirm sheet span: defaults and explicit bounds', () => {
  const msgs = Array.from({ length: 50 }, (_, i) => ({ id: `m${i}`, authorId: 'u_a' }) as Message);
  const def = sheetSpan(msgs) as Message[];
  assert.equal(def.length, 40);
  assert.equal(def[39].id, 'm49');
  const mid = sheetSpan(msgs, 'm3', 'm5') as Message[];
  assert.deepEqual(mid.map((m) => m.id), ['m3', 'm4', 'm5']);
  assert.deepEqual(sheetSpan(msgs, 'm5', 'm3'), { error: 'fromMessageId is after toMessageId' });
  assert.deepEqual(sheetSpan(msgs, 'zz'), { error: 'fromMessageId not found' });
});

test('hasStrayHan flags Chinese words leaking into Korean / English translations only', async () => {
  const { hasStrayHan } = await import('../src/coordinator/external.js');
  assert.equal(hasStrayHan('300개는 저희 쪽에서确实 어렵습니다', 'ko'), true);
  assert.equal(hasStrayHan('300개는 저희 쪽에서 정말 어렵습니다', 'ko'), false);
  assert.equal(hasStrayHan('确实很难', 'zh'), false);
  assert.equal(hasStrayHan('検討します', 'ja'), false);
});
