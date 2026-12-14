# 问卷：说话方视角（发出消息的人）

> **目标填答时间：** 约 10 分钟　**题量：** 30 题 + 8 道情境题
> **录入说明：** 每题前的编号（SP1…）就是数据导出时的列名前缀，请在问卷平台里把题目的“导出字段名”设成括号里的变量名，或导出后按 [templates/survey_codebook.csv](templates/survey_codebook.csv) 改列名，这样 [analysis/vignette_gap.py](analysis/vignette_gap.py) 可以直接读。
> **题型标记：** 【单选】【多选】【量表 1–5】【矩阵量表】【填空】；带 \* 为必答。
> 每题右侧的 `R` 编号对应[设计文档](../design.md)的用户需求 R1–R8，`T` 是调研额外关注的“透明与控制”（见 [README](README.md)）。
> 背景部分（SP1–SP9）与[接收方问卷](survey-receiver.md)的 RC1–RC9 完全相同，同一人两份都填时可在第二份里跳过。

---

## 首页：说明与同意

> 你好！这是复旦大学「社会计算」课程的一项调研，想了解大家**跟不同母语的人聊天时，自己说的话有没有被准确理解**。问卷匿名，约 10 分钟，你可以随时退出。数据只用于课程作业，作业结束后删除原始数据。完整说明见 [知情同意书](consent.md)。
>
> *Hi! This survey is part of a Social Computing course project at Fudan University. We want to learn whether **what you say gets understood the way you meant it** when you chat with people whose native language is different from yours. It's anonymous, takes about 10 minutes, and you can quit at any time.*

**SP0a\*【单选】** 我已了解以上说明，同意参加。*I have read the above and agree to take part.*（`consent`）
- 同意 *Agree*　/　不同意（结束问卷）*Disagree (end)*

**SP0b【填空】配对码（选填）** 如果你和某位聊天对象一起参加调研，请填调研者给你们的配对码，后面加上你的字母（一人 A、一人 B），例如 P03-A。两份问卷都填时用同一个字母。没有就留空。
*Pair code (optional): if you're taking part with someone you chat with, enter the code the researcher gave you plus your letter (one of you A, the other B), e.g. P03-A. Use the same letter in both surveys.*（`pair_code`）

---

## 第一部分：你的背景　*About you*

**SP1\*【单选】** 你的母语是？*Your native language?*（`bg_native_lang`）
- 中文 *Chinese*（`zh`）/ 韩语 *Korean*（`ko`）/ 英语 *English*（`en`）/ 日语 *Japanese*（`ja`）/ 其他，请注明 *Other*（`other`，附填空 `bg_native_lang_other`）

**SP2\*【矩阵单选】** 你其他语言的水平？（只填你会的语言）*Your level in other languages (only those you use).*（`bg_lvl_zh` `bg_lvl_ko` `bg_lvl_en` `bg_lvl_ja` `bg_lvl_other`）

| 编码 | 水平 |
| --- | --- |
| 0 | 不会 *None* |
| 1 | 借助翻译能看懂简单聊天 *Can follow simple chats with a translator* |
| 2 | 能自己看懂日常聊天 *Can read everyday chats on my own* |
| 3 | 能流畅聊天 *Can chat fluently* |
| 4 | 能看懂玩笑、梗和言外之意 *Get jokes, slang and implied meaning* |
| 5 | 接近母语 *Near-native* |

**SP3\*【单选】** 你成长和长期生活的国家或地区？*Where did you grow up / live most of your life?*（`bg_region`）
- 中国大陆 / 港澳台 / 韩国 / 日本 / 东南亚 / 北美 / 欧洲 / 其他（填空）

**SP4\*【单选】** 年龄段 *Age*（`bg_age`）：18 岁以下 / 18–22 / 23–26 / 27–35 / 36 岁以上

**SP5\*【单选】** 你目前的身份 *Current status*（`bg_status`）：本科生 / 研究生 / 交换或语言生 / 在职 / 其他

**SP6\*【单选】** 你多久跟不同母语的人用文字或语音聊一次天？*How often do you chat with people of a different native language?*（`bg_freq`）
- 1 更少 *Rarely*　/ 2 每月几次 *A few times a month*　/ 3 每周几次 *A few times a week*　/ 4 几乎每天 *Almost daily*

