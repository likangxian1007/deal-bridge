---
title: 发送前检查
desc: 草稿发出前，言外逐个接收方评估失礼和误读风险，给出原因、改写、对方视角预览和意思守恒检查；检查失败不阻塞发送。
group: 言外协调者
order: 60
---

发送前检查对应设计文档里的 F4「发送前检查卡」和 F5「对方视角预览」。发送者写好草稿后，客户端把草稿交给服务端，言外结合会话记忆和每位接收方的语言、文化、关系，判断这条话翻译过去之后会不会被误读，或者显得失礼、冷淡、过分亲近。有风险时返回原因和一份改写；无论有没有风险，都会返回「对方实际会读到什么」的预览。

这一步只是建议。是否采纳、自己改还是照原样发，始终由发送者决定。服务端也不会因为检查失败而拦住消息，见下文「失败不阻塞发送」。

## 接口

入口是 `POST /api/precheck`，请求体带 `convId`、`userId` 和 `draft` [[server/src/index.ts:149-159]]。

- 草稿为空或只有空白，返回 400 `empty draft` [[server/src/index.ts:151]]。
- 会话处在实验对照条件 A 或 B' 时返回 403，发送前检查只在完整言外（条件 B）下开放 [[server/src/index.ts:147]] [[server/src/index.ts:152]]。
- 草稿在进入检查前会先 `trim()` [[server/src/index.ts:154]]，所以首尾空白不同的两份草稿命中同一条缓存。

> [!note] 会话设置里的 precheck 开关
> `ConversationSettings.precheck` 字段存在，新建会话时默认为 `true` [[shared/types.ts:190]] [[server/src/index.ts:118]]，但 `/api/precheck` 本身不读这个字段。开关是否生效取决于客户端是否发起请求。

## 缓存：5 分钟、最多 200 条

同一份草稿可能被反复检查（停止输入时查一次，点发送时又查一次）。为了不重复调用模型，`precheck()` 在进程内存里维护了一个 `Map` [[server/src/coordinator/index.ts:516-527]]：

```code server/src/coordinator/index.ts:516-527
```

几个细节：

- 缓存键是 `convId|senderId|draft` [[server/src/coordinator/index.ts:519]]。同一句话由不同人发、或发到不同会话，各自独立检查，因为接收方和关系都不同。
- 命中条件是写入后 5 分钟以内 [[server/src/coordinator/index.ts:521]]。过期条目不会被主动清理，下次同键请求会重新检查并覆盖。
- 缓存的是 **Promise** 而不是结果 [[server/src/coordinator/index.ts:522-523]]。第二次请求在第一次还没返回时到达，会直接拿到同一个 Promise，两次请求共用一次模型调用。
- Promise 失败时把这条缓存删掉 [[server/src/coordinator/index.ts:524]]，失败结果不会被缓存，下次可以重试。
- 条目超过 200 条时删除最早插入的一条 [[server/src/coordinator/index.ts:525]]。`Map` 按插入顺序迭代，所以这是先进先出，不是 LRU。

缓存只存在于内存里，服务重启后清空。

## runPrecheck：模型看到什么

`runPrecheck()` 拼出给模型的用户消息 [[server/src/coordinator/index.ts:529-544]]，包括：

1. `memoryBlock(conv)`：会话类型、成员档案与关系、群词典、滚动摘要、最近原文 [[server/src/coordinator/context.ts:83-101]]。这和渲染、误会检测用的是同一份会话记忆。
2. 发送者是谁、母语是什么，并要求 `issues` 和 `meaning_check` 用发送者的母语写 [[server/src/coordinator/index.ts:538]]。
3. 会话里除发送者外的每位成员，标明他读什么语言、和发送者是什么关系 [[server/src/coordinator/index.ts:533]] [[server/src/coordinator/index.ts:540]]。
4. 草稿本身，并用 `guessLang()` 估出的语言提醒模型：改写必须和草稿同一种语言 [[server/src/coordinator/index.ts:542]]。

系统提示词是 `PRECHECK_SYSTEM` [[server/src/coordinator/prompts.ts:37-51]]。其中有一句校准要求：普通的友好消息风险应为 `none`，不要管文风，也不要因为同辈之间说话随意就报风险 [[server/src/coordinator/prompts.ts:40]]。另一句强调改写是发送者要发出去的话，所以必须保持草稿的语言，翻译由系统之后再做 [[server/src/coordinator/prompts.ts:45]]。

调用走快模型 `config.llm.fastModel`，关闭推理（`effort: 'off'`），上限 2500 token [[server/src/coordinator/index.ts:545]]。快模型默认与主模型相同，可以用 `LLM_FAST_MODEL` 单独配置 [[server/src/config.ts:23]]。`chatJSON` 失败会重试一次 [[server/src/llm.ts:82-94]]，单次请求超时默认 45 秒 [[server/src/config.ts:29]]。

## PrecheckResult 各字段

模型返回的 snake_case JSON 被规范化成 `PrecheckResult` [[server/src/coordinator/index.ts:546-556]]，类型定义在 [[shared/types.ts:233-252]]。

