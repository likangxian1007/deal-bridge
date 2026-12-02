/* 离线演示数据：没有 API 密钥时也能完整体验“听懂 → 回复 → 复盘”流程。
 * 场景（虚构）：卖家“我”在做 LED 护眼台灯外贸，买家 Jake 是一家小型线上零售商的采购，习惯发随意的语音消息。
 * 注意：这里的“普通直译”是为演示对比而写的示意文本；正式评测时请使用真实翻译软件的输出（见 eval/）。
 */
window.DB = window.DB || {};

DB.DEMO_PROFILE = { name: "Jake", business: "线上家居小店采购，采购 LED 台灯", style: "随意、爱用口语和缩写，经常发语音", notes: "第一次合作" };
DB.DEMO_ME = { level: "能看懂邮件，口语一般，俚语基本听不懂", product: "LED 护眼台灯，样品价 3.8 美金/个", pref: "不想显得太卑微，也不想太生硬" };

DB.DEMO_INBOUND = [
  { id: "m1", voice: true, dur: 21, text: "Hey man, hope you're doing good! So I checked out your samples, they're legit, no cap. But real talk, your price is kinda steep. Can you give me a ballpark if I bump the order up to like 2k units? I'm not trying to lowball you, just need some wiggle room on my end." },
  { id: "m2", voice: true, dur: 14, text: "Gotcha. 3.2 works if you can throw in the custom logo for free. Also can you get it out the door before the 15th? Need it ASAP, Black Friday restock is killing me lol." },
  { id: "m3", voice: false, text: "Ok that's a bummer about the logo. Tell you what, let's split the difference, I'll eat half the setup fee. Shoot me the PI and I'll wire the 30% deposit tmrw. Just don't ghost me on the tracking number 😂" },
  { id: "m4", voice: false, text: "Your competitor quoted me 2.8 FOB Shenzhen, just saying. Ball's in your court." },
  { id: "m5", voice: true, dur: 17, text: "The last batch was a bit of a mixed bag, some units were DOA. Not a dealbreaker but we gotta sort it out before the next PO." },
  { id: "m6", voice: true, dur: 9, text: "Cheers mate, that's spot on. Bit gutted the shipping's gone up though, any chance you can sort us a better rate?" }
];

DB.DEMO_BIZ = {
  products: "LED 护眼台灯 DL-200：5 档调光、3 种色温、USB-C 充电、CE/FCC 认证；可定制 logo（需开模，模具费 300 美元）",
  pricing: "500 件 3.8 美元；1000 件 3.5 美元；2000 件 3.2 美元（FOB 深圳）",
  floor: 3.1, minLead: 12, moq: "500 件",
  terms: "FOB 深圳；T/T 30% 定金，70% 发货前付清",
  policies: "到货坏件（DOA）凭照片/视频补发；样品 1 件免费，运费到付"
};

DB.DEMO_OUTBOUND = [
  { id: "o1", text: "嗯那个，谢谢你喜欢我们的样品哈，就是，价格的话，如果两千个的话，嗯，我最低可以给到三块二美金一个，这个已经是很低了，然后交期的话大概是两周左右。" },
  { id: "o2", text: "logo这个免费的话确实做不了，因为开模要钱，但是我可以，就是，模具费给你打个对折，然后呃，12月12号之前肯定能发货。" },
  { id: "o3", text: "好的没问题，形式发票我今天就发你，收到定金之后马上安排生产，然后物流单号我一定第一时间发你，放心。" }
];