**SP7\*【多选】** 一般在什么场景？*In what contexts?*（`bg_ctx_*`，每个选项一列，选中为 1）
- 课程或小组作业 `study`　/ 实习或工作 `work`　/ 社团活动 `club`　/ 朋友日常 `friends`　/ 恋爱或约会 `dating`　/ 家人亲戚 `family`　/ 网友或兴趣群 `online`　/ 其他 `other`

**SP8\*【单选】** 这些跨语言聊天主要是？*Mostly group or one-on-one?*（`bg_group`）
- 1 主要是私聊 / 2 私聊多一些 / 3 差不多 / 4 群聊多一些 / 5 主要是群聊

**SP9\*【多选】** 需要翻译时你通常怎么做？*What do you do when you need translation?*（`bg_tool_*`）
- 基本不用翻译 `none`　/ 聊天软件自带的翻译 `builtin`　/ 复制到翻译 App（谷歌、DeepL、有道、Papago 等）`app`　/ 问 ChatGPT、DeepSeek 等 AI `llm`　/ 问懂的朋友 `friend`　/ 其他 `other`

---

## 第二部分：你发出的消息被误解的经历　*When your messages were misunderstood*

**SP10\*【单选】** 最近一个月，你发出的跨语言消息**被对方理解错**的情况大约有几次？*In the past month, about how many times was a message you sent misunderstood?*（`sp_misread_n`）
- 0 次 / 1–2 次 / 3–5 次 / 6 次以上 / 不确定，可能有但我没发现

**SP11【多选，SP10 ≠ 0 时显示】** 你觉得被误解主要因为什么？*What caused those misunderstandings?*（`sp_cause_*`）
- 网络用语或梗 `slang`　/ 专业术语或行话 `jargon`　/ 语气被理解错（开玩笑当认真、客气当冷淡等）`tone`　/ 敬语或称呼用得不对 `honorific`　/ 客套话或言外之意 `implicit`　/ 表情符号 `emoji`　/ 文化习惯不同 `culture`　/ 对方没注意前面聊过的内容 `context`　/ 翻译工具翻错 `mt`　/ 语音转文字出错 `asr`　/ 其他（填空）`other`

**SP12【量表 1–5，SP10 ≠ 0 时显示】** 这些误解里，有多少是因为**只看这一句、不看前面聊了什么**造成的？　`R1`
*How many of those came from the sentence being read (or translated) without what was said before?*（`sp_ctx_share`）
- 1 几乎没有 *Almost none* — 3 一半左右 *About half* — 5 几乎全部 *Almost all*

**SP13【单选，SP10 ≠ 0 时显示】** 你一般什么时候发现对方理解错了？*When do you usually notice?*（`sp_detect`）
- 1 对方回复时马上发现 / 2 聊了几条之后 / 3 几天之后 / 4 别人告诉我 / 5 一般发现不了，是后来猜到的

**SP14【单选，SP10 ≠ 0 时显示】** 澄清一次误会，通常要来回几条消息？*How many messages does it take to clear one up?*（`sp_fix_turns`）
- 1 不澄清 / 2 1–2 条 / 3 3–5 条 / 4 6 条以上或者见面才说清

**SP15【填空，选答】** 请简单描述最近一次：你原话是什么、你想表达什么、对方理解成了什么。（可以打码，不要写真实姓名）
*Briefly describe the most recent case: what you wrote, what you meant, and what they understood.*（`sp_incident_text`）

---

## 第三部分：情境题　*Scenarios*

> 下面是几条聊天消息。请**假设这句话是你发的**，选出你最可能想表达的意思和语气。如果你平时绝不会这样说，或看不懂原句，选 X。
> *Imagine **you sent** each message below. Choose what you would most likely mean and the tone you'd intend. Pick X if you'd never say this or can't read it.*

按 [vignettes.md](vignettes.md) 的**说话方版**录入核心题 V1、V3、V4、V5、V6、V7、V8、V11。每题三问：

- **Vn_mean\*【单选】** 你最想表达的意思？选项 A–E 照抄题库，另加 X “我不会这样说 / 看不懂原句”。
- **Vn_tone【量表 1–5，选 X 时跳过】** 你想要的语气？1 很冷淡或不客气 *Cold / blunt* — 5 很热情或很客气 *Warm / polite*
- **Vn_risk【量表 1–5，选 X 时跳过】** 你觉得来自其他文化的人会误会这句话的可能？1 不会 *Unlikely* — 5 很可能 *Very likely*

