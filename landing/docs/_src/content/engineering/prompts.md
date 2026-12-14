---
title: 提示词设计
desc: 四种面向用户的能力共用一段立场声明，每个提示词都约定严格的 JSON 输出；模型只负责引用原话，位置由代码计算，解释从读者的文化出发。
group: 模型
order: 160
---

言外的行为大部分写在提示词里。协调者的五个系统提示词都在 `server/src/coordinator/prompts.ts`，语音整理的提示词在 `server/src/voice/polish-prompt.ts`。它们都用英文写成，但每个面向用户的字段都明确规定用谁的母语输出。

这页讲三件事：所有能力共用的立场声明 `STANCE`；每个提示词约定的 JSON 输出以及代码怎么接住它；两条贯穿始终的原则，即"模型引用原话、代码算位置"和"文化对称"。模型怎么调用见 [模型接入与推理强度](/engineering/models)。

## 输入的组织方式

每次调用只有一条 system 和一条 user 消息。system 是下面这些固定的提示词；user 是现拼的上下文，开头几乎都是同一份会话记忆 `memoryBlock`：会话类型、成员档案（母语、地区、各语言水平、背景、关系）、群词典、滚动摘要、最近若干条原文（[[server/src/coordinator/context.ts:83-101]]）。之后再接这次任务特有的段落，例如渲染时的接收方列表和每人的标注策略（[[server/src/coordinator/index.ts:111-135]]），发送前检查时的草稿和"改写必须用草稿语言"的再次提醒（[[server/src/coordinator/index.ts:534-544]]）。

固定规则放 system，可变事实放 user。这样同一个能力的规则不随会话变化，模型每次看到的差异只是事实本身。

## 共同立场：STANCE

```code server/src/coordinator/prompts.ts:4-11
```

渲染、发送前检查、误会检测、私下问答这四个面向用户的提示词都以 `${STANCE}` 开头（[[server/src/coordinator/prompts.ts:13]]、[[server/src/coordinator/prompts.ts:37]]、[[server/src/coordinator/prompts.ts:53]]、[[server/src/coordinator/prompts.ts:66]]）。它规定了言外是谁、不做什么：

- **隐形**：不是聊天成员，从不在聊天里发言。对应设计里"不做群里会说话的机器人"的结论（[[docs/design.md:98]]）。
- **有据**：判断要基于对话上下文和成员自填的档案、关系。
- **文化对称**：没有默认文化，用"在 X 文化里通常意味着……"的句式，给出其他读法，如实说明把握程度。
- **不加不减**：不添加说话人没表达的礼貌、情绪或内容，不软化也不加重，保留说话人的口吻、emoji 和语气强度。
- **服从词典**：遵循群词典，成员锁定的条目必须照用。

滚动摘要的提示词 `SUMMARY_SYSTEM` 没有带 `STANCE`（[[server/src/coordinator/prompts.ts:73-75]]），因为摘要是言外的内部记忆，不直接给人看。语音整理的 `POLISH_SYSTEM` 也是独立写的，但同样要求"不添加新内容"（[[server/src/voice/polish-prompt.ts:13]]）。

## 各能力的输出契约

每个提示词结尾都是 `Return ONLY JSON:` 加一个完整的示例对象。代码用 `chatJSON` 拿回对象后，不直接信任，而是逐字段归一化。

| 能力 | 提示词 | 顶层字段 | 调用与解析 |
|---|---|---|---|
| 个性化渲染 | [[server/src/coordinator/prompts.ts:13-35]] | `source_lang`、`langs`、`renderings[]`、`glossary_candidates[]` | [[server/src/coordinator/index.ts:166-240]] |
| 发送前检查 | [[server/src/coordinator/prompts.ts:37-51]] | `risk`、`issues[]`、`rewrite`、`draft_preview`、`rewrite_preview`、`meaning_check`、`register_notes` | [[server/src/coordinator/index.ts:545-556]] |
| 误会检测 | [[server/src/coordinator/prompts.ts:53-64]] | `suspected`、`confidence`、`about_message_id`、`topic`、`misreader_id`、`speaker_id`、`to_misreader`、`to_speaker` | [[server/src/coordinator/index.ts:406-428]] |
| 私下问答 | [[server/src/coordinator/prompts.ts:66-71]] | `answer`、`suggestion` | [[server/src/coordinator/index.ts:499-502]] |
| 滚动摘要 | [[server/src/coordinator/prompts.ts:73-75]] | `summary` | [[server/src/coordinator/index.ts:572-583]] |
| 语音整理 | [[server/src/voice/polish-prompt.ts:5-19]] | `text`、`removed[]`、`notes` | [[server/src/voice/index.ts:97-115]] |

