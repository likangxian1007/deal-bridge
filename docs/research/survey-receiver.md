# 问卷：接收方视角（收到消息的人）

> **目标填答时间：** 约 10 分钟　**题量：** 28 题 + 8 道情境题
> **录入说明：** 同[说话方问卷](survey-speaker.md)。变量名见 [templates/survey_codebook.csv](templates/survey_codebook.csv)。
> **题型标记：** 【单选】【多选】【量表 1–5】【矩阵量表】【填空】；带 \* 为必答。
> 每题右侧的 `R` 编号对应[设计文档](../design.md)的用户需求，`T` 是调研额外关注的“透明与控制”（见 [README](README.md)）。
> 背景部分（RC1–RC9）与说话方问卷 SP1–SP9 完全相同，变量名也相同。

---

## 首页：说明与同意

> 你好！这是复旦大学「社会计算」课程的一项调研，想了解大家**收到不同母语的人发来的消息时，能不能准确理解对方的意思**。问卷匿名，约 10 分钟，你可以随时退出。数据只用于课程作业，作业结束后删除原始数据。完整说明见 [知情同意书](consent.md)。
>
> *Hi! This survey is part of a Social Computing course project at Fudan University. We want to learn whether **you can tell what people really mean** when they message you from a different language and culture. It's anonymous, takes about 10 minutes, and you can quit at any time.*

**RC0a\*【单选】** 我已了解以上说明，同意参加。（`consent`）同意 / 不同意（结束问卷）

**RC0b【填空】配对码（选填）** 和聊天对象一起参加时，填配对码加你的字母（例如 P03-B），规则同说话方问卷 SP0b。（`pair_code`）

---

## 第一部分：你的背景　*About you*

**RC1–RC9** 与 [说话方问卷](survey-speaker.md) 的 SP1–SP9 完全相同（母语、各语言水平、地区、年龄、身份、频率、场景、群聊或私聊、翻译方式），直接复制。

---

## 第二部分：你看不懂或理解错的经历　*When you didn't get it*

**RC10\*【单选】** 最近一个月，你收到的跨语言消息里，**读了（或翻译了）还是不确定对方意思**的大约有几次？*In the past month, how many messages were you still unsure about after reading or translating them?*（`rc_unsure_n`）
- 0 次 / 1–2 次 / 3–5 次 / 6 次以上

**RC11\*【单选】** 最近一个月，有几次你**当时以为懂了，后来才发现理解错了**？*How many times did you think you understood, and later found out you hadn't?*（`rc_misread_n`）
- 0 次 / 1–2 次 / 3–5 次 / 6 次以上 / 不确定

**RC12【多选，RC10 或 RC11 ≠ 0 时显示】** 卡住或理解错的地方主要是？*What tripped you up?*（`rc_cause_*`）
- 网络用语或梗 `slang`　/ 专业术语或行话 `jargon`　/ 分不清语气（开玩笑还是认真、客气还是冷淡）`tone`　/ 敬语或称呼 `honorific`　/ 客套话或言外之意（不知道是真邀请还是随口说、是同意还是委婉拒绝）`implicit`　/ 表情符号 `emoji`　/ 文化习惯 `culture`　/ 只看这一句看不懂，要结合前面的内容才懂 `context`　/ 翻译工具翻错 `mt`　/ 语音听不懂或转文字出错 `asr`　/ 其他（填空）`other`

**RC13【量表 1–5，RC10 或 RC11 ≠ 0 时显示】** 这些情况里，有多少是因为**翻译只翻了这一句、没考虑前面聊了什么**？　`R1`
*How many came from the translation handling the sentence on its own, ignoring what came before?*（`rc_ctx_share`）
- 1 几乎没有 — 3 一半左右 — 5 几乎全部

**RC14\*【多选】** 看不懂的时候，你通常会怎么做？*What do you usually do when you don't understand?*（`rc_cope_*`）
- 查词典或翻译 `lookup`　/ 问 AI `llm`　/ 直接问对方 `askthem`　/ 私下问别人 `askother`　/ 根据上下文猜 `guess`　/ 回个表情或“哈哈”带过 `bluff`　/ 不理它 `ignore`

