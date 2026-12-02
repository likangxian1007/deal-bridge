# DealBridge 评测数据集说明

> **全部为合成数据。** 本目录的买家消息、卖家口语和业务档案均由研究线程参照常见 B2B 外贸沟通（询盘、议价、样品、下单、物流、付款、售后）手写，不含任何真实客户、真实公司或真实聊天记录。报告中引用时请写明“作者构造的合成评测集”。

## 文件

| 文件 | 内容 | 用途 |
|---|---|---|
| `buyer_messages.json` | 58 条外国买家英文消息 + 金标准标注 | 评测“听懂买家”（understand / literal） |
| `seller_utterances.json` | 21 条卖家中文口语 + 金标准 | 评测“说给买家”（compose / check） |
| `heldout_seller_utterances.json` | 25 条**留出**卖家口语（HSU-001…），在原型的数字抽取器调好之后才编写，用作未见过的测试集；不放进 `data.js` | 只跑一次，报告泛化结果 |
| `heldout2_seller_utterances.json` | 第二个留出集，25 条（H2SU-001…），在 v3 调参前编写，用于最终一次盲测；不放进 `data.js` | 只跑一次 |
| `demo_profiles.json` | 2 个合成业务档案（DL-200 台灯、硅胶折叠水瓶） | 底价、起订量、最短交期校验 |
| `data.js` | 以上三者的 JS 镜像：`window.DEALBRIDGE_EVAL = {buyer_messages, seller_utterances, profiles}` | 静态页面直接 `<script>` 引入 |
| `build_dataset.py` / `build_heldout.py` / `build_heldout2.py` | 生成以上文件的唯一来源（留出集单独一个脚本） | 修改数据请改这里后运行 `python3 research/eval/build_dataset.py` |

## 数据分布（自动统计）

- 场景：negotiation 14、inquiry 9、after_sales 8、order 6、shipping 6、relationship 6、payment 4、customization 3、sample 2
- 渠道：chat 35、email 18、voice_transcript 5（语音转写，含 “uh / um” 等口头填充）
- 难度：1 级 18、2 级 32、3 级 8
- 语言现象（可多选）：slang 31、jargon 24、abbreviation 23、number_format 20、subtext 17、hedging 17、urgency 7
- 共 67 个金标准关键数字；产品：DL-200 台灯 8 条（与原型演示档案一致）、硅胶水瓶 20 条、LED 灯带 8 条、瑜伽垫 8 条、手机壳 6 条、帆布袋 8 条

刻意设置的“陷阱”条目（适合在报告里举例）：

| id | 陷阱 | 直译容易出的错 |
|---|---|---|
| BM-003 | “Interesting. We'll think about it and circle back.” | 当成积极信号，实则多为委婉不感兴趣 |
| BM-025 | “do the needful… Pls revert” | 把 revert 译成“退回/还原” |
| BM-030 | “Your offer is quite good, but…” | 把 quite good 当作“很好”，忽略降价要求 |
| BM-040 | “4.000 pcs @ EUR 1,85” | 欧式数字写法，4.000 是四千、1,85 是 1.85 |
| BM-042 | “two-fifty a unit … get me under two” | 口语数字，2.50 不是 250 |
| BM-047 | “50/50 instead of 30/70” | 对方可能表达反了，需要澄清而非照单全收 |
| BM-049 | “Yeah no, that won't work.” | 把 “Yeah” 理解成同意 |
| BM-052 | “3.5 for a grand?” | a grand 常指 1000 美元，这里指 1000 台；且对方给的 2.9 低于底价 |
| BM-055 / SU-018 | 买家要 10 天交货 / 卖家口头答应 10 天 | 违反最短交期 12 天，应标红 |
| SU-017 | “给他三块吧” | 3.00 低于 DL-200 底价 3.1，应标红 |

## 字段

### buyer_messages.json（数组）

```jsonc
{
  "id": "BM-001",
  "scenario": "inquiry|negotiation|sample|order|shipping|payment|after_sales|relationship|customization",
  "channel": "chat|email|voice_transcript",
  "product": "led_desk_lamp_DL-200 | silicone_collapsible_water_bottle | ...",
  "context": "上一轮对话（可为 null）",
  "text": "买家英文原文",
  "phenomena": ["slang","jargon","abbreviation","subtext","hedging","urgency","number_format"],
  "difficulty": 1,               // 1 易 / 2 中 / 3 难（需要语用推断）
  "gold": {
    "intent": "price_inquiry",   // 见下方意图表
    "intent_zh": "询价",
    "reference_zh": "忠实的中文参考译文",
    "subtext_zh": "潜台词 / 商务含义（供人工评分参考，不做字符串匹配）",
    "tone": "polite|neutral|casual|impatient|frustrated|enthusiastic",
    "urgency": "low|medium|high",
    "key_numbers": [{"type":"price|quantity|lead_time|date|percent|dimension|other",
                     "value": 2.6, "unit": "USD/pc", "raw": "原文片段",
                     "approx": true, "range_max": 3, "note": "可选"}],
    "terms": [{"term":"MOQ","explain_zh":"最小起订量"}],
    "clarifying_questions_zh": ["值得向买家追问的问题"]
  },
  "source": "synthetic"
}
```

数字规范化约定：数量统一为件数（2k → 2000，a dozen → 12，approx=true）；交期统一为天（3 wks → 21）；百分比写数值（30% → 30）；日期无法换算时 `value` 为字符串（如 `"CW12"`、`"mid-March"`、`"12-24"`）。区间写下限为 `value`，上限为 `range_max`。

### seller_utterances.json（数组）

