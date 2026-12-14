import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyFact, hotwordsFrom, isDuplicateFact, makeFact, quotesPrivate, setFactStatus, similarity } from '../src/coordinator/persona.js';
import { describeMember } from '../src/coordinator/context.js';
import { publicUser, withoutSecret } from '../src/hub.js';
import type { GlossaryEntry, User } from '../../shared/types.js';

test('isDuplicateFact catches restatements, including rejected facts and tombstones', () => {
  const existing = [
    makeFact({ kind: 'term', text: '常把「编码」指质性研究的 coding', status: 'rejected', source: 'inferred' }),
    makeFact({ kind: 'role', text: '复旦社会计算方向研究生' }),
  ];
  assert.equal(isDuplicateFact('常把"编码"指质性研究的coding', existing), true);
  assert.equal(isDuplicateFact('复旦社会计算方向研究生，做跨文化沟通', existing), true);
  assert.equal(isDuplicateFact('说「编码」时指质性研究的开放编码（给访谈稿编码），不是写程序', existing), true, 'same quoted term');
  assert.equal(isDuplicateFact('说「编码本」时指编码手册', existing), true, 'overlapping quoted term');
  assert.equal(isDuplicateFact('说「PR」时指 pull request', existing), false);
  assert.equal(isDuplicateFact('帮家里做跨境电商', existing), false);
  assert.equal(isDuplicateFact('帮家里做跨境电商', existing, ['帮家里做跨境电商。']), true);
  assert.ok(similarity('Data visualization', 'data visualisation') > 0.7);
});

test('a changed role / degree word is an update, not a duplicate (硕士生→博士生, 采购→销售)', () => {
  const ms = makeFact({ id: 'pf_ms', kind: 'role', text: '复旦社会学硕士生' });
  const buyer = makeFact({ id: 'pf_buy', kind: 'role', text: '在义乌小商品店负责采购' });
  const existing = [ms, buyer];
  assert.ok(similarity('复旦社会学硕士生', '复旦社会学博士生') >= 0.7, 'the old 0.7 threshold called this a duplicate');
  assert.equal(isDuplicateFact('复旦社会学博士生', existing), false);
  assert.deepEqual(classifyFact({ kind: 'role', text: '复旦社会学博士生' }, existing), { action: 'update', supersedes: 'pf_ms' });
  assert.deepEqual(classifyFact({ kind: 'role', text: '在义乌小商品店负责销售' }, existing), { action: 'update', supersedes: 'pf_buy' });
  assert.deepEqual(classifyFact({ kind: 'role', text: '서울대 석사과정' }, [makeFact({ id: 'k', kind: 'role', text: '서울대 박사과정' })]), {
    action: 'update',
    supersedes: 'k',
  });
  assert.deepEqual(classifyFact({ kind: 'project', text: '在韩国待了5年' }, [makeFact({ id: 'n', kind: 'project', text: '在韩国待了3年' })]), {
    action: 'update',
    supersedes: 'n',
  });
  // near-identical or contained → duplicate; another kind or an unrelated text → new
  assert.equal(classifyFact({ kind: 'role', text: '复旦社会学硕士生。' }, existing).action, 'duplicate');
  assert.equal(classifyFact({ kind: 'role', text: '复旦社会学硕士生，做跨文化沟通' }, existing).action, 'duplicate');
  assert.equal(classifyFact({ kind: 'domain', text: '复旦社会学博士生' }, existing).action, 'new');
  assert.equal(classifyFact({ kind: 'style', text: '爱用网络梗' }, existing).action, 'new');
});

test('rejected facts are never re-suggested, not even as updates', () => {
  const rejected = makeFact({ id: 'r', kind: 'role', text: '复旦社会学博士生', status: 'rejected', source: 'inferred' });
  assert.equal(classifyFact({ kind: 'role', text: '复旦社会学博士生' }, [rejected]).action, 'duplicate');
  // a change of a rejected fact does not "supersede" it: it is a plain new suggestion
  assert.deepEqual(classifyFact({ kind: 'role', text: '复旦社会学硕士生' }, [rejected]), { action: 'new' });
  assert.equal(classifyFact({ kind: 'role', text: '做销售' }, [], ['做销售']).action, 'duplicate', 'tombstones too');
});

