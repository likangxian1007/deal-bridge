---
title: 误会检测
desc: 每条新消息到达后，言外判断是否有人误读了前文；只在有具体证据且把握不低时，分别私下提示误读的一方和原说话人。
group: 言外协调者
order: 70
---

误会检测对应设计文档里的 F8「误会提示」。跨语言聊天里常见的情况是：对方把一句客套话当了真，把委婉的反对读成了同意，或者把反话当成了正话。双方都以为对方听懂了，问题要过很久才暴露。

言外在每条新消息到达时检查一次：这条消息的作者是不是误读了前面某人的话，或者这条消息本身会不会被前面的说话人误读。判断成立时，它给两个当事人各发一条**只有自己能看到**的提示，内容和建议不同。群里其他人看不到，聊天记录里也不会出现。

## 触发时机

每条新消息进入 `onMessage()`，个性化渲染、误会检测和滚动摘要三件事并行启动，互不等待 [[server/src/coordinator/index.ts:594-598]]。误会检测失败只打日志，不影响渲染。

`detectMisunderstanding()` 在调用模型之前有两道前置条件 [[server/src/coordinator/index.ts:387-393]]：

- 会话必须是完整言外条件 B，对照条件 A 和 B' 下直接返回 [[server/src/coordinator/index.ts:389]]。
- 取这条消息之前的最多 6 条消息作为窗口，窗口里至少要有一条别人发的消息 [[server/src/coordinator/index.ts:391-393]]。如果前面全是自己说的话，就不存在「误读了谁」，省掉这次调用。

这 6 条窗口只用于前置判断。真正交给模型的上下文是 `memoryBlock(conv, { upToId: m.id })` [[server/src/coordinator/index.ts:397]]，包含成员档案、关系、词典、滚动摘要，以及截至这条消息之前的最近 `CONTEXT_MESSAGES` 条原文（默认 20 条）[[server/src/coordinator/context.ts:72-81]] [[server/src/config.ts:36]]。

> [!note] 没有检查「是否为回复」
> 设计文档要求触发条件是「新消息是对某条消息的回应（显式引用或语义上回应）」。代码没有检查 `replyTo`，每条满足前置条件的消息都会送检，是否构成回应交给模型判断。`replyTo` 会以 `(replying to <id>)` 的形式出现在消息行里，供模型参考 [[server/src/coordinator/context.ts:65-70]]。

## 保守阈值

系统提示词 `MISUNDERSTANDING_SYSTEM` 列出了常见的误读类型，并明确要求保守：只有文本里有具体证据、且至少中等把握时才报告；正常的回复不是误会；不要重复「已提示过」列表里的话题 [[server/src/coordinator/prompts.ts:53-64]]。

模型调用不指定 `model`，因此用主模型 [[server/src/llm.ts:31]]，`effort: 'low'`，上限 2000 token [[server/src/coordinator/index.ts:408]]。调用失败时静默返回，不给任何人发提示 [[server/src/coordinator/index.ts:409-412]]。

模型返回后，代码再做一层过滤 [[server/src/coordinator/index.ts:413-416]]：

1. `suspected` 不为真，或置信度为 `low`，丢弃。
2. `misreader_id` 和 `speaker_id` 必须都是存在的用户，且不是同一个人。

置信度经过 `asConf()` 规范化，无法识别的值会变成 `medium` [[server/src/coordinator/index.ts:27]]。所以模型漏填 `confidence` 时，只要 `suspected` 为真就会放行。这是一个偏宽松的兜底，主要靠提示词本身的保守要求把关。

## nudgeKeys：同一对人同一件事只提示一次

设计要求每对成员在同一话题上最多提示一次。实现上，会话对象里有一个 `nudgeKeys` 字符串数组 [[shared/types.ts:209-210]]，每条键的格式是 `成员对:原消息id:话题`：

```code server/src/coordinator/index.ts:417-428
```

