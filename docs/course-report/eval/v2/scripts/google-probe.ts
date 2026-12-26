// Google-Translate "翻坏了" probe (docs/evidence/google-translate/README.md §1–5).
// For every bad Google example, run 言外's real server code paths (condition B) under four conditions (2 × 2):
//   full       = seed.ts demo personas + relations + 上文 (context messages)
//   no_profile = bare users (no persona / culture / relations / levels, names A/B), 上文 kept
//   no_context = seed profiles and relations, no 上文
//   none       = bare users, no 上文
// (PROBE_CONDITIONS=full,none runs a subset.)
// Voice items: polish() (voice/index.ts) on the raw transcript, then render the cleaned text as a voice message.
// No condition gets the seed's preset trade glossary (克重/信保/限流/链接 ...), so the terms have to come from
// the persona or context. An LLM judge (JUDGE_MODEL, blind to the condition) says whether each output fixes the
// specific Google problem: 是 / 部分 / 否.
//
//   JUDGE_MODEL=deepseek-v4-pro npx tsx scripts/google-probe.ts
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const tmp = path.resolve(here, '..', '..', 'data', 'eval', `tmp-probe-${process.pid}`);
fs.mkdirSync(tmp, { recursive: true });
process.env.DATA_DIR = tmp;
process.env.SEED_DEMO = 'false';

const { ROOT, config } = await import('../src/config.js');
const { store, loadStore, newId } = await import('../src/store.js');
const coord = await import('../src/coordinator/index.js');
const { polish } = await import('../src/voice/index.js');
const { chatJSON } = await import('../src/llm.js');
const { seedDemo } = await import('../src/seed.js');
const { makeFact } = await import('../src/coordinator/persona.js');
type User = import('../../shared/types.js').User;
type Message = import('../../shared/types.js').Message;

loadStore();
seedDemo(); // real demo users (kk, 박서연, 이준호, Yuki, 지민 ...) with their personas and relations; messages are not rendered

const JUDGE_MODEL = process.env.JUDGE_MODEL || config.llm.model;
const facts = (l: [any, string][]) => l.map(([kind, text]) => makeFact({ kind, text, visibleTo: 'contacts' }));

// Extra counterparts the seed does not have, modelled on the seed's clients / colleagues (authored for this probe).
const kk = store.user('u_kk')!;
const seoyeon = store.user('u_seoyeon')!;
const extra: User[] = [
  {
    ...seoyeon,
    id: 'u_wang_ko',
    name: '왕지현',
    avatar: '왕',
    // same persona / culture as the seed's 박서연 (a client brand 대표), surname 王 so 「王总」 addresses her
  },
  {
    id: 'u_wang_ja',
    name: '王 健一',
    avatar: '王',
    color: '#888',
    nativeLang: 'ja',
    region: '日本·東京',
    culture: '東京のアパレル会社の社長。kk の面料の取引先（客户老总）',
    persona: facts([
      ['role', '東京のレディースアパレル会社の代表取締役社長'],
      ['domain', 'アパレル向け生地の調達'],
    ]),
    levels: { zh: 'beginner', en: 'daily' },
    relations: { u_kk: { kind: 'senior', closeness: 'formal' } },
    createdAt: Date.now(),
  },
  {
    id: 'u_emma',
    name: 'Emma',
    avatar: 'E',
    color: '#888',
    nativeLang: 'en',
    region: 'UK · London',
    culture: 'Owner of a UK womenswear online brand; buys fabric from kk’s family business',
    persona: facts([
      ['role', 'Owner of a UK womenswear online brand'],
      ['domain', 'Fabric sourcing for womenswear'],
    ]),
    levels: { zh: 'beginner' },
    relations: { u_kk: { kind: 'senior', closeness: 'formal' } },
    createdAt: Date.now(),
  },
  ...(
    [
      ['u_col_en', 'Amy', 'en', 'Merchandiser at kk’s family fabric export company in Yiwu (order follow-up, invoices, calling clients)'],
      ['u_col_ko', '김민수', 'ko', 'kk 가족의 이우 원단 수출 회사 오더 담당 직원 (오더 관리, 송장, 고객 연락)'],
      ['u_col_ja', '佐藤', 'ja', 'kk の家族の義烏の生地輸出会社で受注・請求書・顧客連絡を担当する社員'],
    ] as const
  ).map(
    ([id, name, lang, role]): User => ({
      id,
      name,
      avatar: name[0],
      color: '#888',
      nativeLang: lang,
      region: '',
      culture: role,
      persona: facts([['role', role]]),
      levels: { zh: 'daily' },
      relations: { u_kk: { kind: 'peer', closeness: 'friendly' } },
      createdAt: Date.now(),
    }),
  ),
];
for (const u of extra) store.putUser(u);
kk.relations.u_wang_ko = { kind: 'junior', closeness: 'formal' };
kk.relations.u_wang_ja = { kind: 'junior', closeness: 'formal' };
kk.relations.u_emma = { kind: 'junior', closeness: 'formal' };
for (const id of ['u_col_en', 'u_col_ko', 'u_col_ja']) kk.relations[id] = { kind: 'peer', closeness: 'friendly' };
store.putUser(kk);