test('confirming an update retires the old fact; rejecting it keeps the old one', () => {
  const old = makeFact({ id: 'pf_old', kind: 'role', text: '复旦社会学硕士生', visibleTo: 'contacts' });
  const upd = makeFact({ id: 'pf_new', kind: 'role', text: '复旦社会学博士生', status: 'pending', source: 'inferred', supersedes: 'pf_old' });
  const u = { id: 'u', persona: [old, upd] } as User;
  assert.deepEqual(setFactStatus(u, upd, 'confirmed'), [old]);
  assert.equal(old.status, 'rejected');
  assert.equal(old.replacedBy, 'pf_new');
  assert.equal(upd.status, 'confirmed');
  // the retired text cannot come back as a suggestion
  assert.equal(classifyFact({ kind: 'role', text: '复旦社会学硕士生' }, u.persona!).action, 'duplicate');

  const old2 = makeFact({ id: 'a', kind: 'role', text: '采购' });
  const upd2 = makeFact({ id: 'b', kind: 'role', text: '销售', status: 'pending', source: 'inferred', supersedes: 'a' });
  const u2 = { id: 'u2', persona: [old2, upd2] } as User;
  assert.deepEqual(setFactStatus(u2, upd2, 'rejected'), []);
  assert.equal(old2.status, 'confirmed');
});

test('quotesPrivate flags private persona text in model output unless the reader already saw it', () => {
  const priv = ['兼职帮家里义乌的小商品店做跨境电商，对接韩国网店', '爱用网络梗，私聊随意；正式场合会切换语气'];
  assert.ok(quotesPrivate('kk 帮家里义乌的小商品店做跨境电商，所以这里指批发', priv));
  assert.ok(!quotesPrivate('MOQ 指最小起订量，打样是寄样品', priv));
  assert.ok(!quotesPrivate('提到义乌的小商品店做跨境电商', priv, '我在义乌的小商品店做跨境电商'), 'text from the original message is allowed');
  assert.ok(!quotesPrivate('anything', []));
});

test('describeMember gives a member’s private facts to the model only when allowed', () => {
  const u = {
    id: 'u_k',
    name: 'k',
    nativeLang: 'zh',
    region: '',
    levels: {},
    relations: {},
    persona: [
      makeFact({ kind: 'role', text: 'SHAREABLE-ROLE', visibleTo: 'contacts' }),
      makeFact({ kind: 'project', text: 'PRIVATE-PROJECT', visibleTo: 'self' }),
      makeFact({ kind: 'term', text: 'PENDING-TERM', status: 'pending', source: 'inferred' }),
    ],
  } as unknown as User;
  const open = describeMember(u, [], { includePrivate: true });
  const closed = describeMember(u, [], { includePrivate: false });
  assert.ok(open.includes('PRIVATE-PROJECT') && open.includes('[private]'));
  assert.ok(!closed.includes('PRIVATE-PROJECT'));
  assert.ok(closed.includes('SHAREABLE-ROLE'));
  assert.ok(!open.includes('PENDING-TERM') && !closed.includes('PENDING-TERM'), 'pending facts never reach the model');
});

test('hotwordsFrom extracts terms from confirmed term/domain facts plus the glossary', () => {
  const facts = [
    makeFact({ kind: 'term', text: '常用词：SNA（社会网络分析）、信效度、被试' }),
    makeFact({ kind: 'term', text: '说「编码」时指质性研究的 coding' }),
    makeFact({ kind: 'domain', text: 'Data visualization' }),
    makeFact({ kind: 'term', text: 'MOQ=最小起订量', status: 'pending', source: 'inferred' }),
    makeFact({ kind: 'role', text: '复旦研究生' }),
  ];
  const glossary = [{ term: '打样', removed: false }, { term: 'gone', removed: true }] as GlossaryEntry[];
  assert.deepEqual(hotwordsFrom(facts, glossary), ['SNA', '信效度', '被试', '编码', 'Data visualization', '打样']);
});

test('publicUser hides private and unconfirmed facts from everyone but the owner', () => {
  const u: User = {
    id: 'u_a',
    name: 'a',
    avatar: 'a',
    color: '#000',
    nativeLang: 'zh',
    region: '',
    levels: {},
    relations: {},
    createdAt: 0,
    persona: [
      makeFact({ kind: 'role', text: 'shareable', visibleTo: 'contacts' }),
      makeFact({ kind: 'project', text: 'private', visibleTo: 'self' }),
      makeFact({ kind: 'term', text: 'pending', visibleTo: 'contacts', status: 'pending', source: 'inferred' }),
    ],
  };
  assert.deepEqual(publicUser(u, 'u_b').persona!.map((f) => f.text), ['shareable']);
  assert.deepEqual(publicUser(u).persona!.map((f) => f.text), ['shareable']);
  assert.equal(publicUser(u, 'u_a').persona!.length, 3);
  const withHash = { ...u, authTokenHash: 'abc', guestKey: 'k' };
  assert.equal(withoutSecret(withHash).authTokenHash, undefined);
  assert.equal(publicUser(withHash, 'u_a').authTokenHash, undefined, 'not even to the owner');
  assert.equal(publicUser(withHash, 'u_a').guestKey, undefined);
});
