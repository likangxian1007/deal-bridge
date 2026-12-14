---
title: 实时推送与可见性
desc: 一条 WebSocket 连接承载消息、渲染进度、私下提示、在线状态和输入提示；每次推送前按接收者过滤，保证每个人只看到自己该看的译文。
group: 实时与存储
order: 110
---

言外的界面几乎全部靠服务端推送驱动：消息到达、译文从「翻译中」变成快速译文再变成带标注的完整译文、私下提示弹出、词典更新、谁在线、谁在输入。这些都走同一条 WebSocket 连接，由 `server/src/hub.ts` 负责扇出。

这一层最重要的职责不是「发出去」，而是「只发该发的」。同一条消息在不同人眼里不一样：每位接收方只应该拿到自己的译文和标注，作者能预览所有人的译文。这个过滤在服务端完成，客户端拿不到不属于自己的数据。

## 连接与身份

WebSocket 挂在 HTTP 服务的 `/ws` 路径上 [[server/src/index.ts:380-381]]。客户端连上后必须先发 `hello` 帧报上 `userId` [[server/src/index.ts:392-398]]：

- 用户不存在时回 `{ type: 'error', error: 'unknown user' }` [[server/src/index.ts:393]]。
- 用户存在时把这条连接登记到该用户名下，回 `{ type: 'ready', userId }` [[server/src/index.ts:394-396]]。
- `hello` 之前收到的其他帧一律忽略 [[server/src/index.ts:399]]，无法解析的 JSON 也直接丢弃 [[server/src/index.ts:386-391]]。

客户端可以发的帧只有三种：`hello`、`send`、`typing` [[shared/types.ts:293-306]]。服务端可以推的事件类型见 [[shared/types.ts:308-318]]。

> [!warn] 没有鉴权
> `hello` 里的 `userId` 是自报的，服务端只检查它是否存在。这是原型的设定，适合本地演示和受控的评估实验，不适合直接公开部署。

## sockets 映射

`hub.ts` 维护一个从用户 id 到连接集合的映射 [[server/src/hub.ts:6]]：

```code server/src/hub.ts:6-28
```

- 一个用户可以同时开多个标签页或多台设备，所以值是 `Set<WebSocket>`。`attach()` 往集合里加，`detach()` 移除，集合空了就删掉这个用户 [[server/src/hub.ts:8-19]]。
- 连接关闭时触发 `detach()` [[server/src/index.ts:429]]。
- `sendTo()` 把事件序列化一次，发给该用户所有处于 OPEN 状态（`readyState === 1`）的连接 [[server/src/hub.ts:23-28]]。用户不在线时什么也不做，服务端不排队补发，重新连上后由客户端调 `/api/bootstrap` 拉全量。

在此之上有四个广播函数 [[server/src/hub.ts:47-69]]：

| 函数 | 发给谁 | 用途 |
|---|---|---|
| `broadcastMessage(m, type, clientId)` | 会话所有成员，逐人过滤 | 新消息 `message`、渲染进度 `message:update` |
| `broadcastConversation(conv)` | 会话所有成员 | 会话设置、成员、词典变化 |
| `sendInsight(i)` | 只发 `i.userId` | 私下问答、误会提示 |
| `broadcastToConv(conv, ev, except)` | 会话成员，可排除一人 | 输入提示 [[server/src/index.ts:402]]、用户资料变化 [[server/src/index.ts:75]] |

## viewMessage：按人过滤

所有消息在推送前都经过 `viewMessage()` [[server/src/hub.ts:35-45]]：

```code server/src/hub.ts:35-45
```

规则只有三条：

1. 作者看到完整消息，包括发给每位接收方的译文、语域说明和标注 [[server/src/hub.ts:37]]。这是发送者「预览对方看到什么」的数据来源。
2. 其他人的 `renderings` 只保留自己那一项 [[server/src/hub.ts:39-42]]。标注挂在译文上，所以别人的标注也一并被滤掉。被接收方主动分享的标注放在 `sharedNotes` 里 [[server/src/index.ts:304-306]]，不受这条过滤影响，所有人都能看到。
3. `aiAssisted`（经 AI 调整语气）只在会话设置 `discloseAiRewrite` 打开时对接收方保留 [[server/src/hub.ts:43]]。

同一个函数也用于 `/api/bootstrap`：页面首次加载拉取历史消息时，每条消息同样经过 `viewMessage()` [[server/src/index.ts:84]]。实时推送和全量拉取走同一套规则，不会出现「刷新一下就看到别人译文」的漏洞。