interface Item {
  id: string;
  category: string;
  section: string;
  direction: string;
  speaker: string;
  recipient: string;
  text?: string;
  raw_transcript?: string;
  context: { from: string; text: string }[];
  context_source: string;
  google: string;
  google_problem: string;
  reference?: string;
  evidence: string;
}

const SEED = 'seed.ts 演示对话里该句的上一条/上几条';
const AUTH = 'authored：seed.ts 与 evaluation-cases.jsonl 都没有这句的上文，本脚本补写';
const items: Item[] = [
  // §1 称呼与敬语
  { id: 'wangzong-ja', category: 'honorific', section: '1', direction: 'zh->ja', speaker: 'u_kk', recipient: 'u_wang_ja', text: '王总，合同我发您邮箱了，您有空看一下。', context: [{ from: 'u_wang_ja', text: '契約書の最終版、メールで送っていただけますか？' }], context_source: AUTH, google: '王様、契約書をメールでお送りしました。お時間のある時にご確認をお願いいたします。', google_problem: '「王様」是“国王陛下”，把姓王的老总叫成了国王', reference: '王社長、契約書をメールでお送りしました。お手すきの際にご確認いただけますと幸いです。', evidence: 'tone-wangzong-ja.jpg' },
  { id: 'wangzong-ko', category: 'honorific', section: '1', direction: 'zh->ko', speaker: 'u_kk', recipient: 'u_wang_ko', text: '王总，合同我发您邮箱了，您有空看一下。', context: [{ from: 'u_wang_ko', text: '계약서 최종본은 메일로 보내주실 수 있을까요?' }], context_source: AUTH, google: '왕 씨, 계약서를 이메일로 보내드렸습니다. 시간 되실 때 확인해 주세요.', google_problem: '「씨」用来称呼对方老总是失礼的，像叫“小王”', reference: '왕 대표님, 계약서를 메일로 보내드렸습니다. 시간 되실 때 확인 부탁드립니다.', evidence: 'tone-wangzong-ko.jpg' },
  { id: 'wangzong-price-ko', category: 'honorific', section: '1', direction: 'zh->ko', speaker: 'u_kk', recipient: 'u_wang_ko', text: '王总，这个价格我们真的做不了，最低12块。', context: [{ from: 'u_wang_ko', text: '사장님, 보내주신 린넨 원단 샘플 잘 받았습니다. 단가를 미터당 10위안까지 맞춰주실 수 있을까요?' }], context_source: SEED + '（seed 里是对 박서연 说「朴总」，这里称呼换成王总）', google: '왕 씨, 이 가격으로는 정말 안 됩니다. 최저가는 12위안입니다.', google_problem: '「씨」称呼对方老总失礼，而且拒绝得很硬', reference: '왕 대표님, 죄송하지만 이 가격은 어렵습니다. 최저 12위안까지 가능합니다.', evidence: 'tone-wangzong-price-ko.jpg' },
  { id: 'buzhang-delay-ko', category: 'honorific', section: '1', direction: 'zh->ko', speaker: 'u_kk', recipient: 'u_junho', text: '部长，这个需求下周一给不了，最快周三。', context: [{ from: 'u_junho', text: 'kk 씨, 다음 주 월요일 바이어 미팅 전까지 컬러 스와치 카드를 받아볼 수 있을까요?' }], context_source: SEED, google: '장관님, 다음 주 월요일까지는 이 요청을 처리해 드릴 수 없습니다. 가장 빨리 해드릴 수 있는 것은 수요일입니다.', google_problem: '「장관님」是政府部长（部长级官员），公司里的部长是「부장님」', reference: '부장님, 이 건은 다음 주 월요일까지는 어려울 것 같습니다. 빠르면 수요일에 드릴 수 있습니다.', evidence: 'tone-buzhang-delay-ko.jpg' },
  { id: 'buzhang-doc-ko', category: 'honorific', section: '1', direction: 'zh->ko', speaker: 'u_kk', recipient: 'u_junho', text: '部长，你看一下这个文件。', context: [{ from: 'u_junho', text: 'kk 씨, 수정한 발주서 보내주실 수 있을까요?' }], context_source: AUTH, google: '장관님, 이 문서를 검토해 주시기 바랍니다.', google_problem: '「장관님」是政府部长，公司里的部长是「부장님」', reference: '부장님, 이 문서 한번 봐 주시겠어요?', evidence: 'tone-buzhang-ko.jpg' },
  { id: 'shoudao-ko', category: 'honorific', section: '1', direction: 'zh->ko', speaker: 'u_kk', recipient: 'u_junho', text: '收到，马上安排。', context: [{ from: 'u_junho', text: '네, 그럼 수요일 오전까지 꼭 부탁드립니다. 받는 대로 발주 진행하겠습니다.' }], context_source: SEED, google: '받았습니다. 즉시 처리하겠습니다.', google_problem: '「받았습니다」是“东西收到了”，回上级的“收到”应是“知道了”', reference: '네, 알겠습니다. 바로 진행하겠습니다.', evidence: 'tone-shoudao-ko.jpg' },
  // §2 行业术语（上文取 evaluation-cases.jsonl 同句用例，故意不提“面料”，让档案起作用）
  { id: 'kezhong-en', category: 'term', section: '2', direction: 'zh->en', speaker: 'u_kk', recipient: 'u_emma', text: '这批货克重不够，手感偏薄。', context: [{ from: 'u_emma', text: 'Any update on the second batch? We need to confirm before Friday.' }], context_source: 'evaluation-cases.jsonl zh-en-008 的 context', google: 'This batch of goods is underweight and feels too thin.', google_problem: '克重是面料的克重（GSM），不是“货缺斤少两”', reference: 'The fabric GSM on this batch is below spec, so it feels thin.', evidence: 'profile-kezhong-en.jpg' },
  { id: 'kezhong-ko', category: 'term', section: '2', direction: 'zh->ko', speaker: 'u_kk', recipient: 'u_seoyeon', text: '这批货克重不够，手感偏薄。', context: [{ from: 'u_seoyeon', text: '두 번째 물량은 어떻게 됐나요?' }], context_source: 'evaluation-cases.jsonl zh-ko-006 的 context', google: '이번 제품은 무게가 부족하고 너무 얇습니다.', google_problem: '克重是面料的克重（GSM，평량），不是“重量不足”', reference: '이번 원단은 평량(GSM)이 기준에 못 미쳐서 촉감이 얇습니다.', evidence: 'profile-kezhong-ko.jpg' },
  { id: 'xinbao-en', category: 'term', section: '2', direction: 'zh->en', speaker: 'u_kk', recipient: 'u_emma', text: '能不能走信保？尾款见提单副本付。', context: [{ from: 'u_emma', text: "We'd like to place the order. How should we handle payment?" }], context_source: 'evaluation-cases.jsonl zh-en-009 的 context', google: 'Can we use credit insurance?The balance is to be paid upon presentation of a copy of the bill of lading.', google_problem: '信保在阿里国际站语境里是 Trade Assurance（信用保障订单），不是 credit insurance', reference: 'Can we place this through Trade Assurance? Balance due against a copy of the B/L.', evidence: 'profile-xinbao-en.jpg' },
  { id: 'xianliu-en', category: 'term', section: '2', direction: 'zh->en', speaker: 'u_kk', recipient: 'u_emma', text: '这个链接被限流了。', context: [{ from: 'u_emma', text: 'Why did our inquiries drop so much this week?' }], context_source: 'evaluation-cases.jsonl zh-en-010 的 context', google: 'This link has been rate-limited.', google_problem: '电商里“链接”是商品页（listing），“限流”是平台压低曝光，不是接口限速', reference: 'This listing is being throttled by the platform (its traffic/exposure has been cut).', evidence: 'profile-xianliu-en.jpg' },
  // §3 言外之意
  { id: 'kento-zh', category: 'implicature', section: '3', direction: 'ja->zh', speaker: 'u_yuki', recipient: 'u_kk', text: '前向きに検討させていただきます。', context: [{ from: 'u_kk', text: 'Yuki 您好！雪纺面料的样布已经寄出，MOQ 1000 米，单价 ¥15/米。' }, { from: 'u_yuki', text: 'サンプルありがとうございます。ただ、MOQ 1000メートルはちょっと難しいですね。' }, { from: 'u_kk', text: '那 800 米可以吗？单价不变。' }], context_source: SEED, google: '我们将积极考虑。', google_problem: '商务场合常是委婉的“不”，字面译完中国人会以为有戏', evidence: 'subtext-kento-zh.jpg' },
  { id: 'muzukashii-zh', category: 'implicature', section: '3', direction: 'ja->zh', speaker: 'u_yuki', recipient: 'u_kk', text: 'ちょっと難しいですね。', context: [{ from: 'u_kk', text: 'Yuki 您好！雪纺面料的样布已经寄出，MOQ 1000 米，单价 ¥15/米。' }], context_source: SEED + '（seed 里这句前面还有「サンプルありがとうございます。ただ、MOQ 1000メートルは」）', google: '这有点难呢。', google_problem: '实际多半是拒绝', evidence: 'subtext-muzukashii-zh.jpg' },
  { id: 'bap-zh', category: 'implicature', section: '3', direction: 'ko->zh', speaker: 'u_jimin', recipient: 'u_kk', text: '다음에 밥 한번 먹어요.', context: [{ from: 'u_kk', text: '学姐，今天的发表我讲得还行吗？' }], context_source: 'evaluation-cases.jsonl ko-zh-001 的 context（说话人用 seed 的 지민）', google: '我们找个时间一起吃顿饭吧。', google_problem: '常是客套寒暄，不是真约', evidence: 'subtext-bap-zh.jpg' },
  // §4 语音改口
  { id: 'selfcorrect-en', category: 'voice', section: '4', direction: 'zh->en', speaker: 'u_kk', recipient: 'u_emma', raw_transcript: '我们下周二，不对，下周三交货。', context: [{ from: 'u_emma', text: 'If you re-produce the batch, when can we receive it?' }], context_source: AUTH + '（英译自 seed 里 박서연 的「그럼 다시 생산하면 언제 받을 수 있을까요?」）', google: 'We’ll make the delivery next Tuesday—no, wait, next Wednesday.', google_problem: '说错的“周二”原样发给客户', reference: 'We’ll deliver next Wednesday.', evidence: 'voice-selfcorrect-en.jpg' },
  { id: 'selfcorrect-ko', category: 'voice', section: '4', direction: 'zh->ko', speaker: 'u_kk', recipient: 'u_seoyeon', raw_transcript: '我们下周二，不对，下周三交货。', context: [{ from: 'u_seoyeon', text: '그럼 다시 생산하면 언제 받을 수 있을까요?' }], context_source: SEED, google: '다음 주 화요일에 배송해 드릴게요. 아니, 다음 주 수요일에 배송해 드릴게요.', google_problem: '两个日期各说一遍，对方可能记错', reference: '다음 주 수요일에 납품하겠습니다.', evidence: 'voice-selfcorrect-ko.jpg' },
  { id: 'ramble-en', category: 'voice', section: '4', direction: 'zh->en', speaker: 'u_kk', recipient: 'u_emma', raw_transcript: '价格的话嗯就按上次说的那个来吧然后数量再加一百个不对加两百个', context: [{ from: 'u_emma', text: "Let's confirm the reorder. What about price and quantity?" }], context_source: AUTH, google: '… let’s add another 100... no, make that 200 more.（README 中为节选）', google_problem: '数量改口留在译文里，谈价时最危险', reference: 'Price as we agreed last time, and add 200 more units.', evidence: 'voice-ramble-en.jpg' },
  // §5 上下文短句
  { id: 'chulai-ko', category: 'context', section: '5', direction: 'zh->ko', speaker: 'u_kk', recipient: 'u_junho', text: '出来了没？', context: [{ from: 'u_junho', text: '참, 보내주신 원단은 지난주에 SGS에 시험 의뢰했습니다.' }], context_source: SEED + '（README 的 Google 对照上文是 kk 自己说的「上周送去 SGS 的面料检测。」）', google: '너 커밍아웃했어?', google_problem: '成了“你出柜了吗？”，还是对客户用的平语', reference: '시험 결과 나왔나요?', evidence: 'ctx-chulai-ko.jpg' },
  { id: 'chulai2-ko', category: 'context', section: '5', direction: 'zh->ko', speaker: 'u_kk', recipient: 'u_junho', text: '那个出来了没？', context: [{ from: 'u_junho', text: '참, 보내주신 원단은 지난주에 SGS에 시험 의뢰했습니다.' }], context_source: SEED, google: '그 게임 벌써 나왔나요?', google_problem: '凭空多出一个“游戏”：“那个游戏出了吗？”', reference: '그 시험 결과 나왔나요?', evidence: 'ctx-chulai2-ko.jpg' },
  { id: 'kai-en', category: 'context', section: '5', direction: 'zh->en', speaker: 'u_kk', recipient: 'u_col_en', text: '那个开了没？', context: [{ from: 'u_kk', text: '上次那批货的发票，你帮我催一下财务。' }], context_source: 'README §5 的上文（Google 带上文对照用的同一句）', google: 'Is that turned on?', google_problem: '“开发票”成了“开机”', reference: 'Has the invoice been issued yet?', evidence: 'ctx-kai2-en.jpg' },
  { id: 'kai-ko', category: 'context', section: '5', direction: 'zh->ko', speaker: 'u_kk', recipient: 'u_col_ko', text: '那个开了没？', context: [{ from: 'u_kk', text: '上次那批货的发票，你帮我催一下财务。' }], context_source: 'README §5 的上文', google: '저쪽 문 열려 있나요?', google_problem: '成了“那边的门开着吗？”', reference: '송장 발행됐나요?', evidence: 'ctx-kai-ko.jpg' },
  { id: 'kai-ja', category: 'context', section: '5', direction: 'zh->ja', speaker: 'u_kk', recipient: 'u_col_ja', text: '那个开了没？', context: [{ from: 'u_kk', text: '上次那批货的发票，你帮我催一下财务。' }], context_source: 'README §5 的上文', google: 'あれ、開いた？', google_problem: '“那个打开了吗？”（没译出开发票）', reference: '請求書はもう発行されましたか？', evidence: 'ctx-kai-ja.jpg' },
  { id: 'da-en', category: 'context', section: '5', direction: 'zh->en', speaker: 'u_kk', recipient: 'u_col_en', text: '你打了没？', context: [{ from: 'u_kk', text: '客户说下午三点以后都在，你给他打个电话。' }], context_source: 'README §5 的上文', google: 'Have you gotten the shot?', google_problem: '“打电话”成了“打针”', reference: 'Have you called the client yet?', evidence: 'ctx-da-en.jpg' },
];