另外有一个写在调用处的短提示词：快速首译只要求返回 `recipient_id → 译文` 的映射（[[server/src/coordinator/index.ts:286-287]]）。降级直译和实验对照组用 `chat` 而不是 `chatJSON`，提示词要求"只输出译文"，直接取纯文本（[[server/src/coordinator/index.ts:308-317]]、[[server/src/coordinator/index.ts:352-358]]）。

### 个性化渲染

一次调用为所有需要翻译的接收方各出一份。每份 rendering 包含 `text`（译文）、`register`（语域标签，如 해요체、丁寧語、casual）、`register_note`（只在语域选择出乎发送者意料时，用**发送者**母语写一句说明，汉语、英语这类没有敬语语法的目标语言填 null）和 `annotations`（[[server/src/coordinator/prompts.ts:17-28]]）。

每条标注的 `kind` 只能是六类之一；`title`、`short` 用**读者**母语写；`readings` 给出多种可能含义和高 / 中 / 低把握，主读法在前。代码侧的兜底：

- `kind` 不在六类内时归一化，模型常写的 `idiom` 归为 `culture`，`implied` 归为 `subtext`，其他一律 `culture`；`confidence` 非法时按 `medium`（[[server/src/coordinator/index.ts:24-27]]）。
- 没有 `anchor` 的标注直接丢弃（[[server/src/coordinator/index.ts:188]]）。
- 某个接收方没拿到 `text`，标记为 `error`，不影响其他人（[[server/src/coordinator/index.ts:183-186]]）。
- 词典候选每条消息最多收 4 条，词条超过 40 字符跳过，成员删除过的不复活，成员锁定的只写入 `suggestion` 等人确认（[[server/src/coordinator/index.ts:242-255]]）。

标注密度和解释深度不写在 system 里，而是按"读者对原文语言的水平"逐人生成一段 `Annotation policy` 放进 user（[[server/src/coordinator/context.ts:103-120]]）。渲染的完整流程见 [个性化渲染](/engineering/rendering)。

### 发送前检查

所有说明文字用**发送者**母语，`draft_preview` / `rewrite_preview` 用各接收方母语，展示"对方实际会看到什么"。提示词用 `CRITICAL` 强调改写必须和草稿同语言，因为改写是发送者自己要发出去的话，翻译由系统之后再做（[[server/src/coordinator/prompts.ts:45]]）。这条在 user 消息里又按 `guessLang` 的结果重复了一遍（[[server/src/coordinator/index.ts:542]]），实践中这是最容易出错的一点。

代码侧：`risk` 不合法时按 `none`，`issues` 里没有 `problem` 的条目丢弃，蛇形字段转成驼峰字段返回给前端（[[server/src/coordinator/index.ts:546-556]]）。缓存和卡片的完整流程见 [发送前检查](/engineering/precheck)。

### 误会检测

输出有两种形状：没发现时 `suspected: false`，发现时给出被误读的消息、话题、谁误读了谁，以及分别给两个人的私下提示（[[server/src/coordinator/prompts.ts:58-64]]）。两条提示各自用当事人的母语写，`suggestion_preview` 则用对方的母语，让人知道自己的澄清在对方眼里是什么样。

提示词要求"至少中等把握才报告"，代码里又独立检查一遍：不是 `suspected` 或把握为 `low` 的直接丢弃；误读者和说话人必须都存在且不是同一人；同一对成员在同一条消息或同一话题上只提示一次（[[server/src/coordinator/index.ts:413-428]]）。已经提示过的话题也会写进 user 消息的 `Already flagged` 段，让模型自己避开（[[server/src/coordinator/index.ts:402-403]]）。去重规则的细节见 [误会检测](/engineering/misunderstanding)。

## 为什么 anchor 必须是译文子串

