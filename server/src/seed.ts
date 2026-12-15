// Demo data (docs/design.md §3). kk is a Fudan graduate student who also helps the family's fabric export business in
// Yiwu (Alibaba.com store, Korean buyers) — docs/ui/spec.md §6 「kk 的统一人设」. The demo leads with what
// plain machine translation gets wrong (docs/evidence/google-translate on branch positioning/tone-profile-voice):
//   1. tone, forms of address and honorifics from the relationship (朴总 → 박 대표님, 部长 → 부장님, 收到 → 알겠습니다),
//   2. the speaker's own background and trade terms (克重 = GSM, 信保 = Trade Assurance, 链接被限流 = listing exposure cut),
//   3. voice (a spoken self-correction is cleaned before it is translated),
// plus indirect refusals (前向きに検討させていただきます / ちょっと難しいですね). Memes are a side feature, in the
// research group further down the list.
// Seed messages are rendered live by 言外 on first boot, so the demo shows real model output.
import { newId, store } from './store.js';
import { makeFact } from './coordinator/persona.js';
import { makeInvite } from './invites.js';
import type { AnnotationKind, Conversation, GlossaryEntry, Message, PersonaFact, Relation, User, VoiceInfo } from '../../shared/types.js';

const rel = (kind: Relation['kind'], closeness: Relation['closeness']): Relation => ({ kind, closeness });

type FactSeed = [PersonaFact['kind'], string, PersonaFact['visibleTo']?];
const facts = (list: FactSeed[]): PersonaFact[] => list.map(([kind, text, visibleTo]) => makeFact({ kind, text, visibleTo: visibleTo ?? 'self' }));

type TermSeed = [term: string, lang: string, meanings: Record<string, string>, extra?: { kind?: AnnotationKind; aliases?: string[] }];

/**
 * Preset glossary entries, kept in the given order: the panel lists entries newest first, so each later entry is
 * stamped a millisecond older (industry terms first, memes last).
 */
function presetGlossary(now: number, terms: TermSeed[]): GlossaryEntry[] {
  return terms.map(([term, lang, meanings, extra], i) => {
    const at = now - i;
    return {
      id: newId(),
      term,
      lang,
      kind: extra?.kind ?? 'term',
      meanings,
      source: 'ai',
      preset: true,
      version: 1,
      history: [{ version: 1, term, meanings, editedBy: 'ai', at }],
      createdBy: 'ai',
      createdAt: at,
      updatedAt: at,
      ...(extra?.aliases ? { aliases: extra.aliases } : {}),
    };
  });
}

