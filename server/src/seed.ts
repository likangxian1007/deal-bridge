// Demo data (docs/design.md §3): a Fudan × Seoul joint project group, a one-to-one chat, and a
// cross-border e-commerce chat (kk sells for the family shop in Yiwu, 박서연 buys for a Seoul online shop).
// Seed messages are rendered live by 言外 on first boot, so the demo shows real model output.
import { newId, store } from './store.js';
import { makeFact } from './coordinator/persona.js';
import { makeInvite } from './invites.js';
import type { Conversation, GlossaryEntry, Message, PersonaFact, Relation, User } from '../../shared/types.js';

const rel = (kind: Relation['kind'], closeness: Relation['closeness']): Relation => ({ kind, closeness });

type FactSeed = [PersonaFact['kind'], string, PersonaFact['visibleTo']?];
const facts = (list: FactSeed[]): PersonaFact[] => list.map(([kind, text, visibleTo]) => makeFact({ kind, text, visibleTo: visibleTo ?? 'self' }));

/** Trade terms preloaded in the e-commerce chat (design §7.6). */
function tradeGlossary(now: number): GlossaryEntry[] {
  const terms: [string, string, Record<string, string>][] = [
    ['MOQ', 'en', { zh: '最小起订量（Minimum Order Quantity），一次下单的最少数量', ko: '최소 주문 수량(Minimum Order Quantity), 한 번에 주문해야 하는 최소 수량', en: 'Minimum Order Quantity — the smallest quantity accepted per order' }],
    ['FOB', 'en', { zh: '离岸价（Free On Board）：卖方负责把货装上出口港的船，之后的运费和风险由买方承担', ko: '본선인도조건(FOB): 판매자가 수출항 선박에 선적할 때까지 책임, 이후 운임·위험은 구매자 부담', en: 'Free On Board — the seller delivers the goods onto the vessel at the export port; freight and risk pass to the buyer from there' }],
    ['EXW', 'en', { zh: '工厂交货（Ex Works）：买方到卖方工厂/仓库提货，之后一切费用和风险由买方承担', ko: '공장인도조건(EXW): 구매자가 판매자의 공장·창고에서 물건을 인수하고 이후 모든 비용과 위험을 부담', en: 'Ex Works — the buyer collects the goods at the seller’s factory or warehouse and bears all later costs and risk' }],
    ['打样', 'zh', { zh: '按要求先做样品，确认后再批量生产', ko: '샘플 제작: 대량 생산 전에 요청대로 샘플을 먼저 만드는 것', en: 'Sampling — making a sample to the buyer’s spec before mass production' }],
    ['现货', 'zh', { zh: '仓库里已有、可以马上发货的货', ko: '재고품: 창고에 있어 바로 발송할 수 있는 상품', en: 'In stock — goods already in the warehouse, ready to ship' }],
    ['交期', 'zh', { zh: '交货期：从下单到交货（或发货）需要的时间', ko: '납기: 주문부터 납품(또는 출고)까지 걸리는 기간', en: 'Lead time — time from order to delivery (or shipment)' }],
    ['包邮', 'zh', { zh: '卖家承担运费', ko: '무료 배송: 판매자가 배송비를 부담', en: 'Free shipping — the seller pays the shipping cost' }],
    ['起订量', 'zh', { zh: '最小起订量，同 MOQ', ko: '최소 주문 수량, MOQ와 같은 뜻', en: 'Minimum order quantity, same as MOQ' }],
  ];
  return terms.map(([term, lang, meanings]) => ({
    id: newId(),
    term,
    lang,
    kind: 'term',
    meanings,
    source: 'ai',
    preset: true,
    version: 1,
    history: [{ version: 1, term, meanings, editedBy: 'ai', at: now }],
    createdBy: 'ai',
    createdAt: now,
    updatedAt: now,
  }));
}

