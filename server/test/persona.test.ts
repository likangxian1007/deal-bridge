import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hotwordsFrom, isDuplicateFact, makeFact, similarity } from '../src/coordinator/persona.js';
import { publicUser } from '../src/hub.js';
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
});
