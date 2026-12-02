/* DealBridge 商桥 —— 全部提示词模板
 * 设计原则：AI 只做“理解辅助 + 草拟 + 自检”，所有对外发送的内容都必须经卖家确认。
 * 每个任务都要求模型只输出 JSON，便于界面渲染、规则核对与日志记录。
 */
window.DB = window.DB || {};

DB.SYSTEM = [
  "你是“商桥 DealBridge”，一名资深外贸沟通助手，服务对象是中国跨境电商/外贸卖家。",
  "你熟悉英语口语、俚语、缩写和外贸行话（如 MOQ、FOB、EXW、DDP、T/T、L/C、lead time、lowball、ballpark）。",
  "原则：",
  "1. 只依据给出的消息内容推断，不编造对方没说过的信息；不确定时明确写“不确定”，并给出需要追问的问题。",
  "2. 价格、数量、日期、币种、单位等数字必须原样保留，绝不自行换算或修改。",
  "3. 不对任何国家、民族、地区、宗教、性别作刻板印象式判断；语气判断只依据文字本身。",
  "4. 只输出一个合法 JSON 对象，不要输出解释或 Markdown 代码块。"
].join("\n");

function ctx(st) {
  const p = st.profile || {}, me = st.me || {};
  const gl = (st.glossary || []).slice(-30).map(g => `${g.term}=${g.meaning}`).join("；");
  const hist = (st.messages || []).slice(-8).map(m => `${m.from === "them" ? "对方" : "我"}：${m.from === "them" ? m.text : (m.en || m.text)}`).join("\n");
  const b = st.biz || {};
  const biz = `【我的业务资料（卖家自己填写，作为事实依据；回复中涉及的价格/交期/政策必须与此一致，不得低于底线或做出资料外的承诺）】
产品与规格：${b.products || "未填写"}
报价与阶梯价：${b.pricing || "未填写"}
价格底线：${b.floor ? b.floor + " 美元/件" : "未填写"}；最短交期：${b.minLead ? b.minLead + " 天" : "未填写"}；MOQ：${b.moq || "未填写"}
付款与贸易条款：${b.terms || "未填写"}
售后与其他政策：${b.policies || "未填写"}`;
  return `${biz}
【对方画像】称呼：${p.name || "未知"}；业务：${p.business || "未知"}；沟通风格：${p.style || "未知"}；备注：${p.notes || "无"}
【我的情况】英语水平：${me.level || "一般"}；产品：${me.product || "未填写"}；沟通偏好：${me.pref || "无"}
【个人词库（以前学过的说法）】${gl || "无"}
【最近对话】
${hist || "（无）"}`;
}

