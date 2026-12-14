---
title: 私下问言外
desc: 成员可以就某条消息或整段对话私下提问；接口先返回一条 pending 的 Insight，模型在后台作答后再推给提问者本人。
group: 言外协调者
order: 80
---

私下问言外对应设计文档里的 F7。看到一句拿不准的话，比如「她说改天吃饭，是真的约我吗」，成员可以点「问问言外」提问。言外结合会话上下文、成员档案和关系作答，引用原文，说明可能的意思和文化背景，必要时给一句可以回复的话。

回答只给提问者本人看。群里其他人不知道有人问过，被问到的人也不知道。

## 接口

入口是 `POST /api/ask`，请求体带 `convId`、`userId`、`question`，可选 `messageId` 指明问的是哪条消息 [[server/src/index.ts:161-170]]。

- 问题为空返回 400 [[server/src/index.ts:163]]。
- 会话不在完整言外条件 B 下返回 403 [[server/src/index.ts:164]]。
- 会话或用户不存在时 `ask()` 抛错 [[server/src/coordinator/index.ts:466]]，路由返回 400 [[server/src/index.ts:167-169]]。

## 先返回 pending，再异步回答

模型作答通常要几秒。为了让界面立刻有反馈，`ask()` 分成同步和异步两段 [[server/src/coordinator/index.ts:463-512]]。

**同步段**：先建一条 `kind: 'ask'`、`answer` 为空、`status: 'pending'` 的 Insight [[server/src/coordinator/index.ts:467-477]]，存进 store，通过 WebSocket 推给提问者，并记一条 `private_qa.asked` 埋点 [[server/src/coordinator/index.ts:478-480]]。然后拼好提示，启动后台任务，立刻把这条 pending Insight 作为 HTTP 响应返回 [[server/src/coordinator/index.ts:511]]。客户端据此先显示一个「言外正在想」的占位。

**异步段**是一个立即执行的 async 函数，不被 `await` [[server/src/coordinator/index.ts:497-510]]：

```code server/src/coordinator/index.ts:497-510
```

- 成功时写入 `answer` 和可选的 `suggestion`，状态改为 `shown` [[server/src/coordinator/index.ts:500-502]]。
- 失败时（超时、模型出错、JSON 解析失败）`answer` 写成「暂时无法回答：」加错误信息，状态改为 `error` [[server/src/coordinator/index.ts:503-506]]。
- 无论成败都 `store.touch()` 持久化，再推一次同一条 Insight，并记第二条 `private_qa.asked`，`data` 里多了 `answer` 和 `phase: 'answered'` [[server/src/coordinator/index.ts:507-509]]。

客户端用 Insight 的 `id` 把第二次推送和占位对上。冒烟测试脚本就是这样等答案的：它监听 `insight` 事件，按 id 匹配，状态不再是 `pending` 时打印回答 [[server/scripts/smoke.ts:55-60]]。

> [!note] 同一个事件名记两次
> 提问时和作答后都记 `private_qa.asked`。统计提问次数时应只数没有 `data.phase` 的那条；统计回答内容和耗时时看 `phase: 'answered'` 的那条，两条的时间差就是作答延迟。

## 模型看到什么

提示由几部分组成 [[server/src/coordinator/index.ts:482-496]]：

1. `memoryBlock(conv)`：成员档案、关系、群词典、滚动摘要、最近原文 [[server/src/coordinator/context.ts:83-101]]。这里不传 `upToId`，所以看到的是截至当前的最近消息。
2. 提问者是谁、母语是什么，并要求用提问者的母语回答 [[server/src/coordinator/index.ts:488]]。
3. 如果带了 `messageId` 且在本会话里找得到，附上那条消息的原文 [[server/src/coordinator/index.ts:482]] [[server/src/coordinator/index.ts:489]]。
4. 如果提问者对那条消息有自己的译文，附上「提问者看到的版本」[[server/src/coordinator/index.ts:483]] [[server/src/coordinator/index.ts:490]]。很多疑问来自译文本身，模型需要知道提问者实际读到了什么。
5. 问题原文。

系统提示词 `ASK_SYSTEM` 要求：用提问者母语、2 到 6 句、引用相关原文、解释可能的意思和文化背景、不确定时给出多种解读和把握程度；不议论人品；问题和对话无关时简短作答 [[server/src/coordinator/prompts.ts:66-71]]。调用用主模型 [[server/src/llm.ts:31]]、`effort: 'low'`、上限 1500 token [[server/src/coordinator/index.ts:499]]。

`messageId` 找不到对应消息时不会报错，只是提示里少了第 3、4 部分，模型按整段对话回答。

## 只推给提问者

两次推送都走 `sendInsight()`，它只把事件发给 `insight.userId` 自己的连接 [[server/src/hub.ts:63-65]]。同一个人开了多个标签页，每个标签页都会收到；其他成员一个字节也收不到。页面刷新后，`/api/bootstrap` 通过 `store.insightsOf(me.id)` 只取回自己的 Insight [[server/src/index.ts:90]] [[server/src/store.ts:92]]，所以历史问答也不会泄露给别人。

设计文档 [§10 可见性矩阵](/design/design#10-可见性矩阵) 规定私下问答「不可公开（避免背后议论被转发），提问者可自行复制」。服务端相应地没有提供分享 Insight 的接口。标注的「分享给群」走的是另一条路径 `POST /api/messages/:id/share`，只作用于译文上的标注 [[server/src/index.ts:298-311]]，与私下问答无关。

Insight 的状态也可以通过 `PATCH /api/insights/:id` 改成 `inserted` 或 `dismissed`，例如用户把建议回复填进了输入框 [[server/src/index.ts:172-189]]。对 `ask` 类型的 Insight，这个接口只改状态，不记埋点，埋点只针对误会提示 [[server/src/index.ts:179]]。

## 设计取舍

- **HTTP 不等模型。** 让请求在毫秒级返回，界面马上有占位；答案通过已有的 WebSocket 通道送达。代价是客户端要同时处理 HTTP 响应和随后的推送，并按 id 合并。如果提问者在作答完成前断线，答案仍会写进 store，下次 bootstrap 能拿到。
- **复用 Insight 模型。** 私下问答和误会提示共用一种数据结构、一个推送函数和一套状态，客户端可以放在同一个「只有我能看到」的面板里。
- **附上提问者看到的译文。** 回答「他到底什么意思」时，原文和译文之间的落差往往就是答案。代价是提示更长，但只在指定了消息时才附加。
