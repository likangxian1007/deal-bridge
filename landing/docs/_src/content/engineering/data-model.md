---
title: 数据模型
desc: shared/types.ts 里的十个核心类型逐个说明：原文写入后不改，译文、标注、词典收录和私下提示都是挂在消息 id 上的派生物。
group: 总览
order: 30
---

言外的数据模型全部定义在 `shared/types.ts`，服务端和 Web 客户端共用 [[shared/types.ts:1-2]]。这页逐个说明其中的核心类型、字段含义、谁写谁读，以及它们在 `data/db.json` 里怎么存。

先记住一条主线：**消息的原文是事实，其余都是派生物**。译文、标注、词典收录、语音合成、误会提示都能从原文加上下文重新算出来，它们通过消息 id 挂回原文，丢了可以重算，错了可以重来，但谁都不能改原文。

## 存储布局

内存里只有一个库对象，按 id 建索引 [[server/src/store.ts:11-17]]：

```code server/src/store.ts:11-17
```

- `users`、`conversations` 是 id 到对象的映射。
- `messages` 按会话 id 分组，每组按时间顺序排列。没有单独的消息索引，按 id 找消息要遍历所有会话 [[server/src/store.ts:80-86]]。
- `insights`（私下提示）是一个扁平数组，读取时按 `userId` 过滤 [[server/src/store.ts:92]]。
- 词典没有单独的表，直接嵌在 `Conversation.glossary` 里。
- 译文 `Rendering` 也没有单独的表，嵌在 `Message.renderings` 里。

## User：成员档案

```code shared/types.ts:26-40
```

- `nativeLang` 是语言代码（`zh`、`ko`、`en`、`ja` 等），决定这个人收到的译文是什么语言，也决定谁需要翻译：与原文语言相同的成员不翻译（见 [个性化渲染](/engineering/rendering)）。
- `levels` 记录对其他语言的水平，取值 `none / beginner / daily / fluent / native` [[shared/types.ts:4]]。查询时走 `levelOf`：母语恒为 `native`，没填的语言视为 `none` [[shared/types.ts:367-371]]。这个水平决定标注密度和解释深度（见 [会话记忆](/engineering/memory)）。
- `relations[otherUserId]` 记录"我相对于对方是什么"，是单向的，各自填写。
- `explainDepthOverride` 让用户覆盖默认的解释深度（更详细 / 更简略）。
- `culture` 是自由文本，原样放进提示词。

所有字段都是自填的。服务端创建用户时只校验 `name` 和 `nativeLang` 必填 [[server/src/index.ts:49-67]]，修改时按白名单覆盖字段 [[server/src/index.ts:69-77]]。

## Relation：关系

```code shared/types.ts:20-24
```

`kind` 是前辈 / 同辈 / 后辈，`closeness` 是正式 / 友好 / 亲密 [[shared/types.ts:14-18]]。注释说明了方向：存在 `from.relations[to.id]` 上，表示 from 是 to 的什么。设计文档把 Relation 画成独立实体（带 `from`、`to`），实现里改为嵌在 User 上，读取时由 `relationLine` 拼成中英双语的一行放进提示词 [[server/src/coordinator/context.ts:42-46]]。

关系主要影响语域选择：一位后辈写给前辈的消息，译成韩语时会用敬语。

## Message：消息与不可变原文

```code shared/types.ts:130-150
```

字段按"谁写"可以分成三组：

| 组 | 字段 | 写入方 |
|---|---|---|
| 原始事实 | `id`、`convId`、`authorId`、`createdAt`、`original.text`、`sentVia`、`voice`、`replyTo`、`senderNote`、`aiAssisted` | 发送时由服务端根据 `send` 帧写入 [[server/src/index.ts:410-422]] |
| 识别结果 | `original.lang`、`original.langs` | 言外渲染时补上：先用本地猜测，再用模型返回值覆盖 [[server/src/coordinator/index.ts:84-85]] [[server/src/coordinator/index.ts:167-169]] |
| 派生物 | `renderings`、`collected`、`sharedNotes` | 渲染、词典收录、分享操作 |

`aiAssisted` 只在发送者采纳了发送前检查的改写时才有。这是唯一允许 AI 影响原文措辞的途径，而且发生在发送之前，由发送者点选。

### 编辑产生新版本

原文 `original.text` 写入后不再原地修改。作者编辑消息时，服务端把当前原文推入 `versions`，再写入新的 `original`，清空全部译文并重新渲染 [[server/src/index.ts:320-333]]：

```code server/src/index.ts:325-331
```

消息 id 不变，所以所有挂在这条消息上的派生物（私下提示、词典来源、评估事件）仍然指向它；旧版本的文字留在 `versions` 里可追溯。