标注是贴在**读者看到的译文**上的，不是贴在原文上：读者可能完全不懂原文语言，标在原文上他看不到位置。所以提示词规定 `anchor` 必须逐字复制自模型自己写的 `text`，并且尽量短；原文里对应的词另放在 `source` 字段（[[server/src/coordinator/prompts.ts:22-23]]）。

位置不让模型给。大模型数字符下标很不可靠，尤其是中日韩文字和混排文本。代码拿到 `anchor` 后自己在译文里找：

```code server/src/coordinator/index.ts:68-73
```

先精确匹配，找不到再忽略大小写匹配，命中后用译文里的原样片段覆盖 `anchor`；仍找不到时 `start/end` 记为 -1，标注保留但不在正文里高亮（[[server/src/coordinator/index.ts:190-199]]，字段约定见 [[shared/types.ts:64-68]]）。

渲染出来大致是这样（示意，非真实模型输出）：

```render
{"who": "Yuki → kk", "text": "图表的颜色请让我再考虑一下。", "marks": [
  {"anchor": "再考虑一下", "kind": "subtext", "title": "委婉保留", "short": "日语「検討させてください」常用来委婉表示不太认同，不一定真的会再考虑"}
]}
```

同样的"模型引用、代码定位"在别处也用了：发送前检查的 `span` 要求是草稿里的原话（[[server/src/coordinator/prompts.ts:44]]）；语音整理要求被删片段"按它在原始转写里出现的样子"逐条列出，位置由 `locateRemoved` 计算（[[server/src/voice/polish-prompt.ts:17]]，见 [语音整理与语音对语音](/engineering/voice)）。

这样做的代价：同一个短语在译文里出现多次时，`indexOf` 总是标到第一次出现的位置。

## 文化对称

设计目标 G5 要求"不把任何一种文化当默认基准"（[[docs/design.md:89]]），具体做法见设计文档的伦理取舍一节（[[docs/design.md:357]]）。提示词里落实为几处具体要求：

- **从读者的文化出发解释**。渲染要求"从读者的文化立场写解释，有对应说法时和读者文化里的对应说法比较"（[[server/src/coordinator/prompts.ts:28]]）；日常水平读者的标注策略也要求类比读者母语里的说法（[[server/src/coordinator/context.ts:112]]）。同一句中文，给韩国读者和给美国读者的解释是两套类比，而不是一份以中文为基准的说明。
- **给其他读法，但不编造**。言外之意和语气类标注必须至少附一个真正说得通的其他读法；其他类别只在语境里确实可能时才加，"不要编造牵强的反讽读法"（[[server/src/coordinator/prompts.ts:26]]）。私下问答同样要求不确定时给出多种读法和把握程度（[[server/src/coordinator/prompts.ts:69]]）。
- **语域按关系定，不按文化刻板印象定**。用 존댓말 还是 반말、敬語 还是 タメ口，看的是说话人和这位接收方的关系以及说话人自己的语气：后辈对前辈用敬语，平辈随意就保持随意（[[server/src/coordinator/prompts.ts:19]]）。
- **不替人"文明化"**。发送前检查要求校准："普通的友好消息风险为 none，不要管文风，不要因为平辈之间随意就标记"（[[server/src/coordinator/prompts.ts:40]]）。误会检测要求保守，没有具体文本证据不报，措辞用"可能 / 大概"（[[server/src/coordinator/prompts.ts:56]]、[[server/src/coordinator/prompts.ts:59]]）。

## 设计取舍

- **"不加不减"与"调语气"的边界**。`STANCE` 禁止软化或加重，但发送前检查会给改写、语音整理会按场合轻调语气。区别在于这两处都发生在**发送前**、改的是说话人自己的草稿，结果要经说话人确认：发送前检查附带意思守恒检查，语音整理在调了语气时用 `notes` 告诉说话人（[[server/src/voice/polish-prompt.ts:18]]）。这对应设计的规则：AI 改写只在发送前、经发送者点选后生效（[[docs/design.md:182]]）。发送后的渲染只翻译和加注，不改语气。
- **阈值写两遍**。把握程度、去重这类关键约束在提示词里说一次，在代码里再强制一次。提示词让模型少产出噪音，代码保证模型不听话时也不会打扰用户。
- **共享前缀的成本**。`STANCE` 每次调用都要重复发送，换来的是四种能力口径一致。如果以后要压 token，这段是最不该删的。
