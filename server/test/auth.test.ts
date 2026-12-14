import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimedUserIds, issueToken, presentedToken, tokenOk, userByToken } from '../src/auth.js';
import type { User } from '../../shared/types.js';

const user = (id: string) => ({ id, name: id, avatar: id, color: '#000', nativeLang: 'zh', region: '', levels: {}, relations: {}, createdAt: 0 }) as User;

test('AUTH_MODE=token helpers: issue, verify, look up; only a hash is stored', () => {
  const a = user('u_a');
  const b = user('u_b');
  const t = issueToken(a);
  assert.ok(t.length >= 24);
  assert.ok(a.authTokenHash && !a.authTokenHash.includes(t));
  assert.ok(tokenOk(a, t));
  assert.ok(!tokenOk(a, t + 'x'));
  assert.ok(!tokenOk(b, t), 'a user without a token accepts nothing');
  assert.ok(!tokenOk(a, undefined));
  assert.equal(userByToken([b, a], t)?.id, 'u_a');
  assert.equal(userByToken([a, b], 'nope'), undefined);
  const t2 = issueToken(a);
  assert.ok(!tokenOk(a, t) && tokenOk(a, t2), 're-issuing revokes the old token');
});

test('presentedToken / claimedUserIds read headers, query and body', () => {
  assert.equal(presentedToken({ headers: { authorization: 'Bearer abc' } }), 'abc');
  assert.equal(presentedToken({ headers: { 'x-auth-token': 'xyz' } }), 'xyz');
  assert.equal(presentedToken({ headers: {}, query: { authToken: 'q' } }), 'q');
  assert.equal(presentedToken({ headers: {}, body: { authToken: 'b' } }), 'b');
  assert.equal(presentedToken({ headers: {} }), undefined);
  assert.deepEqual(claimedUserIds({ headers: {}, query: { userId: 'u1', viewerId: 'u2' }, body: { userId: 'u1', creatorId: 'u3' } }).sort(), ['u1', 'u2', 'u3']);
  assert.deepEqual(claimedUserIds({ headers: {}, body: Buffer.from('audio') }), []);
});
