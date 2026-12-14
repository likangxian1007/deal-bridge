---
title: 会话记忆
desc: 言外的五种能力共享同一份会话记忆：成员档案、关系、词典、滚动摘要和最近 20 条原文；标注密度按读者对原文语言的水平分五级。
group: 言外协调者
order: 40
---

言外不是一个一直在跑的 agent，而是一组由事件触发的能力：个性化渲染、误会检测、私下问答、发送前检查、语音整理。它们之所以表现得像"同一个了解这个群的人"，是因为每次调用模型时都带上同一份会话记忆。这份记忆不存在任何地方，而是每次调用时由 `server/src/coordinator/context.ts` 现场拼出来的一段文本 [[server/src/coordinator/context.ts:1-2]]。

用户能感受到的效果：改了自己的档案或关系，下一条消息的译文和标注就会跟着变；群里约定过的词，后面的译文都按约定翻；聊了很久之后，言外仍然记得前面定下的事和大家的称呼习惯。

## memoryBlock：记忆的五个部分

`memoryBlock` 依次输出会话概况、成员档案、群词典、早先对话的摘要、最近的消息原文 [[server/src/coordinator/context.ts:83-101]]：

```code server/src/coordinator/context.ts:83-101
```

以演示数据里的课题组为例，拼出来大致是这样（示意，消息 id 和部分内容已省略）：

```text
## Conversation
Group chat "首尔×上海 联合课题组" with 4 members.

## Members (profiles are self-reported)
- kk [id=u_kk] native=zh, region=中国·上海
  other languages: en: fluent, ko: beginner
  background: 复旦本科生，95 后，常用网络流行语
  relations: kk is 지민's junior (friendly); kk is Lucas's peer (friendly); kk is Yuki's peer (friendly)
- 지민 [id=u_jimin] native=ko, region=韩国·首尔
  ...

## Group glossary (agreed meanings; follow them)
- "SNA" [term, member-locked: MUST follow] zh: 社会网络分析（Social Network Analysis），本课题的主要方法 | ko: ... | en: ... | ja: ...

## Summary of earlier conversation
(none yet)

## Recent messages, oldest first (original text as written)
[...] 지민: 다들 발표 자료 준비하느라 수고하셨습니다! 내일 회의 전에 한 번 더 맞춰봐요.
[...] kk: 我刚看了 Lucas 做的那版 PPT，绝绝子！数据那页 yyds
```

下面逐个说明每部分怎么来的。

## 成员档案：describeMember

每个成员一段，包括母语、地区、其他语言水平、背景、与群里其他人的关系、对解释深度的偏好 [[server/src/coordinator/context.ts:19-40]]。

- 语言水平只列母语以外的语言，没有就写 `none` [[server/src/coordinator/context.ts:20-23]] [[server/src/coordinator/context.ts:33]]。
- 关系只列出本人填写过、且对方也在这个会话里的那几条 [[server/src/coordinator/context.ts:24-30]]。关系是单向自填的，A 说自己是 B 的后辈，不代表 B 填了自己是 A 的前辈；两人的说法都会出现在档案里，由模型综合判断。
- 小节标题明确写着 "profiles are self-reported"，提醒模型这些是成员自报的，不是事实。

渲染和发送前检查还会为每个接收方单独附一行关系说明，由 `relationLine` 生成，同时给出英文和中文两种表述 [[server/src/coordinator/context.ts:42-46]]。没填关系时写 "relation unknown"，模型会按原文的语气处理语域。

## 群词典：glossaryBlock

列出所有未删除的词条，每条带类型和各语言释义；成员改过（锁定）的条目额外标注 `member-locked: MUST follow` [[server/src/coordinator/context.ts:52-63]]。系统提示词里也有对应的总原则："遵循群词典，成员锁定的条目具有约束力" [[server/src/coordinator/prompts.ts:11]]。

这是让术语在整段对话里保持一致的主要手段。比如演示数据里 Lucas 锁定了 `SNA` 的释义，之后任何消息里出现 SNA，译文和解释都按这个释义来。词典本身如何积累见 [个性化渲染](/engineering/rendering) 中的"词典候选收录"一节，成员编辑、锁定和回滚见 [群词典](/engineering/glossary)。

## 摘要与最近原文

- **摘要**：直接取 `conv.summary`，还没有时写 `(none yet)`。摘要由后台按消息数量滚动更新，详见 [滚动摘要](/engineering/summary)。
- **最近原文**：`recentBlock` 取最近 `CONTEXT_MESSAGES` 条消息（默认 20）[[server/src/config.ts:36]]，按时间从旧到新排列 [[server/src/coordinator/context.ts:72-81]]。

每条消息由 `messageLine` 格式化为 `[消息id] 作者名 [voice] (replying to 消息id): 原文` [[server/src/coordinator/context.ts:65-70]]。注意这里放的**永远是原文**，不是任何人看到的译文。模型自己读多语言原文，避免"译文的译文"带来的误差累积，也不偏向任何一个成员的语言视角。带上消息 id 是为了让误会检测能指出"误读的是哪一条"（`about_message_id`）。

`upToId` 参数决定窗口的终点：传入时只取这条消息**之前**的消息，不含它本身和之后的 [[server/src/coordinator/context.ts:75-78]]。渲染和误会检测都传当前消息的 id，所以对一条旧消息点重试时，模型看到的仍然是它发出时的上下文，而不是之后的对话。

