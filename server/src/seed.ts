// Demo data (docs/design.md §3): a Fudan × Seoul joint project group and a one-to-one chat.
// Seed messages are rendered live by 言外 on first boot, so the demo shows real model output.
import { newId, store } from './store.js';
import type { Conversation, Message, Relation, User } from '../../shared/types.js';

const rel = (kind: Relation['kind'], closeness: Relation['closeness']): Relation => ({ kind, closeness });

export function seedDemo(): Message[] {
  const now = Date.now();
  const users: User[] = [
    {
      id: 'u_kk',
      name: 'kk',
      avatar: '柯',
      color: '#E4572E',
      nativeLang: 'zh',
      region: '中国·上海',
      culture: '复旦本科生，95 后，常用网络流行语',
      levels: { en: 'fluent', ko: 'beginner' },
      relations: { u_jimin: rel('junior', 'friendly'), u_lucas: rel('peer', 'friendly'), u_yuki: rel('peer', 'friendly') },
      createdAt: now,
    },
    {
      id: 'u_jimin',
      name: '지민',
      avatar: '지',
      color: '#3D7DCA',
      nativeLang: 'ko',
      region: '韩国·首尔',
      culture: '首尔某高校研究生，交换项目里高一届，习惯用敬语',
      levels: { zh: 'daily', en: 'daily' },
      relations: { u_kk: rel('senior', 'friendly'), u_lucas: rel('senior', 'friendly'), u_yuki: rel('senior', 'friendly') },
      createdAt: now,
    },
    {
      id: 'u_lucas',
      name: 'Lucas',
      avatar: 'L',
      color: '#2A9D8F',
      nativeLang: 'en',
      region: 'USA · Austin',
      culture: 'Exchange student from Texas, direct and casual',
      levels: { zh: 'beginner' },
      relations: { u_kk: rel('peer', 'friendly'), u_jimin: rel('junior', 'friendly'), u_yuki: rel('peer', 'friendly') },
      createdAt: now,
    },
    {
      id: 'u_yuki',
      name: 'Yuki',
      avatar: 'ゆ',
      color: '#B5589E',
      nativeLang: 'ja',
      region: '日本·東京',
      culture: '東京の大学からの交換留学生。異議は婉曲に伝えるタイプ',
      levels: { en: 'fluent', zh: 'beginner' },
      relations: { u_kk: rel('peer', 'friendly'), u_jimin: rel('junior', 'friendly'), u_lucas: rel('peer', 'friendly') },
      createdAt: now,
    },
  ];
  users.forEach((u) => store.putUser(u));

  const settings = { precheck: true, discloseAiRewrite: true, autoCollectGlossary: true, condition: 'B' as const };
  const group: Conversation = {
    id: 'c_group',
    kind: 'group',
    title: '首尔×上海 联合课题组',
    memberIds: users.map((u) => u.id),
    createdAt: now,
    glossary: [
      {
        id: newId(),
        term: 'SNA',
        lang: 'en',
        kind: 'term',
        meanings: {
          zh: '社会网络分析（Social Network Analysis），本课题的主要方法',
          ko: '사회 연결망 분석 (Social Network Analysis)',
          en: 'Social Network Analysis — the main method of our project',
          ja: '社会ネットワーク分析（Social Network Analysis）',
        },
        source: 'member',
        lockedBy: 'u_lucas',
        version: 1,
        history: [],
        createdBy: 'u_lucas',
        createdAt: now,
        updatedAt: now,
      },
    ],
    settings,
  };
  const dm: Conversation = {
    id: 'c_dm_kk_jimin',
    kind: 'dm',
    title: '지민',
    memberIds: ['u_kk', 'u_jimin'],
    createdAt: now,
    glossary: [],
    settings,
  };
  store.putConversation(group);
  store.putConversation(dm);

  const scripted: [string, string, string][] = [
    ['c_group', 'u_jimin', '다들 발표 자료 준비하느라 수고하셨습니다! 내일 회의 전에 한 번 더 맞춰봐요.'],
    ['c_group', 'u_kk', '我刚看了 Lucas 做的那版 PPT，绝绝子！数据那页 yyds'],
    ['c_group', 'u_lucas', "Haha thanks!! Honestly the data page was kinda rushed, but it's not bad I guess 😅"],
    ['c_group', 'u_yuki', 'データのページ、とても良いと思います。ただ、グラフの色はちょっと検討させてください。'],
    ['c_dm_kk_jimin', 'u_jimin', 'kk씨, 오늘 발표 진짜 잘했어요! 언제 밥 한번 먹어요 ㅎㅎ'],
  ];
  const t0 = now - scripted.length * 90_000;
  return scripted.map(([convId, authorId, text], i) =>
    store.addMessage({
      id: newId(),
      convId,
      authorId,
      createdAt: t0 + i * 90_000,
      original: { text },
      sentVia: 'typed',
      renderings: {},
    }),
  );
}