> [!warn] 已知限制
> `versions` 里每一项的 `createdAt` 取的是消息的 `createdAt`，而消息的 `createdAt` 在编辑时并不更新，所以所有历史版本记录的都是最初发送时间，看不出每次编辑发生在什么时候。另外，只有作者本人能编辑，判断依据是请求体里的 `userId` [[server/src/index.ts:323]]。

## Rendering：每个接收方一份译文

```code shared/types.ts:82-100
```

`Message.renderings` 以接收方 id 为键。一条消息在一个四人群里最多有三份 Rendering。状态 `status` 有四种 [[shared/types.ts:80]]：

- `pending`：在等模型。
- `done`：有译文。此时还可能带两个标志：`refining` 表示这是快速首译，完整带标注的版本还在路上；`fallback` 表示完整渲染失败，这是降级直译。
- `error`：失败，`error` 字段写原因。
- `same-lang`：接收方母语与原文语言相同，直接看原文，没有译文也没有标注。

`register` 是语域标签（如 `해요체`），`registerNote` 是写给**发送者**看的透明说明（如"已按敬语译出，因为 지민 是你的前辈"）。`modelVersion` 记录生成它的模型，方便评估时区分。`tts` 由语音模块在渲染完成后补上 [[server/src/voice/index.ts:138]]。

推送时服务端按观看者过滤：作者看得到全部 Rendering（用于"对方视角预览"），接收方只拿到自己那一份 [[server/src/hub.ts:36-45]]，详见 [实时推送与可见性](/engineering/realtime)。

## Annotation：标注

```code shared/types.ts:61-78
```

- `kind` 六选一：网络梗、术语、文化、语气、敬语、言外之意 [[shared/types.ts:42-51]]。
- `anchor` 是**译文**里的一段原样子串，`start` / `end` 是服务端算出的位置，找不到时为 -1。`source` 是它在原文里对应的词。
- `explanation` 分层：`short` 一行，`detail`、`example`、`pronunciation` 按接收方水平可有可无。
- `readings` 是多种可能的解读，每种带把握程度 `high / medium / low` [[shared/types.ts:53-59]]，主解读在前。言外之意和语气类标注要求至少给出一种备选解读。
- `glossaryId` 指向相关的词典条目。
- `visibility` 默认 `self`。接收方可以把某条标注分享给全群，此时服务端把它改为 `conversation`，并复制一份到 `Message.sharedNotes` 里，让其他成员也能看到 [[server/src/index.ts:298-311]]。

## GlossaryEntry：群词典条目

```code shared/types.ts:161-179
```

- `meanings` 按语言代码给出释义，一个条目同时服务所有成员。
- `source` 区分 AI 收录和成员添加。成员改过的条目写入 `lockedBy`，之后 AI 只能往 `suggestion` 里放建议，不能覆盖 [[server/src/coordinator/index.ts:251-253]]。
- 每次修改 `version` 加一，并在 `history` 里追加一份快照 [[shared/types.ts:152-159]]。修改接口可带 `baseVersion`，不一致时返回 409 和当前内容 [[server/src/index.ts:238]]。
- 删除是软删除（`removed: true`），AI 之后不会再把同一个词收录回来 [[server/src/coordinator/index.ts:250]]。
- `fromMessageId` 记录这个词是从哪条消息里自动收录的。

编辑、回滚和冲突处理的完整流程见 [群词典](/engineering/glossary)。

## Conversation：会话

```code shared/types.ts:198-211
```