> 情境题的顺序请在问卷平台里设为**随机**，减少顺序效应。

---

## 第四部分：发消息前　*Before you hit send*

**SP16\*【矩阵量表 1–5】** 跟不同母语的人聊天时，下面的说法多大程度符合你？1 完全不符合 — 5 完全符合　`R3`
*How true is each statement for you? 1 Not at all — 5 Completely*

| 变量 | 说法 |
| --- | --- |
| `sp_burden_check` | 发消息前我会反复检查、修改 *I check and rewrite before sending* |
| `sp_burden_noslang` | 我会刻意不用梗和网络用语 *I deliberately avoid slang and memes* |
| `sp_burden_rude` | 我担心对方觉得我没礼貌或太随便 *I worry they'll find me rude or too casual* |
| `sp_burden_silent` | 因为怕说错，我会少说话或者不说 *I say less, or nothing, for fear of getting it wrong* |
| `sp_burden_flatten` | 我会把想说的话简化，丢掉一些语气和细节 *I simplify, losing tone and detail* |
| `sp_burden_tired` | 跨语言聊天让我觉得累 *Chatting across languages tires me* |

**SP16g\*【单选】** 一条重要的跨语言消息，你平均比用母语多花多少时间？*How much extra time does an important cross-language message take?*（`sp_extra_time`）
- 1 不多花 / 2 不到 1 分钟 / 3 1–3 分钟 / 4 3–10 分钟 / 5 10 分钟以上

---

## 第五部分：你对这些功能的看法　*What would help*

> 下面描述的是一些设想中的功能，请凭直觉回答。
> *Below are some ideas for features. Answer based on your first impression.*

**SP17\*【量表 1–5】** **发送前提醒：** 你发消息前，AI 提示“这句话在对方的文化里可能被误解或显得失礼”，并说明原因。这对你有多大用？　`R3`
*A pre-send check: before sending, the AI warns that the message may be misread or seem impolite in the other person's culture, and says why. How useful?*（`sp_feat_precheck`）1 完全没用 — 5 非常有用

**SP18\*【单选】** 如果提醒里附了一句改写建议，你最可能怎么做？　`R3`
*If the warning comes with a suggested rewrite, what would you most likely do?*（`sp_rewrite_action`）
- 1 直接用改写 *Use the rewrite* / 2 参考改写，自己再改 *Edit it myself* / 3 看看原因，还是发原话 *Read why, send my original* / 4 关掉这种提醒 *Turn the warnings off*

**SP19\*【单选】** 你希望这种检查多久出现一次？　`R3`
*How often should the check appear?*（`sp_precheck_freq`）
- 1 只在我主动要求时 *Only when I ask* / 2 只在风险高的时候 *Only for high-risk messages* / 3 每条消息都检查但不打扰，有问题才提示 *Check every message, speak up only on problems*

**SP20\*【单选】** 发送前的这一步，AI 能做到哪一步你可以接受？　`R3` `T`
*How far should the AI go before sending?*（`sp_rewrite_autonomy`）
- 1 只提醒，不给改法 *Warn only* / 2 给改法，我选用不用 *Suggest, I choose* / 3 自动改好，我可以撤回 *Auto-rewrite, I can undo* / 4 自动改好直接发 *Auto-rewrite and send*

**SP21\*【量表 1–5】** **群词典：** 每个群有一份“术语和梗词典”，AI 从聊天里自动收集，成员可以修改。你会愿意往里加或改词条吗？　`R4`
*Each group has a glossary of terms and slang that the AI builds from the chat and members can edit. Would you add or fix entries?*（`sp_feat_glossary`）1 完全不会 — 5 一定会

**SP22\*【量表 1–5】** **误会提示：** 对方的回复看起来误会了你的意思时，AI 提醒你，并建议一句澄清的话。这对你有多大用？　`R6`
*When their reply suggests they misunderstood you, the AI points it out and suggests how to clarify. How useful?*（`sp_feat_misread`）1 完全没用 — 5 非常有用