DB.PROMPTS = {
  /* ① 听懂对方：深度理解，不只是翻译 */
  understand(st, text) {
    return {
      system: DB.SYSTEM,
      user: `${ctx(st)}

【对方新消息（可能来自语音转写，含口语、俚语、错别字）】
${text}

请帮卖家“真正听懂”这条消息，输出 JSON：
{
 "clean": "整理后的英文原文（只去掉口头禅和转写错误，不改意思）",
 "meaning": "用自然中文说清楚对方真正想表达什么（意译，2-4 句）",
 "subtext": "潜台词/言外之意（中文；没有就写“无明显潜台词”）",
 "tone": {"formality": "正式/中性/随意", "mood": "积极/中性/不满/着急 等", "urgency": 1到5的整数, "note": "一句话说明判断依据（引用原文词语）"},
 "slang": [{"term": "原文中的俚语/口语/缩写", "literal": "字面直译（常见翻译软件可能给出的意思）", "meaning": "在此语境下的真实含义", "register": "正式/中性/随意/粗俗", "tip": "卖家回复时要注意什么"}],
 "trade_terms": [{"term": "外贸术语", "meaning": "中文解释"}],
 "numbers": [{"text": "原文中的数字表述", "meaning": "含义（如 单价/数量/日期），不确定写不确定"}],
 "asks": ["对方要求我们做的事（中文，逐条）"],
 "clarify": [{"en": "建议向对方追问的英文问题", "zh": "中文意思", "why": "为什么要问"}],
 "confidence": "高/中/低（对整体理解的把握）"
}`
    };
  },

  /* 对照组：普通直译（模拟常见软件自带翻译的效果，用于评测与演示对比） */
  literal(st, text) {
    return {
      system: "你是翻译引擎。只输出 JSON。",
      user: `把下面英文逐句直译成中文，不解释、不意译。输出 {"translation": "..."}\n${text}`
    };
  },

  /* 对照组：中文直接翻译成英文（模拟常见软件的“翻译后发送”） */
  literal_out(st, text) {
    return {
      system: "你是翻译引擎。只输出 JSON。",
      user: `把下面中文逐句直译成英文，不润色、不增删。输出 {"translation": "..."}\n${text}`
    };
  },

  /* ② 说给对方：口语整理 + 跨语言改写 + 回译 */
  compose(st, spoken, opts) {
    return {
      system: DB.SYSTEM,
      user: `${ctx(st)}

【卖家刚才用中文口述的回复（语音转写，可能啰嗦、重复、有口头禅）】
${spoken}

【要求】语气：${opts.register}；长度：${opts.length}；${opts.extra || ""}
请完成三步并输出 JSON：
1. 整理：去掉口头禅、重复和自我修正，保留卖家的全部意思与立场（不添加卖家没说的承诺）。
2. 改写：写成地道、得体的英文商务消息。若对方语气随意，可适度随意，但不使用粗俗俚语。
3. 回译：把英文逐句译回中文，供卖家核对。
{
 "polished_zh": "整理后的中文要点",
 "reply": "英文回复正文",
 "back": "英文回复的中文回译",
 "alt_short": "更短的英文版本（一两句）",
 "alt_formal": "更正式的英文版本",
 "numbers": [{"zh": "卖家原话中的数字表述", "en": "英文中的对应表述"}],
 "commitments": ["英文里包含的承诺（价格、交期、退换、样品等），提醒卖家确认"],
 "added_or_dropped": ["相对卖家原意，英文里多出或漏掉的信息；没有则为空数组"],
 "tone_note": "一句话说明为什么这样措辞"
}`
    };
  },

  /* ③ 复盘：条款、待办、风险、词库更新 */
  review(st) {
    const all = (st.messages || []).map(m => `[${m.from === "them" ? "对方" : "我"}] ${m.from === "them" ? m.text : (m.en || m.text)}`).join("\n");
    return {
      system: DB.SYSTEM,
      user: `${ctx(st)}

【完整对话】
${all}

请为卖家做一次复盘，只依据对话内容，每条结论都要能在对话中找到原句。输出 JSON：
{
 "summary": "整体进展（中文，3 句以内）",
 "terms": [{"item": "条款（如 单价/数量/交期/付款/运输/样品）", "value": "内容（数字原样保留）", "status": "已确认/待确认/有分歧", "evidence": "对话原句"}],
 "open": ["尚未解决的问题"],
 "risks": ["需要注意的风险（如承诺过多、数字前后不一致、对方情绪变化）"],
 "next": ["下一步建议（中文）"],
 "glossary": [{"term": "本次对话中值得记住的俚语或术语", "meaning": "中文含义", "evidence": "原句"}],
 "profile_update": {"style": "对对方沟通风格的更新判断（依据文字）", "evidence": "原句"}
}`
    };
  },

  /* ④ 二次审校：回译一致性与风险（对“说给对方”的草稿再检查一遍） */
  check(st, spoken, reply) {
    return {
      system: "你是严谨的外贸文书审校员。只输出 JSON。",
      user: `卖家原意（中文口述）：${spoken}
准备发送的英文：${reply}
请检查：1) 英文是否完整表达了原意，有无多加或漏掉；2) 数字、币种、单位、日期是否一致；3) 有无可能引起误解或冒犯的措辞。
输出 {"faithful": true, "numbers_ok": true, "polite": true, "issues": ["问题，没有则为空数组"], "fix": "修改建议，没有则为空字符串"}`
    };
  }
};