/** Bump when the demo seed gains new scenarios; older dbs are backed up and reseeded on boot. */
export const SEED_VERSION = 2;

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
      culture: '复旦研究生，95 后，常用网络流行语',
      persona: facts([
        ['role', '复旦社会计算方向研究生，做跨文化沟通研究', 'contacts'],
        ['domain', '社会网络分析（SNA）、质性研究（访谈）、问卷调查', 'contacts'],
        ['term', '常用词：SNA（社会网络分析）、信效度、被试', 'contacts'],
        ['project', '兼职帮家里义乌的小商品店做跨境电商，对接韩国网店', 'self'],
        ['term', '外贸常用词：MOQ、打样、交期', 'self'],
        ['style', '爱用网络梗，私聊随意；正式场合会切换语气', 'self'],
      ]),
      levels: { en: 'fluent', ko: 'beginner' },
      relations: { u_jimin: rel('junior', 'friendly'), u_lucas: rel('peer', 'friendly'), u_yuki: rel('peer', 'friendly'), u_seoyeon: rel('peer', 'formal') },
      createdAt: now,
    },
    {
      id: 'u_jimin',
      name: '지민',
      avatar: '지',
      color: '#3D7DCA',
      nativeLang: 'ko',
      region: '韩国·首尔',
      culture: '首尔大学研究生，交换项目里高一届，习惯用敬语',
      persona: facts([
        ['role', '서울대학교 언론정보학(커뮤니케이션) 석사과정', 'contacts'],
        ['domain', '미디어 심리학', 'contacts'],
        ['style', '후배에게도 존댓말을 쓰는 편, 꼼꼼하게 일정을 챙김', 'self'],
      ]),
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
      persona: facts([
        ['role', 'Student at the UT Austin School of Information', 'contacts'],
        ['domain', 'Data visualization', 'contacts'],
        ['term', 'Often says viz, dashboard', 'contacts'],
      ]),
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
      persona: facts([
        ['role', '早稲田大学 社会学専攻', 'contacts'],
        ['domain', 'インタビュー調査（質的調査）が得意', 'contacts'],
        ['style', '話し方は慎重で、反対意見は婉曲に伝える', 'self'],
      ]),
      levels: { en: 'fluent', zh: 'beginner' },
      relations: { u_kk: rel('peer', 'friendly'), u_jimin: rel('junior', 'friendly'), u_lucas: rel('peer', 'friendly') },
      createdAt: now,
    },
    {
      id: 'u_seoyeon',
      name: '박서연',
      avatar: '서',
      color: '#D17A22',
      nativeLang: 'ko',
      region: '서울',
      culture: '서울 온라인 쇼핑몰 구매 담당. 비즈니스에서는 정중하고 완곡하게 협상하는 편',
      persona: facts([
        ['role', '서울 온라인 쇼핑몰 구매 담당(바이어)', 'contacts'],
        ['domain', '한국 시장용 생활잡화 소싱', 'contacts'],
        ['term', '자주 쓰는 말: MOQ, 단가, 샘플, 납기', 'self'],
      ]),
      levels: { zh: 'beginner', en: 'daily' },
      relations: { u_kk: rel('peer', 'formal') },
      createdAt: now,
    },
  ];
  users.forEach((u) => store.putUser(u));

  const settings = { precheck: true, discloseAiRewrite: true, autoCollectGlossary: true, condition: 'B' as const };
  const group: Conversation = {
    id: 'c_group',
    kind: 'group',
    title: '首尔×上海 联合课题组',
    memberIds: ['u_kk', 'u_jimin', 'u_lucas', 'u_yuki'],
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
    // F15: an active invite link, so the demo can show joining by link / QR right away
    invites: [makeInvite('u_kk', { now })],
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
  const trade: Conversation = {
    id: 'c_trade',
    kind: 'dm',
    title: 'kk × 박서연 · 样品与起订量',
    memberIds: ['u_kk', 'u_seoyeon'],
    createdAt: now,
    glossary: tradeGlossary(now),
    settings,
  };
  store.putConversation(group);
  store.putConversation(dm);
  store.putConversation(trade);

  const scripted: [string, string, string][] = [
    ['c_group', 'u_jimin', '다들 발표 자료 준비하느라 수고하셨습니다! 내일 회의 전에 한 번 더 맞춰봐요.'],
    ['c_group', 'u_kk', '我刚看了 Lucas 做的那版 PPT，绝绝子！数据那页 yyds'],
    ['c_group', 'u_lucas', "Haha thanks!! Honestly the data page was kinda rushed, but it's not bad I guess 😅"],
    ['c_group', 'u_yuki', 'データのページ、とても良いと思います。ただ、グラフの色はちょっと検討させてください。'],
    ['c_group', 'u_kk', '对了，访谈稿的编码我今晚弄完，SNA 那张图明天跟 Lucas 对一下 dashboard 👌'],
    ['c_dm_kk_jimin', 'u_jimin', 'kk씨, 오늘 발표 진짜 잘했어요! 언제 밥 한번 먹어요 ㅎㅎ'],
    ['c_trade', 'u_kk', '您好！样品已经顺丰寄出，单价 ¥12.5/个，MOQ 500 个，下单后 15 天交货。'],
    ['c_trade', 'u_seoyeon', '샘플 잘 받았습니다. 품질은 괜찮은데, MOQ 500개는 저희한테 좀 부담스럽네요. 300개로 가능할까요? 단가도 조금만 조정해 주시면 좋겠습니다.'],
  ];
  const t0 = now - scripted.length * 90_000;
  const msgs = scripted.map(([convId, authorId, text], i) =>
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

  // 言外's own suggestions about kk, waiting for kk to confirm (only kk sees them)
  const codingMsg = msgs[4];
  const kk = store.user('u_kk')!;
  kk.persona!.push(
    makeFact({
      kind: 'term',
      text: '常把「编码」指质性研究的 coding（给访谈材料编码），不是写程序',
      source: 'inferred',
      status: 'pending',
      visibleTo: 'self',
      fromConvId: 'c_group',
      evidenceMsgIds: [codingMsg.id],
    }),
    makeFact({
      kind: 'project',
      text: '最近在整理课题的访谈稿，并和 Lucas 一起做 SNA 可视化',
      source: 'inferred',
      status: 'pending',
      visibleTo: 'self',
      fromConvId: 'c_group',
      evidenceMsgIds: [codingMsg.id],
    }),
  );
  store.putUser(kk);
  return msgs;
}

/**
 * F15 migration for data created before invites existed: give the demo group its invite link once.
 * Only when c_group has never had any invite (a revoked one stays revoked). Returns true when it changed the store.
 */
export function ensureSeedInvite(): boolean {
  const c = store.conversation('c_group');
  if (!c || c.invites?.length) return false;
  c.invites = [makeInvite(c.memberIds.includes('u_kk') ? 'u_kk' : c.memberIds[0])];
  store.putConversation(c);
  console.log(`[seed] invite link for c_group: /join/${c.invites[0].token}`);
  return true;
}