**SP23\*【单选】** 你说话（包括发语音）时会几种语言混着说吗？　`R7`
*Do you mix languages when you speak or send voice messages?*（`sp_codeswitch`）
- 1 从不 / 2 偶尔 / 3 经常 / 4 几乎每句都会

**SP24\*【量表 1–5】** **语音整理：** 按住说话，可以几种语言混着说，“嗯”“啊”和说错重来的地方自动去掉，整理成通顺的文字。这对你有多大用？　`R7`
*Hold to talk, mix languages freely; fillers and restarts are removed and it becomes clean text. How useful?*（`sp_feat_voiceclean`）1 完全没用 — 5 非常有用

**SP25\*【量表 1–5】** 你希望工具按场合帮你调整语气吗（例如发给老师时更正式，发给朋友时更随意）？　`R7`
*Would you want the tool to adjust your tone for the situation (more formal for a teacher, casual for friends)?*（`sp_feat_voicetone`）1 完全不希望 — 5 非常希望

**SP26\*【单选】** **语音对语音：** 你说母语，对方听到的是他母语的语音。你最希望对方听到的是？　`R8`
*Voice-to-voice: you speak your language, they hear theirs. What should they hear?*（`sp_v2v_pref`）
- 1 我的声音，并保留我的语气 *My voice and my tone* / 2 一个标准声音，但保留我的语气和情绪 *A standard voice keeping my tone* / 3 标准声音读出译文就行 *A standard voice reading the translation* / 4 我不想用语音翻译 *I wouldn't use it*

---

## 第六部分：边界与信任　*Boundaries and trust*

**SP27\*【矩阵量表 1–5】** 你多大程度同意下面的说法？1 完全不同意 — 5 完全同意　`T`
*How much do you agree? 1 Strongly disagree — 5 Strongly agree*

| 变量 | 说法 |
| --- | --- |
| `sp_trust_politestillmine` | AI 把我的话改得更礼貌之后，它仍然是我的意思 *If the AI makes my message more polite, it still says what I meant* |
| `sp_trust_disclose` | 用了 AI 改写的消息，应该让对方知道 *The other person should be told a message was rewritten by AI* |
| `sp_trust_bias` | 我担心 AI 会用某一种文化的标准去理解我的话 *I worry the AI reads my words through one culture's lens* |
| `sp_trust_readall` | 为了翻得更准，我愿意让 AI 读整段聊天记录 *I'd let the AI read the whole chat to translate better* |
| `sp_trust_privateask` | 我私下问 AI 的问题，绝不能让对方看到 *My private questions to the AI must never be visible to the other person* |

**SP28\*【单选】** 如果 AI 改写你的消息，改到哪一步你会觉得“这已经不是我的原意了”？　`T`
*At what point would an AI rewrite stop being what you meant?*（`sp_rewrite_line`）
- 1 换了任何一个词就算 *Any word change* / 2 换了用词但语气不变，还可以；**改了语气**就不是了 *Tone change* / 3 语气改了也可以；**改了句子结构或顺序**就不是了 *Restructuring* / 4 结构改了也可以；**增加或删掉了信息**才不是 *Adding or removing information* / 5 只要对方最后理解对了就行 *Anything, as long as it's understood correctly*

**SP29\*【单选】** AI 给出的解释和提醒，哪些只给自己看、哪些双方都能看到，应该由谁决定？　`T`
*Who should decide which AI explanations and warnings are private and which both sides can see?*（`sp_visibility_owner`）
- 1 提问或收到提醒的人自己决定 *The person who asked / was warned* / 2 说话的人决定 *The speaker* / 3 双方都同意才公开 *Only if both agree* / 4 群主或管理员统一设置 *The group admin* / 5 产品定好默认规则，大家不用管 *A fixed default*

**SP30【填空，选答】** 跟不同母语的人聊天时，你最希望工具帮你做的一件事是什么？你最担心它做错什么？
*What one thing would you most want a tool to help with? What would you most worry it gets wrong?*（`sp_open_wish`）

---

**结束页：** 谢谢！如果你愿意参加 40 分钟的访谈或原型试用（有小礼品），请留下联系方式（选填，单独存放，不与答卷关联）。
*Thank you! Leave a contact if you'd like to join a 40-minute interview or a prototype test (optional, stored separately from your answers).*