这套规则实现的是设计文档 [§10 可见性矩阵](/design/design#10-可见性矩阵) 中关于消息的几行。私下问答和误会提示通过 `sendInsight()` 单独投递，不进入消息广播。

## 一条消息的推送过程

```flow
{
  "title": "一条消息的推送",
  "cols": 5,
  "nodes": [
    {"id": "author", "label": "发送者", "sub": "浏览器", "col": 1, "row": 1},
    {"id": "ws", "label": "/ws", "sub": "WebSocket", "col": 2, "row": 1},
    {"id": "store", "label": "存储", "sub": "addMessage", "col": 3, "row": 1},
    {"id": "hub", "label": "广播", "sub": "hub.ts", "col": 4, "row": 1},
    {"id": "view", "label": "按人过滤", "sub": "viewMessage", "col": 4, "row": 2},
    {"id": "recv", "label": "接收方", "sub": "只含自己的译文", "col": 5, "row": 2},
    {"id": "coord", "label": "言外", "sub": "onMessage", "col": 3, "row": 2}
  ],
  "edges": [
    {"from": "author", "to": "ws", "label": "send"},
    {"from": "ws", "to": "store", "label": "写入"},
    {"from": "store", "to": "hub", "label": "message"},
    {"from": "hub", "to": "view", "label": "逐人"},
    {"from": "view", "to": "recv", "label": "推送"},
    {"from": "view", "to": "author", "label": "clientId"},
    {"from": "ws", "to": "coord", "label": "触发"},
    {"from": "coord", "to": "hub", "label": "update"}
  ],
  "steps": [
    {"nodes": ["author", "ws"], "edges": [0], "text": "客户端发出 send 帧，带会话 id、正文和自己生成的 clientId。"},
    {"nodes": ["ws", "store"], "edges": [1], "text": "服务端校验发送者是会话成员、正文非空，构造 Message 写入存储。"},
    {"nodes": ["store", "hub", "view"], "edges": [2, 3], "text": "broadcastMessage 以 message 类型广播，对每位成员各调用一次 viewMessage。"},
    {"nodes": ["view", "recv"], "edges": [4], "text": "接收方先拿到原文，此时 renderings 还是空的，译文槽位要等言外开始渲染时才出现。"},
    {"nodes": ["view", "author"], "edges": [5], "text": "作者拿到完整消息，并且只有作者的这份带回 clientId，用来替换本地占位。"},
    {"nodes": ["ws", "coord"], "edges": [6], "text": "广播之后调用 onMessage，并行启动渲染、误会检测和滚动摘要。"},
    {"nodes": ["coord", "hub", "view", "recv"], "edges": [7, 3, 4], "text": "译文每推进一步就以 message:update 再广播一次，仍然逐人过滤。"}
  ]
}
```

`send` 帧的处理在 [[server/src/index.ts:405-427]]。注意先广播再调用 `onMessage()` [[server/src/index.ts:424-426]]：所有人立刻看到新消息的原文，不必等模型。这一刻消息的 `renderings` 还是空对象 [[server/src/index.ts:421]]。

之后同一条消息会被以 `message:update` 推送多次：`renderMessage()` 为每位接收方建好 `pending` 或 `same-lang` 槽位时 [[server/src/coordinator/index.ts:88-95]]，快速译文到达时 [[server/src/coordinator/index.ts:148]]，完整渲染完成时 [[server/src/coordinator/index.ts:162]]，语音合成完成时 [[server/src/voice/index.ts:124]]。标注被分享 [[server/src/index.ts:308]] 和作者编辑消息 [[server/src/index.ts:330]] 也会触发。每次都推完整消息，客户端按 id 覆盖。

## clientId 回执

客户端发送时自己生成一个 `clientId` [[shared/types.ts:298]]，先在本地显示一条乐观占位。服务端广播 `message` 事件时，只在发给作者的那一份里带上这个 `clientId` [[server/src/hub.ts:51-54]]。作者的客户端看到它，就知道这条服务端消息对应哪个占位，用真实的消息 id 替换掉。其他成员收到的事件里 `clientId` 为空，他们本来也没有占位。

后续的 `message:update` 不带 `clientId` [[server/src/hub.ts:54]]，此时客户端已经可以用消息 id 匹配。

> [!note] 失败没有回执
> 发送者不是会话成员或正文为空时，服务端直接忽略这一帧，不回错误 [[server/src/index.ts:406-409]]。客户端如果一直等不到带自己 `clientId` 的 `message` 事件，需要自行判断超时。

## 在线状态与输入提示

**在线状态**：每次 `attach()` 或 `detach()` 之后都调用 `broadcastPresence()`，把当前所有在线用户 id 的完整列表推给每一个在线用户 [[server/src/hub.ts:12]] [[server/src/hub.ts:18]] [[server/src/hub.ts:30-33]]。在线的判断标准是至少有一条连接 [[server/src/hub.ts:21]]。列表是全局的，不按会话划分。用户只要还有一个标签页开着就算在线。

**输入提示**：客户端发 `typing` 帧，服务端确认发送者是该会话成员后，把 `{ type: 'typing', convId, userId }` 转发给会话里的其他人，不发回给自己 [[server/src/index.ts:400-404]]。服务端不记录谁正在输入，也不负责「停止输入」，提示多久消失由接收方客户端决定。

## 心跳

服务端每 30 秒对所有处于 OPEN 状态的连接发一次 WebSocket ping [[server/src/index.ts:432-435]]。浏览器会自动回 pong，不需要客户端代码参与。它的作用是让连接在代理和 NAT 后面保持活跃，避免空闲超时被切断。

服务端不检查 pong 是否回来，也不会主动断开没有响应的连接。一条已经失效的连接要等底层触发 `close` 才会从 `sockets` 映射里移除，在此之前这个用户在 presence 列表里仍显示为在线。

## 设计取舍

- **服务端过滤，而不是客户端隐藏。** 别人的译文和标注根本不下发，浏览器开发者工具里也看不到。代价是每条消息要按成员数各序列化一次，对小群可以忽略。
- **推全量，不推差量。** `message:update` 每次带完整消息，客户端只需按 id 覆盖，不用处理补丁顺序。消息体里带着所有译文和标注时会多一些流量。
- **不排队、不补发。** 离线用户错过的推送不缓存，重新上线时靠 bootstrap 拉全量。实现简单，状态只有一份，代价是断线重连期间的中间状态（例如快速译文）会被跳过。
- **心跳只发不收。** 足以对付中间设备的空闲超时，但不能及时发现半开连接，在线状态可能短时间不准。