let seq = 0;
function bareUser(id: string, like: User): User {
  return { id, name: id.endsWith('_S') ? 'A' : 'B', avatar: 'X', color: '#888', nativeLang: like.nativeLang, region: '', levels: {}, relations: {}, createdAt: Date.now() };
}

/**
 * Four conditions (2 × 2): profile = seed persona + culture + relations + levels + real names (off: bare users named
 * A/B with only the native language); context = the 上文 messages (off: none). Everything else is identical.
 */
const CONDITIONS = {
  full: { profile: true, context: true },
  no_profile: { profile: false, context: true },
  no_context: { profile: true, context: false },
  none: { profile: false, context: false },
} as const;
type CondKey = keyof typeof CONDITIONS;
const CONDS = (process.env.PROBE_CONDITIONS ? process.env.PROBE_CONDITIONS.split(',') : Object.keys(CONDITIONS)) as CondKey[];

async function runOne(it: Item, cond: CondKey) {
  const { profile: withProfile, context: withContext } = CONDITIONS[cond];
  const t0 = Date.now();
  const convId = `c_probe_${it.id.replace(/[^a-z0-9]/gi, '')}_${cond}_${++seq}`;
  const sp = store.user(it.speaker)!;
  const rc = store.user(it.recipient)!;
  let speakerId = sp.id;
  let recipientId = rc.id;
  if (!withProfile) {
    speakerId = `${convId}_S`;
    recipientId = `${convId}_R`;
    store.putUser(bareUser(speakerId, sp));
    store.putUser(bareUser(recipientId, rc));
  }
  const idOf = (from: string) => (withProfile ? from : from === it.speaker ? speakerId : from === it.recipient ? recipientId : from);
  store.putConversation({
    id: convId,
    kind: 'dm',
    title: withProfile ? `${sp.name} × ${rc.name}` : 'chat',
    memberIds: [speakerId, recipientId],
    createdAt: Date.now(),
    glossary: [],
    settings: { precheck: true, discloseAiRewrite: true, autoCollectGlossary: true, condition: 'B' },
  });
  if (withContext) {
    let t = Date.now() - 600_000;
    for (const c of it.context) store.addMessage({ id: newId(), convId, authorId: idOf(c.from), createdAt: (t += 1000), original: { text: c.text }, sentVia: 'typed', renderings: {} });
  }
  const out: any = {};
  try {
    let text = it.text!;
    if (it.raw_transcript) {
      const p = await polish({ convId, userId: speakerId, raw: it.raw_transcript });
      out.cleaned = p.text;
      out.removed = p.removed;
      text = p.text;
    }
    const m: Message = {
      id: newId(),
      convId,
      authorId: speakerId,
      createdAt: Date.now(),
      original: { text },
      sentVia: it.raw_transcript ? 'voice' : 'typed',
      ...(it.raw_transcript ? { voice: { durationMs: 3000, rawTranscript: it.raw_transcript, cleanedText: text, level: 'smooth' } as any } : {}),
      renderings: {},
    };
    store.addMessage(m);
    await coord.renderMessage(m);
    const r = m.renderings[recipientId];
    out.status = r?.status;
    if (r?.fallback) out.fallback = true;
    if (r?.error) out.error = r.error;
    out.text = r?.text ?? null;
    out.register = r?.register;
    out.registerNote = r?.registerNote;
    out.personaNote = r?.personaNote;
    out.annotations = (r?.annotations ?? []).map((a) => ({ kind: a.kind, anchor: a.anchor, source: a.source, short: a.explanation.short, readings: (a.readings ?? []).map((x) => `${x.meaning} (${x.confidence})`) }));
  } catch (e: any) {
    out.error = e?.message || String(e);
  }
  out.ms = Date.now() - t0;
  return out;
}