- `glossary` 是这个会话的词典，见上一节。
- `settings` 里 `discloseAiRewrite` 决定接收方能否看到"经 AI 调整"标记 [[server/src/hub.ts:43]]，`autoCollectGlossary` 决定渲染时是否自动收录，`condition` 是实验条件（见 [实验条件 A/B/B'](/engineering/experiment)）[[shared/types.ts:187-196]]。
- `summary` / `summaryUpTo` 是言外的内部记忆，见 [滚动摘要](/engineering/summary)。
- `nudgeKeys` 记录已经发过的误会提示（成员对 + 消息 + 话题），保证同一件事只提示一次 [[server/src/coordinator/index.ts:418-427]]。

## Insight：只给一个人看的 AI 输出

```code shared/types.ts:214-231
```

设计文档里的"私下问答"（PrivateQA）和"误会提示"（Nudge）在实现里合并成一个类型，用 `kind` 区分：

- `ask`：成员私下问言外。创建时 `status` 为 `pending`、`answer` 为空，模型回答后改为 `shown` 或 `error` [[server/src/coordinator/index.ts:467-477]] [[server/src/coordinator/index.ts:500-506]]。
- `misunderstanding`：误会提示。同一次检测可能产生两条，一条给可能误解的一方（`role: 'misreader'`），一条给原说话人（`role: 'speaker'`），内容和建议各不相同 [[server/src/coordinator/index.ts:430-447]]。`suggestionPreview` 是对方读到这条澄清建议时会看到的译文。

Insight 只推送给 `userId` 本人 [[server/src/hub.ts:63-65]]，启动时也只返回本人的 [[server/src/index.ts:90]]。用户点"填入"或"忽略"后，状态改为 `inserted` / `dismissed`，并记一条评估事件 [[server/src/index.ts:172-189]]。两种 Insight 的生成逻辑分别见 [私下问答](/engineering/ask) 和 [误会检测](/engineering/misunderstanding)。

## PrecheckResult：发送前检查结果

```code shared/types.ts:233-252
```

这是唯一**不入库**的 AI 输出：它通过 `POST /api/precheck` 直接返回给发送者 [[server/src/index.ts:149-159]]，只在内存里按"会话 + 发送者 + 草稿全文"缓存 5 分钟，最多 200 条 [[server/src/coordinator/index.ts:516-527]]。原因很简单：草稿还没发出去，不属于会话历史。

- `risk` 四级，`issues` 逐条说明问题、原因和影响的接收方。
- `rewrite` 是用发送者自己的语言写的改写；`draftPreview` / `rewritePreview` 是每个接收方会看到的译文，用于"对方视角预览"。
- `meaningCheck` 列出改写保留了什么、改变了什么，意图有变时给出 `warning`。

详见 [发送前检查](/engineering/precheck)。

## VoiceInfo：语音消息的附加信息

```code shared/types.ts:102-128
```

语音消息发送时 `sentVia` 为 `voice`，`voice` 字段携带录音地址、原始转写 `rawTranscript`、整理后的 `cleanedText`，以及被删片段 `removedSpans`。每个被删片段记录它在**原始转写**里的起止位置和删除原因（口癖、说错重来、重复、其他），界面据此逐段恢复。位置由服务端在整理后计算 [[server/src/voice/index.ts:48-61]]，这个函数有单元测试覆盖 [[server/test/unit.test.ts:19-31]]。

`emotion` 和 `prosody`（语速、音高、能量）由 ASR 提供方给出，合成语音时作为风格参数传给 TTS [[server/src/voice/index.ts:124]]。语音链路见 [语音](/engineering/voice)。

## 派生物如何挂在消息 id 上

| 派生物 | 关联方式 | 出处 |
|---|---|---|
| 每个接收方的译文与标注 | `Message.renderings[recipientId]` | [[server/src/coordinator/index.ts:213-222]] |
| 本条消息新收录的词条 | `Message.collected`（词条名列表）与 `GlossaryEntry.fromMessageId` | [[server/src/coordinator/index.ts:172-173]] [[server/src/coordinator/index.ts:270]] |
| 分享给全群的标注 | `Message.sharedNotes` | [[server/src/index.ts:306]] |
| 误会提示、私下问答 | `Insight.messageId` | [[server/src/coordinator/index.ts:436]] [[server/src/coordinator/index.ts:472]] |
| 合成语音文件 | 文件名 `tts-<消息id>-<接收方id>` | [[server/src/voice/index.ts:136]] |
| 评估事件 | `EvalEvent.messageId` | [[shared/types.ts:279-290]] |

重新渲染（手动重试或编辑后）会整体覆盖 `renderings`，但不会动原文；已经收录的词条和已经发出的私下提示不会撤回。

## 与设计文档的差异

[设计文档 §6](/design/design#6-核心概念数据模型) 给的是概念模型，实现做了几处合并和简化：

- `Rendering` 不是独立实体，没有 `messageId` 字段，而是嵌在 `Message.renderings` 里。
- `Nudge` 与 `PrivateQA` 合并为 `Insight`；发送前检查不落库，所以设计里 Nudge 的 `presend` 类型在实现中不存在，发送前检查的用户决策只通过评估事件记录。
- `Relation` 嵌在 `User.relations` 里，没有 `from` / `to` 字段。
- `GlossaryEntry` 用 `meanings` 按语言给多份释义，而不是单一的 `meaning`；不带 `convId`，因为它嵌在会话里。
- `levels` 多了一个 `none`（完全不会）等级。

> [!warn] 尚未实现
> 设计文档里 `Conversation.settings.defaultAnnotationVisibility` 在 `ConversationSettings` 中没有对应字段，标注的默认可见性固定为 `self` [[server/src/coordinator/index.ts:210]]。`settings.precheck` 字段存在，但服务端没有任何地方读取它，是否启用发送前检查只取决于实验条件。