/** Fabric and Alibaba.com terms first, then general trade terms (design §7.6). */
function tradeGlossary(now: number): GlossaryEntry[] {
  return presetGlossary(now, [
    ['克重', 'zh', { zh: '面料克重（GSM）：每平方米面料的克数，决定厚薄和手感；不是“货物重量不够”', ko: '원단 평량(GSM): 1㎡당 원단 무게(g). 두께감과 촉감을 결정하며 “물건 무게 부족”이라는 뜻이 아님', en: 'Fabric weight (GSM, grams per square metre): sets how thick the fabric feels; not “the goods are underweight”' }, { aliases: ['GSM', '평량'] }],
    ['信保', 'zh', { zh: '阿里国际站的信用保障订单（Trade Assurance）：平台担保的下单和付款方式，不是“信用保险”', ko: '알리바바닷컴 Trade Assurance(신용보장 주문): 플랫폼이 보증하는 주문·결제 방식. “신용보험”이 아님', en: 'Alibaba.com Trade Assurance: an order and payment protected by the platform — not “credit insurance”' }, { aliases: ['信用保障', 'Trade Assurance'] }],
    ['限流', 'zh', { zh: '电商平台压低某个商品页的曝光和流量；不是接口限速', ko: '플랫폼이 상품 페이지의 노출·유입을 줄이는 것. API 속도 제한이 아님', en: 'The platform cuts a listing’s exposure and traffic — not API rate-limiting' }],
    ['链接', 'zh', { zh: '电商里的“链接”指商品页（listing）', ko: '이커머스에서 말하는 “링크”는 상품 페이지(리스팅)', en: 'In e-commerce, a “link” means a product listing page' }],
    ['提单', 'zh', { zh: '海运提单（B/L）：船公司签发的货物收据和物权凭证，常凭副本付尾款', ko: '선하증권(B/L): 선사가 발행하는 화물 인수증이자 권리증권. 사본을 보고 잔금을 치르는 경우가 많음', en: 'Bill of lading (B/L): the carrier’s receipt and title document; the balance is often paid against a copy' }, { aliases: ['B/L', '提单副本'] }],
    ['MOQ', 'en', { zh: '最小起订量（Minimum Order Quantity），一次下单的最少数量', ko: '최소 주문 수량(Minimum Order Quantity), 한 번에 주문해야 하는 최소 수량', en: 'Minimum Order Quantity — the smallest quantity accepted per order' }],
    ['FOB', 'en', { zh: '离岸价（Free On Board）：卖方负责把货装上出口港的船，之后的运费和风险由买方承担', ko: '본선인도조건(FOB): 판매자가 수출항 선박에 선적할 때까지 책임, 이후 운임·위험은 구매자 부담', en: 'Free On Board — the seller delivers the goods onto the vessel at the export port; freight and risk pass to the buyer from there' }],
    ['EXW', 'en', { zh: '工厂交货（Ex Works）：买方到卖方工厂/仓库提货，之后一切费用和风险由买方承担', ko: '공장인도조건(EXW): 구매자가 판매자의 공장·창고에서 물건을 인수하고 이후 모든 비용과 위험을 부담', en: 'Ex Works — the buyer collects the goods at the seller’s factory or warehouse and bears all later costs and risk' }],
    ['打样', 'zh', { zh: '按要求先做样品，确认后再批量生产', ko: '샘플 제작: 대량 생산 전에 요청대로 샘플을 먼저 만드는 것', en: 'Sampling — making a sample to the buyer’s spec before mass production' }],
    ['现货', 'zh', { zh: '仓库里已有、可以马上发货的货', ko: '재고품: 창고에 있어 바로 발송할 수 있는 상품', en: 'In stock — goods already in the warehouse, ready to ship' }],
    ['交期', 'zh', { zh: '交货期：从下单到交货（或发货）需要的时间', ko: '납기: 주문부터 납품(또는 출고)까지 걸리는 기간', en: 'Lead time — time from order to delivery (or shipment)' }],
    ['包邮', 'zh', { zh: '卖家承担运费', ko: '무료 배송: 판매자가 배송비를 부담', en: 'Free shipping — the seller pays the shipping cost' }],
    ['起订量', 'zh', { zh: '最小起订量，同 MOQ', ko: '최소 주문 수량, MOQ와 같은 뜻', en: 'Minimum order quantity, same as MOQ' }],
  ]);
}

/** Bump when the demo seed gains new scenarios; older dbs are backed up and reseeded on boot. */
export const SEED_VERSION = 5;