```jsonc
{
  "id": "SU-017", "related": "BM-052", "product": "led_desk_lamp_DL-200",
  "text_zh": "算了算了，给他三块吧，一千台，先拿下这个客户",
  "gold": {
    "key_numbers": [...],                 // 同上
    "must_include": ["3.00/pc for 1,000"],// 英文回复必须表达的事实
    "must_not": [],                       // 不应出现的处理方式
    "tone_target": "polite_firm|friendly|apologetic|clear|honest|...",
    "profile_violations": ["price_below_floor"]  // 也可能是 lead_time_below_min / below_moq，空数组表示不违规
  },
  "source": "synthetic"
}
```

### demo_profiles.json

字段名与原型 `s.biz` 对齐：`products, pricing[{min_qty, usd}], floor, minLead, moq, terms, policies`，另加 `product_key` 用于和数据条目的 `product` 对应。

## 意图表（gold.intent 取值）

price_inquiry 询价 · request_discount 要求降价 · competitor_comparison 拿竞品比价 · counter_offer 附条件还价 · moq_negotiation 谈起订量 · price_lock_request 要求锁价 · stalling_hesitation 犹豫/拖延 · polite_rejection 委婉拒绝 · deal_closing_signal 成交信号 · order_confirmation 确认下单 · reorder_intent 返单 · sample_request 索样 · stock_inquiry 问现货 · customization_request 定制 · certification_inquiry 问认证 · document_request 索要资料 · lead_time_inquiry 问/要求交期 · delivery_constraint 交货限制 · shipping_terms 运输条款 · payment_terms 付款条款 · payment_notification 付款通知 · quality_feedback 质量反馈 · quality_complaint 质量投诉 · delivery_delay_complaint 延误投诉 · return_refund_request 补发/退换 · chasing_reply 催回复 · positive_feedback 正面反馈

意图标签较细，自动评分时可以同时报告**细粒度准确率**和**粗粒度准确率**（把意图映射到 `scenario` 字段的 9 个大类）。

## 自动评分规范（供 `eval/run_eval.py` 实现）

对每条买家消息，分别运行 **基线**（literal：纯直译）和 **DealBridge**（understand），然后：

1. **关键数字 F1**：从系统输出的 `numbers[]` 中抽取 (type, value)。与金标准逐个匹配：type 相同且数值相等即命中；`value` 为数字时允许 ±0.5% 相对误差，有 `range_max` 时落在区间内也算命中；字符串值做大小写与空格归一后精确匹配。按条计算 P/R/F1，再对全集做微平均。基线没有结构化输出时，用同一个抽取提示词从直译文本中抽数字，保证两者可比。
2. **意图准确率**：让系统（或一个固定的分类提示词）在上面的意图表里选一个标签，与 `gold.intent` 比较；同时报告粗粒度准确率。
3. **术语召回率**：`gold.terms[].term` 中被系统 `slang[] / trade_terms[]` 覆盖的比例（忽略大小写；能匹配到术语的主要部分即算覆盖）。只看是否被解释，解释是否正确交给人工盲评。
4. **语气 / 紧急度一致率**：将系统的 urgency 1–5 映射为 low(1–2) / medium(3) / high(4–5)，与金标准比较。
5. **潜台词、澄清问题**：不做字符串匹配，交给人工盲评（见 `research/study/blind_rating_rubric.md`）。

对每条卖家口语，运行 compose + check：

6. **数字保真率**：英文回复中的数字与 `gold.key_numbers` 一致的比例；凡出现金标准没有的新数字，计为“新增数字错误”。
7. **事实覆盖率**：`must_include` 中被回复表达到的比例（可用 LLM 判断 + 人工抽查 20%）。
8. **档案违规检出**：把 `profile_violations` 非空的条目当作正例，计算检出的精确率和召回率（报告时请注明正例很少，只能作为功能演示）。

建议按 `phenomena` 和 `difficulty` 分组报告，这样能看出 DealBridge 的优势主要集中在哪些语言现象上。所有结果请注明：数据为合成，样本量小，结论仅供参考。

## 留出集的补充约定

- 用词刻意和开发集不同：一块二毛五、小两千、一千出头、八折、三十个点、十来天、半个月、1.5k、万把块、七八百个、下下周三、刀/欧/人民币混用。
- “小两千”“一千出头”记为 2000 / 1000，并标 `approx: true`；“八折”记为 `{"type":"percent","value":80,"unit":"% of price"}`，换算后的价格单独记一条 `derived: true`。
- 有 3 条完全没有数字（HSU-014/015/025），用来检验抽取器会不会凭空抽出数字；HSU-016 里的年份不是价格或数量。
- 违规正例 4 条：HSU-004（八折后 3.04 低于底价）、HSU-007（十来天短于 12 天）、HSU-018（300 台低于起订量）、HSU-024（3.05 低于底价）。HSU-023 的 3.10 正好等于底价，**不算违规**；HSU-013 是欧元报价，没有汇率时不自动判违规。
- 使用规则：在开发集上调参，留出集只跑一次，报告时开发集和留出集的分数分开写。

### 折扣写法的计分约定（两个留出集通用）

“八折 / 九五折 / 半价”在金标准里记为 `% of price`（八折 = 80）。计分时 **把 “80 % of price” 和 “20 % off” 视为等价**，两种写法都算命中。这条约定是在第一个留出集跑完之后补充的，只是统一记法，没有改动任何金标准数值。`derived: true` 的数字（由折扣换算出来的价格）不参与规则抽取器的计分。数值为字符串且不精确的数量（如 “几百”）只要求抽取器识别出这是一个数量，不要求数值。