## 谁在读这份记忆

| 能力 | 用法 | 出处 |
|---|---|---|
| [完整个性化渲染](/engineering/rendering) | `memoryBlock(conv, { upToId: m.id })` | [[server/src/coordinator/index.ts:119]] |
| [误会检测](/engineering/misunderstanding) | `memoryBlock(conv, { upToId: m.id })` | [[server/src/coordinator/index.ts:397]] |
| [私下问答](/engineering/ask) | `memoryBlock(conv)`，含最新消息 | [[server/src/coordinator/index.ts:485]] |
| [发送前检查](/engineering/precheck) | `memoryBlock(conv)`，含最新消息 | [[server/src/coordinator/index.ts:535]] |
| [语音整理](/engineering/voice) | `memoryBlock(conv)`，含最新消息 | [[server/src/voice/index.ts:80]] |
| 快速首译 | 只用 `recentBlock(conv, m.id, 6)`，最近 6 条，不带档案和词典 | [[server/src/coordinator/index.ts:284]] |

快速首译刻意不读完整记忆：它的目标是一两秒内给出一个能看的译文，提示词越短越快（见 [个性化渲染](/engineering/rendering)）。

## explainPolicy：按外语水平分级的标注策略

同一句话，对完全不会中文的人和中文日常够用的人，需要解释的地方完全不同。渲染时，服务端为每个接收方单独计算一段"标注策略"，附在提示词里该接收方那一行的后面 [[server/src/coordinator/index.ts:111-116]]。

策略由接收方对**原文语言**的水平决定 [[server/src/coordinator/context.ts:103-120]]：

```code server/src/coordinator/context.ts:103-120
```

整理成表：

| 读者对原文语言的水平 | 标注哪些 | 解释深度 |
|---|---|---|
| `none` 不会 | 梗、术语、文化、语气、敬语 | 详细（2 到 4 句），附例句和怎么回应；短的关键短语附罗马字读音 |
| `beginner` 入门 | 梗、术语、文化、语气、敬语 | 详细，附例句、使用场合和罗马字读音 |
| `daily` 日常 | 梗、文化相关说法、言外之意 | 1 到 2 句，有对应说法时类比读者母语里的说法 |
| `fluent` 流利 | 只标言外之意和强文化相关的说法 | 一行 |
| `native` 母语 | 不标，群内特有术语除外 | — |

几点细节：

- 水平通过 `levelOf` 查询，没填过的语言一律按 `none` 处理 [[shared/types.ts:367-371]]。
- 用户在档案里设置了 `explainDepthOverride` 时，在策略末尾追加一句"读者要求比默认更详细 / 更简略" [[server/src/coordinator/context.ts:117-118]]，具体怎么调由模型把握。
- 这里的"原文语言"用的是本地按字符区段猜出的语言 `guess`，而不是模型返回的 `source_lang` [[server/src/coordinator/index.ts:84]] [[server/src/coordinator/index.ts:114]]，因为策略要在调用模型之前写进提示词。对于中英混写的消息，猜测结果以汉字为主时判为中文 [[server/src/coordinator/lang.ts:22]]。
- 与原文语言相同母语的成员根本不在翻译目标里 [[server/src/coordinator/index.ts:75-77]]，所以 `native` 这一档只在成员把某门非母语的水平填成 `native` 时才会用到。

以演示数据为例，kk 发的中文消息：지민 的中文是 `daily`，Lucas 和 Yuki 是 `beginner`，所以 지민 只会看到"绝绝子""yyds"这类梗的简短说明，而 Lucas 和 Yuki 会看到更详细的解释和读音。反过来，지민 发的韩语消息对 kk 是 `beginner`，对 Lucas 和 Yuki 是 `none`。

> [!note] 与设计文档的差异
> [设计文档 §7.1](/design/design#71-个性化渲染的规则) 的分级表从"入门"开始，实现多了一档 `none`。另外，`none` 和 `beginner` 两档的策略文本里没有列出"言外之意"，而 `daily` 及以上才列出。系统提示词对言外之意类标注另有要求（必须给出备选解读）[[server/src/coordinator/prompts.ts:26]]，但策略本身并未要求对低水平读者标注言外之意。

## 共同立场

所有能力的系统提示词都以同一段 `STANCE` 开头：言外不是群成员，不在聊天里发言；判断要以上下文和成员档案为依据；文化对称，不把任何一种文化当作默认；不添加说话人没有表达的礼貌、情绪或内容；遵循群词典 [[server/src/coordinator/prompts.ts:4-11]]。记忆提供事实，这段立场约束模型怎么使用这些事实。

## 设计取舍

**每次现拼，不做缓存。** 改档案、改词典之后，下一次调用立刻生效，不存在缓存失效的问题；也没有一份"AI 自己的笔记"会和成员看到的事实不一致。代价是每次调用都重复发送全部档案和词典，提示词长度随成员数和词典大小增长。当前词典进提示词时没有条数上限，会话里收录的词越多，每次调用越贵、越慢。

**只给原文，不给译文。** 模型需要能读懂会话里出现的所有语言，这对主流大模型不是问题；好处是不会把某一次翻译的错误带进后面的上下文。

**档案自报、照单全收。** [设计文档 §12](/design/design#12-设计中的伦理取舍报告讨论部分的设计侧依据) 已经指出：档案错了，语域和解释也会错。代码里唯一的应对是在提示词里标明"self-reported"，没有做任何校验或推断。