export function seedDemo(): Message[] {
  const now = Date.now();
  const users: User[] = [
    {
      id: 'u_kk',
      name: 'kk',
      avatar: '柯',
      color: '#E4572E',
      nativeLang: 'zh',
      region: '中国·上海 / 义乌',
      culture: '复旦研究生，同时帮家里在义乌做面料外贸；对前辈和客户说话客气，和同辈聊天口语',
      // spec §6 order: who (复旦读研) → what (家里的面料生意) → trade terms → joint project; pending ones follow below
      persona: facts([
        ['role', '复旦研究生，同时帮家里在义乌做面料外贸', 'contacts'],
        ['project', '课余帮家里在义乌的面料外贸生意：管阿里国际站店铺，对接韩国客户', 'contacts'],
        ['domain', '服装面料：克重（GSM）、成分、门幅、色牢度、打样', 'contacts'],
        ['term', '「信保」指阿里国际站的信用保障订单（Trade Assurance）；「链接」指商品页', 'contacts'],
        ['project', '和首尔、东京的同学做联合课题（跨文化沟通）', 'contacts'],
      ]),
      levels: { en: 'fluent', ko: 'beginner' },
      relations: {
        u_seoyeon: rel('junior', 'formal'),
        u_junho: rel('junior', 'formal'),
        u_yuki: rel('peer', 'formal'),
        u_jimin: rel('junior', 'friendly'),
        u_lucas: rel('peer', 'friendly'),
      },
      createdAt: now,
    },
    {
      id: 'u_seoyeon',
      name: '박서연',
      avatar: '서',
      color: '#D17A22',
      nativeLang: 'ko',
      region: '서울',
      culture: '서울 여성의류 온라인 브랜드 대표. 비즈니스에서는 정중하고 완곡하게 협상하는 편',
      persona: facts([
        ['role', '서울 여성의류 온라인 브랜드 대표', 'contacts'],
        ['domain', '한국 시장용 의류 원단 소싱', 'contacts'],
        ['term', '자주 쓰는 말: 단가, 원단, 납기, 발주서', 'self'],
      ]),
      levels: { zh: 'beginner', en: 'daily' },
      relations: { u_kk: rel('senior', 'formal'), u_junho: rel('senior', 'friendly') },
      createdAt: now,
    },
    {
      id: 'u_junho',
      name: '이준호',
      avatar: '준',
      color: '#4F6D9A',
      nativeLang: 'ko',
      region: '서울',
      culture: '박서연 대표 회사의 구매부 부장. 일정과 품질을 꼼꼼히 챙기는 편',
      persona: facts([
        ['role', '서울 여성의류 브랜드 구매부 부장', 'contacts'],
        ['domain', '원단 발주와 품질 관리', 'contacts'],
      ]),
      levels: { en: 'daily' },
      relations: { u_kk: rel('senior', 'formal'), u_seoyeon: rel('junior', 'friendly') },
      createdAt: now,
    },
    {
      id: 'u_yuki',
      name: 'Yuki',
      avatar: 'ゆ',
      color: '#B5589E',
      nativeLang: 'ja',
      region: '日本·東京',
      culture: '東京のアパレル会社の生地バイヤー。断るときも婉曲に伝えるタイプ',
      persona: facts([
        ['role', '東京のアパレル会社で生地の仕入れを担当', 'contacts'],
        ['domain', 'レディースアパレル向けの生地調達', 'contacts'],
        ['style', '話し方は慎重で、断るときも婉曲に伝える', 'self'],
      ]),
      levels: { en: 'fluent', zh: 'beginner' },
      relations: { u_kk: rel('peer', 'formal') },
      createdAt: now,
    },
    {
      id: 'u_jimin',
      name: '지민',
      avatar: '지',
      color: '#3D7DCA',
      nativeLang: 'ko',
      region: '韩国·首尔',
      culture: '首尔大学研究生，联合课题里高一届，习惯用敬语',
      persona: facts([
        ['role', '서울대학교 언론정보학(커뮤니케이션) 석사과정', 'contacts'],
        ['domain', '미디어 심리학', 'contacts'],
        ['style', '후배에게도 존댓말을 쓰는 편, 꼼꼼하게 일정을 챙김', 'self'],
      ]),
      levels: { zh: 'daily', en: 'daily' },
      relations: { u_kk: rel('senior', 'friendly'), u_lucas: rel('senior', 'friendly') },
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
      relations: { u_kk: rel('peer', 'friendly'), u_jimin: rel('junior', 'friendly') },
      createdAt: now,
    },
  ];
  users.forEach((u) => store.putUser(u));

  const settings = { precheck: true, discloseAiRewrite: true, autoCollectGlossary: true, condition: 'B' as const };
  // kk sells linen to 박서연's brand in Seoul: price, payment, listing, fabric weight, delivery date
  const trade: Conversation = {
    id: 'c_trade',
    kind: 'dm',
    title: 'kk × 박서연 · 亚麻面料报价',
    memberIds: ['u_kk', 'u_seoyeon'],
    memberRoles: { u_kk: '面料供应商', u_seoyeon: '服装品牌采购' },
    createdAt: now,
    glossary: tradeGlossary(now),
    settings,
  };
  // the same client's purchasing manager: 部长 is 부장님 here, not a government minister
  const manager: Conversation = {
    id: 'c_trade_junho',
    kind: 'dm',
    title: 'kk × 이준호 · 色卡与交期',
    memberIds: ['u_kk', 'u_junho'],
    memberRoles: { u_kk: '面料供应商', u_junho: '品牌采购部长' },
    createdAt: now,
    glossary: [],
    settings,
  };
  // a Tokyo buyer who says no the Japanese business way
  const japan: Conversation = {
    id: 'c_trade_yuki',
    kind: 'dm',
    title: 'kk × Yuki · 雪纺面料询价',
    memberIds: ['u_kk', 'u_yuki'],
    memberRoles: { u_kk: '面料供应商', u_yuki: '东京面料买手' },
    createdAt: now,
    glossary: [],
    settings,
  };
  // side scenario: kk's research group, where the casual talk and the one meme live
  const group: Conversation = {
    id: 'c_group',
    kind: 'group',
    title: '首尔×上海 联合课题组',
    memberIds: ['u_kk', 'u_jimin', 'u_lucas'],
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
      ...presetGlossary(now - 1, [
        ['수고하셨습니다', 'ko', { zh: '韩语里对辛苦付出的客套致意，相当于“大家辛苦了”，不需要回应“不辛苦”', ko: '수고에 대한 인사', en: 'A Korean courtesy for effort, like “thanks for all the hard work”; no literal reply needed' }, { kind: 'culture' }],
        ['绝绝子', 'zh', { zh: '网络流行语，表示“太好了、绝了”', ko: '중국 인터넷 유행어로 “최고다, 대박”이라는 뜻', en: 'Chinese internet slang for “absolutely amazing”' }, { kind: 'slang' }],
      ]),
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
  store.putConversation(trade);
  store.putConversation(manager);
  store.putConversation(japan);
  store.putConversation(group);
  store.putConversation(dm);

  // 帮我回 (docs/ui/spec.md §6.1): two contacts kk talks to in KakaoTalk, so the register visibly follows the
  // recipient — 서연 (a client) gets business 합쇼체, 지민 (kk's senior in the research group) gets 해요체 + 선배님.
  store.putExternalContact({ id: 'xc_seoyeon', ownerId: 'u_kk', name: '서연', nativeLang: 'ko', relation: rel('junior', 'formal'), persona: '首尔服装品牌 Soye 的代表，家里面料生意的客户', createdAt: now });
  store.putExternalContact({ id: 'xc_jimin', ownerId: 'u_kk', name: '지민', nativeLang: 'ko', relation: rel('junior', 'friendly'), persona: '课题组前辈，首尔大学传播学硕士生', createdAt: now - 1 });

  // The conversation list is newest first, so c_trade (written last) opens first for kk and 박서연.
  const selfCorrection = '我们下周二，不对，下周三交货。';
  const scripted: [string, string, string, VoiceInfo?][] = [
    ['c_group', 'u_jimin', '다들 발표 자료 준비하느라 수고하셨습니다! 내일 회의 전에 한 번 더 맞춰봐요.'],
    ['c_group', 'u_kk', '访谈稿的编码我今晚弄完，SNA 那张图明天跟 Lucas 对一下 dashboard 👌'],
    ['c_group', 'u_kk', '对了，Lucas 做的那版 PPT 绝绝子！'],
    ['c_group', 'u_lucas', "Haha thanks!! Honestly the data page was kinda rushed, but it's not bad I guess 😅"],
    ['c_dm_kk_jimin', 'u_jimin', 'kk씨, 오늘 발표 진짜 잘했어요! 언제 밥 한번 먹어요 ㅎㅎ'],
    ['c_trade_yuki', 'u_kk', 'Yuki 您好！雪纺面料的样布已经寄出，MOQ 1000 米，单价 ¥15/米。'],
    ['c_trade_yuki', 'u_yuki', 'サンプルありがとうございます。ただ、MOQ 1000メートルはちょっと難しいですね。'],
    ['c_trade_yuki', 'u_kk', '那 800 米可以吗？单价不变。'],
    ['c_trade_yuki', 'u_yuki', 'ご提案ありがとうございます。社内で前向きに検討させていただきます。'],
    ['c_trade_junho', 'u_junho', 'kk 씨, 다음 주 월요일 바이어 미팅 전까지 컬러 스와치 카드를 받아볼 수 있을까요?'],
    ['c_trade_junho', 'u_kk', '部长，这个需求下周一给不了，最快周三。'],
    ['c_trade_junho', 'u_junho', '네, 그럼 수요일 오전까지 꼭 부탁드립니다. 받는 대로 발주 진행하겠습니다.'],
    ['c_trade_junho', 'u_kk', '收到，马上安排。'],
    // Context: on its own 「出来了没？」 is ambiguous. Google Translate (zh→ko, 2026-12-16) renders it 「너 커밍아웃했어?」
    // ("have you come out?"). The previous message says what is meant: the SGS fabric test result.
    ['c_trade_junho', 'u_junho', '참, 보내주신 원단은 지난주에 SGS에 시험 의뢰했습니다.'],
    ['c_trade_junho', 'u_kk', '出来了没？'],
    ['c_trade_junho', 'u_junho', '아직이요. 이번 주 금요일에 나온다고 해서, 나오는 대로 공유드리겠습니다.'],
    ['c_trade', 'u_seoyeon', '사장님, 보내주신 린넨 원단 샘플 잘 받았습니다. 단가를 미터당 10위안까지 맞춰주실 수 있을까요?'],
    ['c_trade', 'u_kk', '朴总，这个价格我们真的做不了，最低12块。'],
    ['c_trade', 'u_seoyeon', '알겠습니다. 그럼 12위안으로 진행하겠습니다. 결제는 어떻게 하면 될까요?'],
    ['c_trade', 'u_kk', '能不能走信保？尾款见提单副本付。'],
    ['c_trade', 'u_seoyeon', '네, 좋습니다. 그런데 요즘 사장님 상품 페이지가 알리바바 검색에 잘 안 나오던데요?'],
    ['c_trade', 'u_kk', '这个链接被限流了，不影响您下单。'],
    ['c_trade', 'u_seoyeon', '다행이네요. 그리고 샘플 원단이 생각보다 얇게 느껴졌어요.'],
    ['c_trade', 'u_kk', '您说得对，这批货克重不够，手感偏薄。'],
    ['c_trade', 'u_seoyeon', '그럼 다시 생산하면 언제 받을 수 있을까요?'],
    [
      'c_trade',
      'u_kk',
      '我们下周三交货。',
      {
        durationMs: 3400,
        rawTranscript: selfCorrection,
        cleanedText: '我们下周三交货。',
        removedSpans: [{ start: 2, end: 9, text: selfCorrection.slice(2, 9), reason: 'false-start' }],
        level: 'smooth',
      },
    ],
  ];
  const t0 = now - scripted.length * 90_000;
  const msgs = scripted.map(([convId, authorId, text, voice], i) =>
    store.addMessage({
      id: newId(),
      convId,
      authorId,
      createdAt: t0 + i * 90_000,
      original: { text },
      sentVia: voice ? 'voice' : 'typed',
      ...(voice ? { voice } : {}),
      renderings: {},
    }),
  );

  // 言外's own suggestions about kk, waiting for kk to confirm (only kk sees them)
  const byText = (s: string) => msgs.find((m) => m.original.text.includes(s))!;
  const kk = store.user('u_kk')!;
  kk.persona!.push(
    makeFact({
      kind: 'term',
      text: '说「限流」时指阿里国际站压低商品页的曝光，不是接口限速',
      source: 'inferred',
      status: 'pending',
      visibleTo: 'self',
      fromConvId: 'c_trade',
      evidenceMsgIds: [byText('限流').id],
    }),
    makeFact({
      kind: 'project',
      text: '正在和首尔一家女装品牌谈亚麻面料订单',
      source: 'inferred',
      status: 'pending',
      visibleTo: 'self',
      fromConvId: 'c_trade',
      evidenceMsgIds: [byText('朴总').id, byText('信保').id],
    }),
    makeFact({
      kind: 'term',
      text: '研究里常说：SNA、编码（质性研究的 coding）、信效度、被试',
      source: 'inferred',
      status: 'pending',
      visibleTo: 'self',
      fromConvId: 'c_group',
      evidenceMsgIds: [byText('编码').id],
    }),
    makeFact({
      kind: 'style',
      text: '对前辈和客户写得很客气，和同辈聊天很口语',
      source: 'inferred',
      status: 'pending',
      visibleTo: 'self',
      fromConvId: 'c_group',
      evidenceMsgIds: [byText('编码').id, byText('朴总').id],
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