**RC15\*【单选】** 弄懂一条看不懂的消息，你平均要花多久？*How long does it take to figure one out?*（`rc_extra_time`）
- 1 不到 1 分钟 / 2 1–3 分钟 / 3 3–10 分钟 / 4 10 分钟以上 / 5 一般弄不懂就算了

**RC16【填空，选答】** 请简单描述最近一次：对方原话是什么、你当时理解成什么、对方其实想说什么。（可以打码，不要写真实姓名）
*Briefly describe a recent case: what they wrote, what you thought it meant, what they actually meant.*（`rc_incident_text`）

---

## 第三部分：情境题　*Scenarios*

> 下面是几条你**收到**的聊天消息。请选出你理解的意思和你感受到的语气。看不懂可以选 X。
> *Imagine you **received** each message below. Choose what you think it means and the tone you sense. Pick X if you can't make sense of it.*

按 [vignettes.md](vignettes.md) 的**接收方版**录入核心题 V1、V3、V4、V5、V6、V7、V8、V11，每题同时显示原句和“单句机翻参考”。每题四问：

- **Vn_mean\*【单选】** 你理解的意思？选项 A–E 照抄题库，另加 X “完全看不懂”。
- **Vn_tone【量表 1–5，选 X 时跳过】** 你感受到的语气？1 很冷淡或不客气 — 5 很热情或很客气
- **Vn_conf【量表 1–5，选 X 时跳过】** 你对自己的理解有多大把握？1 完全没把握 — 5 很有把握
- **Vn_via【单选】** 你主要靠什么理解的？1 直接读原句 / 2 看翻译 / 3 两者都看

> 情境题顺序设为**随机**。

---

## 第四部分：读消息时　*While reading*

**RC17\*【矩阵量表 1–5】** 收到不同母语的人发来的消息时，下面的说法多大程度符合你？1 完全不符合 — 5 完全符合

| 变量 | 说法 |
| --- | --- |
| `rc_burden_shy` | 看不懂时，我不好意思直接问对方 *I feel awkward asking them directly* |
| `rc_burden_bluff` | 我经常假装看懂了 *I often pretend I understood* |
| `rc_burden_joke` | 我拿不准对方是开玩笑还是认真的 *I can't tell if they're joking or serious* |
| `rc_burden_tone` | 我拿不准对方的语气是不是友好 *I can't tell if their tone is friendly* |
| `rc_burden_implicit` | 我拿不准对方有没有话里有话 *I can't tell if there's something unsaid* |
| `rc_burden_tired` | 跨语言聊天让我觉得累 *Chatting across languages tires me* |

---

## 第五部分：你对这些功能的看法　*What would help*

**RC18\*【单选】** 收到外语消息时，你希望默认怎么显示？　`R2`
*How should incoming messages be shown by default?*（`rc_display_pref`）
- 1 只显示我语言的译文 *Translation only* / 2 译文为主，原文折叠在下面 *Translation, original folded below* / 3 原文为主，译文在下面辅助 *Original, translation below* / 4 只显示原文 *Original only*

**RC19\*【量表 1–5】** **就地解释：** 消息里的梗、术语、文化相关说法旁边有个小标记，点开能看解释。这对你有多大用？　`R2`
*Small markers on slang, terms and cultural expressions; tap to see an explanation. How useful?*（`rc_feat_annot`）1 完全没用 — 5 非常有用

**RC20\*【单选】** 你希望解释写多细？　`R2`
*How detailed should explanations be?*（`rc_annot_depth`）
- 1 一句话说清意思 *One line* / 2 意思加一个例子 *Meaning plus an example* / 3 意思、例子和文化背景 *Meaning, example and cultural background* / 4 根据我的外语水平自动调整 *Adjust to my level automatically* / 5 我自己每次选 *I choose each time*