| 字段 | 含义 | 规范化处理 |
|---|---|---|
| `draft` | 被检查的草稿原文 | 原样带回，客户端可据此判断结果是否对应当前草稿 |
| `risk` | `none` / `low` / `medium` / `high` | 不在这四个值里就当作 `none` [[server/src/coordinator/index.ts:546]] |
| `issues` | 问题列表，每项有 `span`（草稿原词）、`problem`、`why`、`affects`（受影响的接收方 id） | 不是数组就置空；丢掉没有 `problem` 的项 [[server/src/coordinator/index.ts:550]] |
| `rewrite` | 改写建议，用草稿的语言 | 空值转为 `undefined` |
| `draftPreview` | 接收方 id 到「原草稿翻译后他会读到什么」 | 来自 `draft_preview` |
| `rewritePreview` | 接收方 id 到「改写翻译后他会读到什么」 | 来自 `rewrite_preview` |
| `meaningCheck` | `kept` 保留的意思、`changed` 改变的地方、`warning` 意图变化警告 | 来自 `meaning_check` |
| `registerNotes` | 接收方 id 到语域说明，例如「用了敬语，因为对方是你的前辈」 | 来自 `register_notes` |

注意 `risk` 的兜底方向：模型给了无法识别的值时按「无风险」处理，宁可少打断，也不凭空报警。

## 失败不阻塞发送

`precheck()` 抛出的任何错误（会话或用户不存在、模型超时、JSON 解析失败）都在路由里被捕获，返回 502 和错误信息 [[server/src/index.ts:155-158]]。代码注释写明了约定：检查失败从不阻止发送，这对应设计文档 [§11 失败与降级](/design/design#11-失败与降级)。

```flow
{
  "title": "一次发送前检查",
  "cols": 5,
  "nodes": [
    {"id": "draft", "label": "草稿", "sub": "发送者输入框", "col": 1, "row": 1},
    {"id": "api", "label": "检查接口", "sub": "POST precheck", "col": 2, "row": 1},
    {"id": "cache", "label": "缓存", "sub": "5 分钟 / 200 条", "col": 3, "row": 1},
    {"id": "run", "label": "组装提示", "sub": "runPrecheck", "col": 3, "row": 2},
    {"id": "llm", "label": "快模型", "sub": "effort off", "col": 4, "row": 2},
    {"id": "card", "label": "检查卡", "sub": "风险 改写 预览", "col": 5, "row": 1},
    {"id": "send", "label": "照常发送", "sub": "失败返回 502", "col": 2, "row": 2}
  ],
  "edges": [
    {"from": "draft", "to": "api", "label": "POST"},
    {"from": "api", "to": "cache", "label": "查键"},
    {"from": "cache", "to": "card", "label": "命中"},
    {"from": "cache", "to": "run", "label": "未命中"},
    {"from": "run", "to": "llm", "label": "chatJSON"},
    {"from": "llm", "to": "card", "label": "规范化"},
    {"from": "api", "to": "send", "label": "异常"}
  ],
  "steps": [
    {"nodes": ["draft", "api"], "edges": [0], "text": "客户端把 convId、userId 和草稿发到 /api/precheck。空草稿返回 400，非 B 条件返回 403。"},
    {"nodes": ["api", "cache"], "edges": [1], "text": "以 convId|senderId|draft 为键查进程内缓存。"},
    {"nodes": ["cache", "card"], "edges": [2], "text": "5 分钟内查过同一份草稿，直接返回缓存的 Promise，不再调用模型。"},
    {"nodes": ["cache", "run"], "edges": [3], "text": "未命中时启动 runPrecheck，先把它的 Promise 放进缓存，超过 200 条就淘汰最早的一条。"},
    {"nodes": ["run", "llm"], "edges": [4], "text": "把会话记忆、发送者、各接收方关系和草稿拼成提示，交给快模型，关闭推理。"},
    {"nodes": ["llm", "card"], "edges": [5], "text": "模型 JSON 被规范化成 PrecheckResult，客户端据此展示风险、改写和对方视角预览。"},
    {"nodes": ["api", "send"], "edges": [6], "text": "任何一步出错都返回 502，缓存条目被删除，发送不受影响。"}
  ]
}
```

## 采纳改写之后

发送者采纳改写时，客户端在 WebSocket `send` 帧里带 `aiAssisted: true`，服务端给消息写上 `aiAssisted: { kind: 'rewrite', acceptedAt }` [[server/src/index.ts:420]]。接收方能否看到这个标识由会话设置 `discloseAiRewrite` 决定，过滤发生在 `viewMessage()` 里 [[server/src/hub.ts:43]]，详见[实时推送与可见性](/engineering/realtime)。

评估埋点里预留了 `presend.shown`、`presend.accepted`、`presend.edited`、`presend.sent_as_is`、`presend.cancelled` 五个事件名 [[shared/types.ts:259-263]]，但服务端代码里没有记录它们的地方。它们需要由客户端通过 `POST /api/events` 上报 [[server/src/index.ts:336-341]]，见[存储与评估事件](/engineering/storage)。

## 设计取舍

- **用快模型、关推理。** 检查发生在发送者等待的路径上，延迟直接影响体验，所以和渲染（主模型、`renderEffort`）分开配置。代价是判断可能比主模型粗糙。
- **缓存 Promise。** 让同一草稿的并发请求合并成一次调用，实现只有十几行。代价是缓存不跨进程、不持久，多实例部署时各管各的。
- **默认无风险。** 规范化时把无法识别的 `risk` 当作 `none`，提示词里也要求不要管文风。宁可漏报也不频繁打断，因为每一次误报都在消耗发送者对这张卡片的信任。
- **失败放行。** 检查是辅助，不是关卡。模型不可用时用户照样能聊天，代价是这段时间里没有任何发送前提醒。