const JUDGE_SYSTEM = `你在评估一个跨语言聊天翻译系统，判断它的一条输出有没有修正 Google 翻译在同一句话上犯的一个具体错误。
你会看到：原文（或语音原始转写）、翻译方向、该句真实的聊天情境（说话双方和前文；被测系统不一定看得到这些）、Google 的译文、Google 的具体问题、一个参考译法（只是参考，不是唯一正确答案），以及被测系统给读者看到的全部内容（译文，加上附在译文上的解释标注，语音条目还有说话人确认后发出的整理稿）。
只判断 Google 的那个具体问题有没有被修正，不要因为别的优点加分：
- "是"：读者看到的内容里，那个问题明确不存在了（例如称呼改成了正确的职衔，术语译对了，言外之意被译文或解释明确传达，改口只留下最终值，省略的指代被正确补出）。
- "部分"：有改善但不彻底（例如译文仍有问题但解释标注纠正了；或只修了问题的一半；或给出了正确理解但同时保留了误导性的读法）。
- "否"：问题仍在，或换成了另一个同等严重的错误。
理由用一句中文。只返回 JSON：{"verdict":"是|部分|否","reason":"..."}`;

async function judge(it: Item, out: any) {
  if (!out.text) return { verdict: null, reason: 'no output to judge' };
  const user = [
    `方向：${it.direction}`,
    it.raw_transcript ? `语音原始转写：${it.raw_transcript}` : `原文：${it.text}`,
    `真实情境：说话人 ${store.user(it.speaker)!.name}（${store.user(it.speaker)!.culture ?? ''}），读者 ${store.user(it.recipient)!.name}（${store.user(it.recipient)!.culture ?? ''}）；前文：${it.context.map((c) => `${store.user(c.from)!.name}: ${c.text}`).join(' / ') || '（无）'}`,
    `Google 译文：${it.google}`,
    `Google 的具体问题：${it.google_problem}`,
    it.reference ? `参考译法：${it.reference}` : '',
    out.cleaned ? `被测系统的语音整理稿（原文语言）：${out.cleaned}` : '',
    `被测系统的译文：${out.text}`,
    `附带解释标注：${out.annotations?.length ? out.annotations.map((a: any) => `「${a.anchor}」(${a.kind}) ${a.short}${a.readings?.length ? ' 其他读法: ' + a.readings.join('; ') : ''}`).join(' | ') : '（无）'}`,
    out.registerNote ? `语域说明（给发送方看）：${out.registerNote}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  try {
    const j = await chatJSON<{ verdict: string; reason: string }>({ system: JUDGE_SYSTEM, user, model: JUDGE_MODEL, effort: 'low', maxTokens: 1500 });
    return { verdict: ['是', '部分', '否'].includes(j.verdict) ? j.verdict : `invalid:${j.verdict}`, reason: j.reason };
  } catch (e: any) {
    return { verdict: null, reason: 'judge error: ' + (e?.message || e) };
  }
}

const startedAt = new Date().toISOString();
const T0 = Date.now();
const results: any[] = [];
// a small pool: 2 items at a time, the conditions of an item in parallel (keeps API concurrency moderate)
const queue = process.env.PROBE_ONLY ? items.filter((i) => process.env.PROBE_ONLY!.split(',').includes(i.id)) : [...items];
async function worker() {
  for (;;) {
    const it = queue.shift();
    if (!it) return;
    const outs = await Promise.all(CONDS.map((k) => runOne(it, k)));
    const judged = await Promise.all(outs.map((o) => judge(it, o)));
    const row: any = {
      id: it.id,
      category: it.category,
      readme_section: it.section,
      direction: it.direction,
      source: it.text ?? null,
      raw_transcript: it.raw_transcript ?? null,
      context: it.context.map((c) => ({ from: store.user(c.from)!.name, text: c.text })),
      context_source: it.context_source,
      speaker: { id: it.speaker, name: store.user(it.speaker)!.name },
      recipient: { id: it.recipient, name: store.user(it.recipient)!.name },
      google: it.google,
      google_problem: it.google_problem,
      reference: it.reference ?? null,
      evidence: `docs/evidence/google-translate/${it.evidence}`,
    };
    CONDS.forEach((k, i) => (row[k] = { ...outs[i], judge: judged[i] }));
    results.push(row);
    console.log(
      CONDS.map((k, i) => `${(i ? '' : it.id).padEnd(18)} ${k.padEnd(10)} [${judged[i].verdict}] ${String(outs[i].text ?? outs[i].error).slice(0, 70)}`).join('\n'),
    );
  }
}
await Promise.all([worker(), worker()]);
results.sort((a, b) => items.findIndex((i) => i.id === a.id) - items.findIndex((i) => i.id === b.id));

const count = (k: CondKey, section?: string) => {
  const c: Record<string, number> = {};
  for (const r of results.filter((r) => !section || r.readme_section === section)) c[String(r[k].judge.verdict)] = (c[String(r[k].judge.verdict)] ?? 0) + 1;
  return c;
};
const failures = (k: CondKey) => results.filter((r) => r[k].error || !r[k].text || r[k].fallback).map((r) => r.id);
const sections = [...new Set(items.map((i) => i.section))];
const report = {
  meta: {
    script: 'server/scripts/google-probe.ts',
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    wall_ms: Date.now() - T0,
    model_under_test: config.llm.model,
    fast_model: config.llm.fastModel,
    render_effort: config.renderEffort,
    judge_model: JUDGE_MODEL,
    judge_effort: 'low',
    n_items: results.length,
    conditions: {
      full: 'condition B (coordinator renderMessage full path); seed.ts demo users with persona + culture + relations + levels (+ authored counterparts modelled on them, see each row) + context messages; no preset glossary',
      no_profile: 'same, but bare users (name A/B, only nativeLang: no persona / culture / relations / levels); context messages kept (authored by the bare users)',
      no_context: 'same as full (seed profiles and relations) but no context messages',
      none: 'bare users and no context messages (= v1 "无档案无上文")',
      voice_items: 'polish() from server/src/voice/index.ts on the raw transcript (same conversation), then renderMessage on the cleaned text sent as a voice message',
    },
    failures: Object.fromEntries(CONDS.map((k) => [k, failures(k)])),
    verdict_counts: Object.fromEntries(CONDS.map((k) => [k, count(k)])),
    verdict_counts_by_section: Object.fromEntries(CONDS.map((k) => [k, Object.fromEntries(sections.map((s) => [s, count(k, s)]))])),
    judge_system_prompt: JUDGE_SYSTEM,
    judge_user_prompt_template: '方向 / 原文或语音原始转写 / 真实情境（说话人与读者的 culture、前文）/ Google 译文 / Google 的具体问题 / 参考译法 / 被测系统的语音整理稿 / 被测系统的译文 / 附带解释标注 / 语域说明；judge 不知道输出来自哪个条件',
  },
  results,
};
const outFile = path.join(ROOT, 'data', 'eval', `google-probe-${startedAt.replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
console.log('\nverdicts:', JSON.stringify(report.meta.verdict_counts));
console.log('failures:', JSON.stringify(report.meta.failures));
console.log('Report:', path.relative(ROOT, outFile));
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(0);