- 成员对是两个用户 id 排序后用 `+` 连接，所以谁是误读方不影响去重 [[server/src/coordinator/index.ts:418]]。
- 话题转小写，并把冒号替换成空格 [[server/src/coordinator/index.ts:420]]，保证键可以安全地按 `:` 拆开。
- 判重规则是：同一对成员，并且**原消息相同或话题相同**，任一成立即视为已提示 [[server/src/coordinator/index.ts:422-425]]。模型对同一件事换个说法描述话题时，只要指向同一条原消息，仍会被挡住。
- 已有的键也会作为「Already flagged」列表写进提示，让模型在生成阶段就避开 [[server/src/coordinator/index.ts:395]] [[server/src/coordinator/index.ts:402-403]]。

新键在发提示之前就写入并持久化 [[server/src/coordinator/index.ts:427-428]]。`nudgeKeys` 只增不减，没有过期机制。

> [!warn] 尚未实现：忽略后降频
> 设计文档 §7.3 提到「被忽略两次后该类提示降频」。当前代码只记录 `dismissed` 状态和埋点，没有根据忽略次数调整后续提示。

## 双边 Insight

提示以 `Insight` 的形式存储，`kind` 为 `misunderstanding`，`role` 区分是给哪一方的 [[shared/types.ts:213-231]]。构造过程见 [[server/src/coordinator/index.ts:430-447]]：

| | 给误读的一方（misreader） | 给原说话人（speaker） |
|---|---|---|
| `answer` | 对方可能的意思、原因、把握程度，用自己的母语 | 对方可能理解成了什么，用自己的母语 |
| `suggestion` | 一句可以发出去的澄清 | 一种更直接的说法 |
| `suggestionPreview` | 对方会怎样读到这句澄清 | 误读方会怎样读到这句话 |
| `messageId` | 被误读的那条原消息 `about_message_id` | 触发检测的新消息 |

两条提示各自独立：模型只给了一边的 `text`，就只发一边 [[server/src/coordinator/index.ts:446-447]]。每条提示存入 `store.addInsight()`，通过 `sendInsight()` 推送，并记一条 `misunderstanding.shown` 埋点，`data` 里带触发消息 id、角色、置信度、提示文本、建议和话题 [[server/src/coordinator/index.ts:448-458]]。

`sendInsight()` 只发给 `insight.userId` 自己的连接 [[server/src/hub.ts:63-65]]。重新打开页面时，`/api/bootstrap` 也只返回当前用户自己的 Insight [[server/src/index.ts:90]]，这满足设计文档 [§10 可见性矩阵](/design/design#10-可见性矩阵) 中「误会提示仅被提示者可见」。

## PATCH insights：状态与埋点

客户端处理提示后调用 `PATCH /api/insights/:id`，请求体带 `status` [[server/src/index.ts:172-189]]：

```code server/src/index.ts:172-189
```

- 只接受 `inserted`（把建议填进输入框）、`dismissed`（忽略）和 `shown` 三种值，其他值不改状态 [[server/src/index.ts:176-177]]。
- 对误会提示，`inserted` 记 `misunderstanding.clarify_inserted`，`dismissed` 记 `misunderstanding.dismissed` [[server/src/index.ts:179-185]]。设回 `shown` 不记埋点。
- 无论状态有没有变，都会把最新的 Insight 再推给本人一次 [[server/src/index.ts:187]]，同一用户的其他标签页借此同步。

设计要求澄清建议「一键填入输入框，不会自动发送」。服务端这边没有任何代发路径：`inserted` 只是一个状态，发不发由用户在客户端决定。

> [!warn] 已知限制
> 这个接口不校验调用者是不是 Insight 的主人，任何人知道 id 就能改状态。原型没有登录体系，所有接口都以请求里的 `userId` 为准。

## 设计取舍

- **每条消息都送检。** 不依赖 `replyTo`，能抓到没有显式引用的「语义回复」，代价是每条消息多一次主模型调用。前置的 6 条窗口检查只能省掉自言自语的情况。
- **宁缺毋滥。** 误会提示一旦误报，就像在背后说人听错了。所以提示词要求具体证据，代码再过滤掉低置信度，并且同一对人在同一件事上只说一次。
- **两边说不同的话。** 误读方需要知道对方可能的意思，原说话人需要知道自己被怎样理解了。分开生成、分开推送，彼此看不到对方收到的内容，提示不会变成指责。