**RC21\*【量表 1–5】** **私下问 AI：** 对某条消息私下问 AI“他这句话到底什么意思”，对方完全看不到。你会用吗？　`R5`
*Privately ask the AI "what did they really mean?", invisible to the other person. Would you use it?*（`rc_feat_privateask`）1 一定不会 — 5 一定会

**RC22\*【量表 1–5】** **误会提示：** 你回复之前，如果你的理解和对方的意思可能对不上，AI 私下提醒你，并建议怎么确认。这对你有多大用？　`R6`
*Before you reply, if your reading may not match what they meant, the AI privately flags it and suggests how to check. How useful?*（`rc_feat_misread`）1 完全没用 — 5 非常有用

**RC23\*【量表 1–5】** **群词典：** 每个群有一份 AI 自动收集、成员可改的“术语和梗词典”。你会去查吗？　`R4`
*A group glossary of terms and slang, built by the AI and editable by members. Would you use it?*（`rc_feat_glossary`）1 完全不会 — 5 一定会

**RC24\*【单选】** **语音对语音：** 对方说他的母语，你听到的是你母语的语音。你最希望听到的是？　`R8`
*Voice-to-voice: they speak their language, you hear yours. What would you want to hear?*（`rc_v2v_pref`）
- 1 对方的声音，并保留他的语气 *Their voice and tone* / 2 标准声音，但保留他的语气和情绪 *A standard voice keeping their tone* / 3 标准声音读出译文就行 *A standard voice reading the translation* / 4 我只要文字 *Just text*

**RC25\*【量表 1–5】** 听翻译后的语音时，同时在屏幕上看到原文和译文，对你有多重要？　`R8`
*When listening to translated audio, how important is seeing the original and the translation on screen?*（`rc_v2v_text`）1 完全不重要 — 5 非常重要

---

## 第六部分：边界与信任　*Boundaries and trust*

**RC26\*【矩阵量表 1–5】** 你多大程度同意下面的说法？1 完全不同意 — 5 完全同意　`T`

| 变量 | 说法 |
| --- | --- |
| `rc_trust_wanttoknow` | 如果对方的话被 AI 改得更礼貌了，我想知道 *If the AI made their message more polite, I want to know* |
| `rc_trust_lesstrust` | 知道一句话被 AI 改过，我会更不信任它 *Knowing a message was AI-edited makes me trust it less* |
| `rc_trust_bias` | 我担心 AI 会用某一种文化的标准去解释对方的话 *I worry the AI explains their words through one culture's lens* |
| `rc_trust_sharable` | AI 给我的解释，让对方也看到也没关系 *It's fine if the other person sees the AI's explanation to me* |
| `rc_trust_readall` | 为了翻得更准，我愿意让 AI 读整段聊天记录 *I'd let the AI read the whole chat to translate better* |

**RC27\*【单选】** 对方的消息被 AI 改到哪一步，你会觉得“这已经不是他本人的意思了”？　`T`
*At what point would an AI rewrite of their message stop being what they meant?*（`rc_rewrite_line`）
- 1 换了任何一个词就算 / 2 **改了语气**就不是了 / 3 **改了句子结构或顺序**就不是了 / 4 **增加或删掉了信息**才不是 / 5 只要我最后理解对了就行
（选项与说话方问卷 SP28 一致，便于比较两方的界线是否一样。）

**RC28\*【单选】** AI 给出的解释和提醒，哪些只给自己看、哪些双方都能看到，应该由谁决定？　`T`
*Who should decide which AI explanations are private and which both sides can see?*（`rc_visibility_owner`）
- 1 提问或收到提醒的人自己决定 / 2 说话的人决定 / 3 双方都同意才公开 / 4 群主或管理员统一设置 / 5 产品定好默认规则
（选项与 SP29 一致。）

**RC29【填空，选答】** 读懂不同母语的人的消息时，你最希望工具帮你做的一件事是什么？你最担心它做错什么？（`rc_open_wish`）

---

**结束页：** 同说话方问卷。