(function () {
  const U = {
    m1: {
      clean: "Hey man, hope you're doing good! I checked out your samples, they're legit, no cap. But real talk, your price is kind of steep. Can you give me a ballpark if I bump the order up to around 2k units? I'm not trying to lowball you, I just need some wiggle room on my end.",
      meaning: "对方看过样品，真心觉得质量很好，但认为单价偏高。他想知道：如果订单加到大约 2000 件，你大概能给什么价格。他强调自己不是故意压价，只是需要一些利润空间。",
      subtext: "这是一个积极的砍价信号：先夸产品再谈价格，说明他有合作意向。“2k units” 是在用更大的订单量换折扣，他期待的是一个“大概区间”，而不是正式报价。",
      tone: { formality: "随意", mood: "积极、友好", urgency: 2, note: "“Hey man”“no cap”“real talk” 都是朋友式口语，没有不满情绪" },
      slang: [
        { term: "legit", literal: "合法的", meaning: "真的很不错、靠谱", register: "随意", tip: "这是夸奖，不是在讨论合法性" },
        { term: "no cap", literal: "没有帽子", meaning: "不骗你、说真的", register: "随意", tip: "年轻人常用，回复时不必模仿" },
        { term: "real talk", literal: "真实的谈话", meaning: "说正经的 / 说实话", register: "随意", tip: "后面通常跟着真正要谈的事（这里是价格）" },
        { term: "steep", literal: "陡峭的", meaning: "（价格）偏高", register: "中性", tip: "可回应价格依据，或给出量价阶梯" },
        { term: "ballpark", literal: "棒球场", meaning: "大概的数字/价格区间", register: "中性", tip: "可以给区间，并说明正式报价以 PI 为准" },
        { term: "bump up", literal: "撞上去", meaning: "增加（订单量）", register: "随意", tip: "" },
        { term: "lowball", literal: "低球", meaning: "故意出极低的价格压价", register: "中性", tip: "他在主动表明自己不是恶意压价" },
        { term: "wiggle room", literal: "扭动的空间", meaning: "（价格上的）回旋余地、利润空间", register: "随意", tip: "" }
      ],
      trade_terms: [],
      numbers: [{ text: "2k units", meaning: "数量：约 2000 件（“like” 表示大概）" }],
      asks: ["报一个 2000 件左右时的大概单价"],
      clarify: [{ en: "Just to confirm, are you thinking 2,000 units in one shipment, or spread across a few orders?", zh: "确认一下：2000 件是一次发货，还是分几批下单？", why: "一次性和分批的成本不同，影响报价" }],
      confidence: "高"
    },
    m2: {
      clean: "Got it. 3.2 works if you can throw in the custom logo for free. Also, can you ship it before the 15th? I need it ASAP, the Black Friday restock is killing me, lol.",
      meaning: "对方接受 3.2 的单价，但有条件：定制 logo 要免费送。另外他希望 15 号之前发货，因为黑五补货压力很大，非常着急。",
      subtext: "“3.2 works if…” 是有条件的接受：如果你不同意免费 logo，价格可能还要再谈。他用 “lol” 缓和语气，但交期确实是他的硬需求。",
      tone: { formality: "随意", mood: "着急但友好", urgency: 4, note: "ASAP、killing me 显示时间压力大；lol 用来缓和语气" },
      slang: [
        { term: "Gotcha", literal: "抓到你了", meaning: "明白了、收到", register: "随意", tip: "不是“抓住你”的意思" },
        { term: "throw in", literal: "扔进去", meaning: "额外免费附送", register: "随意", tip: "这是在要赠品/免费服务" },
        { term: "out the door", literal: "出门", meaning: "发货、出货", register: "随意", tip: "注意区分发货日和到货日" },
        { term: "killing me", literal: "要杀死我", meaning: "让我压力很大、快忙死了", register: "随意", tip: "夸张说法，不是负面情绪针对你" },
        { term: "lol", literal: "大声笑", meaning: "哈哈（缓和语气）", register: "随意", tip: "" }
      ],
      trade_terms: [{ term: "restock", meaning: "补货" }, { term: "Black Friday", meaning: "黑色星期五，欧美年底大促" }],
      numbers: [{ text: "3.2", meaning: "单价 3.2（币种沿用此前的美元报价，建议确认）" }, { text: "the 15th", meaning: "日期：15 号（未说明月份，大概率指本月）" }],
      asks: ["免费做定制 logo", "15 号前发货"],
      clarify: [{ en: "When you say before the 15th, do you mean shipped out from our side, or arriving at your warehouse?", zh: "你说的 15 号前，是指我们这边发出，还是到你仓库？", why: "“out the door” 一般指发货，但最好确认，避免交期纠纷" }],
      confidence: "高"
    },
    m3: {
      clean: "OK, that's a bummer about the logo. Tell you what, let's split the difference: I'll cover half of the setup fee. Send me the PI and I'll wire the 30% deposit tomorrow. Just don't ghost me on the tracking number 😂",
      meaning: "对方对 logo 不能免费有点失望，但提出折中：开模费他承担一半。他让你把形式发票发过去，明天就电汇 30% 定金。最后半开玩笑地提醒你：发货后别不回消息，记得给物流单号。",
      subtext: "成交信号非常明确（主动提出付定金）。“split the difference / eat half” 是在接受你的对折方案。最后一句是玩笑，但也透露出他担心发货后失联。",
      tone: { formality: "随意", mood: "略有失望但积极推进", urgency: 3, note: "bummer 表示小失望；tell you what 引出折中方案；😂 表示玩笑" },
      slang: [
        { term: "bummer", literal: "游手好闲的人", meaning: "真可惜、有点扫兴", register: "随意", tip: "情绪很轻，不必过度道歉" },
        { term: "Tell you what", literal: "告诉你什么", meaning: "这样吧（引出提议）", register: "随意", tip: "" },
        { term: "split the difference", literal: "分割差异", meaning: "各让一步、折中", register: "中性", tip: "" },
        { term: "eat (the fee)", literal: "吃掉费用", meaning: "自己承担（费用）", register: "随意", tip: "“I'll eat half” = 我承担一半" },
        { term: "shoot me", literal: "射我", meaning: "发给我", register: "随意", tip: "“Shoot me the PI” = 把形式发票发我" },
        { term: "ghost", literal: "鬼", meaning: "突然不回消息、玩消失", register: "随意", tip: "回复时可以主动承诺发货后及时同步单号" },
        { term: "tmrw", literal: "（无法识别）", meaning: "tomorrow，明天", register: "随意", tip: "" }
      ],
      trade_terms: [{ term: "PI (Proforma Invoice)", meaning: "形式发票，确认价格条款并据此付款" }, { term: "wire", meaning: "电汇（T/T）" }, { term: "deposit", meaning: "定金" }, { term: "setup fee", meaning: "开模费/打样设置费" }, { term: "tracking number", meaning: "物流单号" }],
      numbers: [{ text: "30% deposit", meaning: "定金比例 30%" }, { text: "half the setup fee", meaning: "开模费的一半（具体金额未提）" }],
      asks: ["发送形式发票（PI）", "发货后提供物流单号"],
      clarify: [{ en: "Great! Should I put the setup fee as a separate line on the PI, at 50% of the full amount?", zh: "好的！开模费要不要在 PI 上单独列一行，按全额的 50% 计？", why: "把口头约定落到书面，避免之后对“一半”理解不同" }],
      confidence: "高"
    },
    m4: {
      clean: "Your competitor quoted me 2.8 FOB Shenzhen, just saying. The ball's in your court.",
      meaning: "对方说另一家供应商给他报了深圳港 FOB 2.8 的价格，暗示你的价格没有优势，现在轮到你表态。",
      subtext: "典型的比价施压。“just saying” 假装随口一提，实际是让你降价。注意他没有说对方的产品规格、起订量是否和你相同。",
      tone: { formality: "随意", mood: "中性偏施压", urgency: 3, note: "just saying、ball's in your court 是把决定权推给你" },
      slang: [
        { term: "just saying", literal: "只是说说", meaning: "随口一提（其实意有所指）", register: "随意", tip: "不要被带节奏，先问清可比条件" },
        { term: "ball's in your court", literal: "球在你的场地", meaning: "该你表态了 / 决定权在你", register: "中性", tip: "" }
      ],
      trade_terms: [{ term: "FOB Shenzhen", meaning: "深圳港船上交货价：卖家负责把货装上船，之后的运费保险由买家承担" }],
      numbers: [{ text: "2.8", meaning: "竞争对手单价 2.8（未写币种，按上下文应为美元，建议确认）" }],
      asks: ["回应竞争对手的价格"],
      clarify: [{ en: "Thanks for sharing. Is that quote for the same specs, like the 5-level dimming and the CE certificate?", zh: "谢谢告知。那个报价的规格一样吗？比如五档调光和 CE 认证？", why: "比价前先确认可比性，避免被不同规格的低价压价" }],
      confidence: "中"
    },
    m5: {
      clean: "The last batch was a bit of a mixed bag. Some units were DOA. It's not a dealbreaker, but we have to sort it out before the next PO.",
      meaning: "上一批货质量参差不齐，有些到货时就是坏的。这还不至于让他终止合作，但下一张采购订单之前必须把问题解决。",
      subtext: "他仍想继续合作，但这是一个需要认真对待的质量投诉。下一单能不能下，取决于你的处理方案（补发、赔偿或改进）。",
      tone: { formality: "随意", mood: "不满但克制", urgency: 3, note: "not a dealbreaker 表示还有余地；gotta sort it out 表示必须解决" },
      slang: [
        { term: "mixed bag", literal: "混合的袋子", meaning: "好坏参半、质量不稳定", register: "中性", tip: "" },
        { term: "DOA (dead on arrival)", literal: "到达时死亡", meaning: "到货即损坏/无法使用", register: "中性", tip: "这是电商常用缩写，不要按字面理解" },
        { term: "dealbreaker", literal: "交易破坏者", meaning: "导致交易告吹的关键问题", register: "中性", tip: "" },
        { term: "gotta", literal: "得到", meaning: "必须（got to）", register: "随意", tip: "" },
        { term: "sort it out", literal: "把它分类", meaning: "解决、处理好", register: "随意", tip: "" }
      ],
      trade_terms: [{ term: "PO (Purchase Order)", meaning: "采购订单" }, { term: "batch", meaning: "批次" }],
      numbers: [],
      asks: ["在下一张采购订单前解决坏件问题"],
      clarify: [{ en: "Sorry to hear that. Could you tell me how many units were DOA and send a few photos or videos?", zh: "很抱歉。能告诉我坏了多少件，并发几张照片或视频吗？", why: "需要数量和证据，才能决定补发还是赔偿" }],
      confidence: "高"
    },
    m6: {
      clean: "Cheers, mate, that's spot on. A bit gutted that the shipping has gone up, though. Any chance you can get us a better rate?",
      meaning: "谢谢，你说的完全正确。不过运费涨了让他有点郁闷，问你能不能帮忙争取一个更低的运费。",
      subtext: "对你之前的说明是认可的，真正的诉求是运费。语气友好，属于礼貌请求而不是投诉。",
      tone: { formality: "随意", mood: "友好、略失望", urgency: 2, note: "Cheers mate 是友好的口头语；gutted 表示失望" },
      slang: [
        { term: "Cheers", literal: "干杯", meaning: "谢谢", register: "随意", tip: "在这里不是“干杯”" },
        { term: "mate", literal: "配偶", meaning: "伙计、朋友（友好称呼）", register: "随意", tip: "" },
        { term: "spot on", literal: "在点上", meaning: "完全正确、非常准确", register: "随意", tip: "" },
        { term: "gutted", literal: "被掏空内脏的", meaning: "很失望、很沮丧", register: "随意", tip: "直译会非常吓人，实际只是情绪表达" },
        { term: "sort us", literal: "把我们分类", meaning: "帮我们搞定/安排", register: "随意", tip: "" }
      ],
      trade_terms: [{ term: "rate", meaning: "（运费）费率" }],
      numbers: [],
      asks: ["争取更低的运费"],
      clarify: [{ en: "Sure, I'll check with a few forwarders. Are you okay with sea freight if it takes about a week longer?", zh: "好的，我问问几家货代。如果海运要多一周左右，你能接受吗？", why: "运费与时效需要权衡，先确认对方优先级" }],
      confidence: "高"
    }
  };

  const LIT = {
    m1: "嘿，男人，希望你做得很好！所以我检查了你的样品，它们是合法的，没有帽子。但真实的谈话，你的价格有点陡峭。如果我把订单撞到像 2k 单位，你能给我一个棒球场吗？我不是想给你低球，只是在我这一端需要一些扭动的空间。",
    m2: "抓到你了。3.2 起作用，如果你能免费扔进定制标志。还有你能在 15 号之前把它弄出门吗？尽快需要它，黑色星期五补货正在杀死我，大声笑。",
    m3: "好的，关于标志那是一个游手好闲的人。告诉你什么，让我们分割差异，我会吃掉一半的设置费。射我 PI，我明天会电线 30% 的存款。只是不要在跟踪号码上鬼我 😂",
    m4: "你的竞争对手给我报价 2.8 FOB 深圳，只是说说。球在你的球场上。",
    m5: "最后一批是有点混合的袋子，一些单位是 DOA。不是交易破坏者，但我们必须在下一个 PO 之前把它分类。",
    m6: "干杯配偶，那是在点上。有点被掏空了内脏，运输已经上升了，有机会你能把我们分类一个更好的速度吗？"
  };

  const O = {
    o1: {
      polished_zh: "感谢你对样品的认可。2000 件的话，我最低可以给到每个 3.2 美金，这已经是很有竞争力的价格了。交期大约两周。",
      reply: "Glad you like the samples! For 2,000 units, the best I can do is $3.20 per unit. That's already a very competitive price on our side. Lead time would be about two weeks.",
      back: "很高兴你喜欢样品！2000 件的话，我能给的最低价是每件 3.20 美元。这在我们这边已经是很有竞争力的价格了。交期大约两周。",
      alt_short: "Thanks! $3.20/unit for 2,000 pcs, lead time about 2 weeks.",
      alt_formal: "Thank you for your positive feedback on our samples. For an order of 2,000 units, we can offer our best price of USD 3.20 per unit. The estimated lead time is approximately two weeks.",
      numbers: [{ zh: "两千个", en: "2,000 units" }, { zh: "三块二美金", en: "$3.20" }, { zh: "两周", en: "two weeks" }],
      commitments: ["单价 3.20 美元（2000 件）", "交期约两周"],
      added_or_dropped: [],
      tone_note: "对方语气随意，所以开头用 Glad you like… 拉近距离；价格部分保持清晰、确定，不显得卑微。"
    },
    o2: {
      polished_zh: "免费做 logo 确实做不到，因为开模有成本。但我可以把模具费给你打对折，并保证 12 月 12 日前发货。",
      reply: "I hear you on the logo, but I can't do it for free since the mold itself costs us money. What I can do is cut the mold fee in half for you. And we'll definitely ship before December 12.",
      back: "logo 的事我理解你，但没法免费做，因为模具本身要花我们的钱。我能做的是把模具费给你减半。另外我们一定会在 12 月 12 日前发货。",
      alt_short: "Free logo isn't possible, but I can do 50% off the mold fee, and we'll ship before Dec 12.",
      alt_formal: "Unfortunately, we are unable to offer the custom logo free of charge, as the mold involves additional costs. However, we can offer a 50% discount on the mold fee, and we guarantee shipment before December 12.",
      numbers: [{ zh: "对折", en: "in half" }, { zh: "12月12号", en: "December 12" }],
      commitments: ["模具费减半", "12 月 12 日前发货（这是一个确定承诺，请确认工厂排期）"],
      added_or_dropped: [],
      tone_note: "先用 I hear you 表示理解，再说明原因和替代方案，拒绝但不生硬。"
    },
    o3: {
      polished_zh: "没问题，我今天就把形式发票发给你。收到定金后马上安排生产，物流单号也会第一时间发给你，请放心。",
      reply: "Sounds good! I'll send you the PI today. We'll start production right after we receive the deposit, and I'll send you the tracking number as soon as it ships. No ghosting, I promise 😄",
      back: "听起来不错！我今天把形式发票发给你。收到定金后我们立刻开始生产，一发货我就把物流单号发给你。保证不会玩消失 😄",
      alt_short: "Sure! PI coming today. Production starts once the deposit lands, and you'll get tracking right after shipping.",
      alt_formal: "Certainly. We will send you the proforma invoice today. Production will begin immediately upon receipt of the deposit, and we will provide the tracking number as soon as the goods are shipped.",
      numbers: [],
      commitments: ["今天发出 PI", "收到定金后立即生产", "发货后第一时间提供物流单号"],
      added_or_dropped: ["英文中加了一句玩笑 “No ghosting, I promise 😄”，呼应对方的玩笑；如不想这么随意可删掉"],
      tone_note: "对方用了玩笑，这里用一句轻松回应建立信任，正文仍然清楚列出承诺。"
    }
  };

  const LIT_OUT = {
    o1: "Um that, thank you like our samples ha, just, price words, if two thousand words, um, I lowest can give to three dollars two one, this already is very low, then delivery period words about is two weeks around.",
    o2: "Logo this free words indeed cannot do, because open mold need money, but I can, just, mold fee give you hit a half fold, then uh, December 12 before definitely can deliver goods.",
    o3: "OK no problem, formal invoice I today send you, receive deposit after immediately arrange production, then logistics number I definitely first time send you, rest assured."
  };

  const REVIEW = {
    summary: "双方已就 2000 件订单的核心条款基本达成一致：单价 3.20 美元，定制 logo 的模具费由买家承担一半，买家准备明天电汇 30% 定金。交期方面，你承诺 12 月 12 日前发货。",
    terms: [
      { item: "数量", value: "约 2000 件", status: "待确认", evidence: "bump the order up to like 2k units" },
      { item: "单价", value: "3.20 美元/件", status: "已确认", evidence: "3.2 works if you can throw in the custom logo" },
      { item: "定制 logo / 模具费", value: "不免费；模具费双方各承担一半", status: "已确认", evidence: "let's split the difference, I'll eat half the setup fee" },
      { item: "交期", value: "12 月 12 日前发货（对方要求 15 日前）", status: "已确认", evidence: "we'll definitely ship before December 12" },
      { item: "付款", value: "30% 定金，电汇", status: "待确认", evidence: "I'll wire the 30% deposit tmrw" }
    ],
    open: ["尾款比例和付款时间尚未谈", "2000 件是一次发货还是分批未确认", "模具费的具体金额还没告诉对方"],
    risks: ["你承诺了“12 月 12 日前一定发货”，请确认工厂排期，买家正赶黑五补货，延误代价高", "开模费“一半”需要写清楚金额，避免理解不一致", "对方担心发货后失联，发货后应主动同步物流信息"],
    next: ["今天发出 PI，单独列出模具费 50% 一项", "在 PI 中写明数量、单价、交期、付款方式（30% 定金 + 尾款条件）", "收到定金后发生产排期给对方，建立信任"],
    glossary: [
      { term: "ballpark", meaning: "大概的价格区间", evidence: "Can you give me a ballpark" },
      { term: "throw in", meaning: "免费附送", evidence: "throw in the custom logo for free" },
      { term: "split the difference", meaning: "各让一步", evidence: "let's split the difference" },
      { term: "ghost", meaning: "玩消失、不回消息", evidence: "don't ghost me on the tracking number" },
      { term: "PI", meaning: "形式发票", evidence: "Shoot me the PI" }
    ],
    profile_update: { style: "随意友好、决策快，重视交期和售后沟通", evidence: "Need it ASAP / don't ghost me on the tracking number" }
  };

  DB.Demo = {
    lookup(task, key) {
      const clone = x => JSON.parse(JSON.stringify(x));
      if (task === "understand") {
        const id = key.id || (DB.DEMO_INBOUND.find(m => m.text.trim() === String(key.text || "").trim()) || {}).id;
        if (U[id]) return clone(U[id]);
        return { clean: key.text, meaning: "（演示模式只预置了示例消息的分析。请在“设置”中接入大模型 API，即可分析任意消息。）", subtext: "", tone: { formality: "—", mood: "—", urgency: 1, note: "" }, slang: [], trade_terms: [], numbers: [], asks: [], clarify: [], confidence: "低" };
      }
      if (task === "literal") {
        const id = key.id || (DB.DEMO_INBOUND.find(m => m.text.trim() === String(key.text || "").trim()) || {}).id;
        return { translation: LIT[id] || "（演示模式无此消息的直译）" };
      }
      if (task === "compose") {
        const id = key.id || (DB.DEMO_OUTBOUND.find(m => m.text.trim() === String(key.text || "").trim()) || {}).id;
        if (O[id]) return clone(O[id]);
        return { polished_zh: key.text, reply: "(Demo mode only supports the sample replies. Connect an LLM API in Settings to polish any message.)", back: "（演示模式只支持示例口述，请在设置中接入大模型 API。）", alt_short: "", alt_formal: "", numbers: [], commitments: [], added_or_dropped: [], tone_note: "" };
      }
      if (task === "literal_out") {
        const id = key.id || (DB.DEMO_OUTBOUND.find(m => m.text.trim() === String(key.text || "").trim()) || {}).id;
        return { translation: LIT_OUT[id] || "(Demo mode: no literal translation for this text.)" };
      }
      if (task === "check") return { faithful: true, numbers_ok: true, polite: true, issues: [], fix: "" };
      if (task === "review") return clone(REVIEW);
      throw new Error("演示数据中没有任务：" + task);
    }
  };
})();
