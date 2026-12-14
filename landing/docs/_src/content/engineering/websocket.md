---
title: WebSocket 协议
desc: /ws 上的全部帧：hello 到 ready 的握手、send 帧的字段、服务端推送的十种事件、未握手和非法帧的处理方式。
group: 参考
order: 180
---

聊天的实时部分全部走一条 WebSocket：客户端用它发消息、发"正在输入"，服务端用它推送新消息、译文的逐步完成、言外的私下提示、会话和词典的变化、在线状态。协议的类型定义在 `shared/types.ts`，前后端共用 [[shared/types.ts:291-318]]；服务端的处理逻辑在 `server/src/index.ts` 的连接回调里 [[server/src/index.ts:383-430]]，推送和按观看者过滤在 `server/src/hub.ts`。

每一帧都是一个 JSON 文本，顶层有一个 `type` 字段区分种类。

## 连接

WebSocket 和 HTTP 共用同一个端口，路径固定为 `/ws` [[server/src/index.ts:380-381]]。本地开发时地址是 `ws://localhost:8787/ws`，部署在 HTTPS 后面时用 `wss://`。

服务端每 30 秒对所有打开的连接发一次 ping [[server/src/index.ts:433-435]]，用来防止中间代理因空闲断开连接。服务端不检查 pong，也不会主动踢掉无响应的连接；断线由底层 `close` 事件处理。

## 握手：hello 到 ready

连接建立后，客户端必须先发 `hello` 声明自己是谁：

```json
{"type": "hello", "userId": "u_kk"}
```

服务端检查这个用户是否存在 [[server/src/index.ts:392-398]]：

- 存在：记下这条连接属于该用户，加入推送表，回 `{"type": "ready", "userId": "u_kk"}`。
- 不存在：回 `{"type": "error", "error": "unknown user"}`。连接不会被关闭，客户端可以换一个 `userId` 再发 `hello`。

加入推送表时，服务端会向所有在线用户广播一次 `presence` [[server/src/hub.ts:8-13]]。`ready` 之后客户端通常应该调一次 `GET /api/bootstrap` 拿完整快照，之后的变化都靠推送增量更新。

```flow
{
  "title": "一条消息在 /ws 上的往返",
  "cols": 4,
  "nodes": [
    {"id": "kk", "label": "发送方", "sub": "kk 的客户端", "col": 1, "row": 1},
    {"id": "ws", "label": "/ws", "sub": "连接回调", "col": 2, "row": 1},
    {"id": "store", "label": "store", "sub": "写入原文", "col": 3, "row": 1},
    {"id": "coord", "label": "言外", "sub": "onMessage", "col": 4, "row": 1},
    {"id": "peer", "label": "接收方", "sub": "지민 的客户端", "col": 1, "row": 2},
    {"id": "hub", "label": "hub", "sub": "按观看者过滤", "col": 3, "row": 2}
  ],
  "edges": [
    {"from": "kk", "to": "ws", "label": "hello"},
    {"from": "ws", "to": "kk", "label": "ready"},
    {"from": "kk", "to": "ws", "label": "send"},
    {"from": "ws", "to": "store", "label": "写入"},
    {"from": "store", "to": "hub", "label": "message"},
    {"from": "hub", "to": "kk", "label": "推送"},
    {"from": "hub", "to": "peer", "label": "推送"},
    {"from": "ws", "to": "coord", "label": "触发"},
    {"from": "coord", "to": "hub", "label": "update"}
  ],
  "steps": [
    {"nodes": ["kk", "ws"], "edges": [0, 1], "text": "连接建立后先发 hello，服务端确认用户存在，记下身份并回 ready。"},
    {"nodes": ["kk", "ws", "store"], "edges": [2, 3], "text": "kk 发出 send 帧。服务端检查 kk 是会话成员、文本非空，生成 Message 写入存储。"},
    {"nodes": ["store", "hub", "kk", "peer"], "edges": [4, 5, 6], "text": "以 message 帧推给每个成员，各自只看到自己有权看的部分；只有作者那份带回 clientId。"},
    {"nodes": ["ws", "coord"], "edges": [7], "text": "同时交给言外：并行开始个性化渲染、误会检测和滚动摘要。"},
    {"nodes": ["coord", "hub", "kk", "peer"], "edges": [8, 5, 6], "text": "渲染的每个阶段都以 message:update 推送：先标记待译，再到快译，最后是带标注的完整译文。"}
  ]
}
```

## 客户端帧

客户端只有三种帧 [[shared/types.ts:293-306]]。

| type | 字段 | 作用 |
|---|---|---|
| `hello` | `userId` | 声明身份，必须是第一帧 |
| `send` | 见下表 | 发一条消息 |
| `typing` | `convId` | 告诉同会话的其他人"我正在输入" |

### send

| 字段 | 必填 | 说明 |
|---|---|---|
| `convId` | 是 | 目标会话；发送者必须是成员 |
| `clientId` | 是 | 客户端生成的临时 ID，用来把乐观显示的气泡和服务端回来的消息对上 |
| `text` | 是 | 原文；去首尾空白后不能为空 |
| `sentVia` | | `voice` 表示语音消息，其他值一律当作 `typed` |
| `voice` | | 语音信息：录音 URL、原始转写、删除片段、情绪、韵律等 [[shared/types.ts:118-128]] |
| `replyTo` | | 被回复消息的 ID |
| `senderNote` | | 发送者给全体成员的附加说明；去空白后为空就不存 |
| `aiAssisted` | | 为 `true` 表示发送者采纳了发送前检查给出的改写 |

服务端据此构造 `Message` [[server/src/index.ts:410-422]]。几个细节：

- 消息 ID 和时间戳都由服务端生成，客户端传来的任何 ID 都不会成为消息 ID。
- `aiAssisted: true` 被转成 `{"kind": "rewrite", "acceptedAt": <服务器时间>}`。会话关闭了改写披露时，除作者外的成员看不到这个字段 [[server/src/hub.ts:43]]。
- `voice` 原样存入，不做校验。语音消息会额外记一条 `voice.sent` 评估事件 [[server/src/index.ts:425]]。
- 原文写入后就不再改动，译文都是挂在消息上的派生物。作者要改原文只能走 `POST /api/messages/:id/edit`，见 [HTTP 接口](/engineering/api)。

写入后服务端先推 `message` 帧，再调用 `onMessage` 并行启动渲染、误会检测和滚动摘要 [[server/src/coordinator/index.ts:594-598]]。

### typing

```json
{"type": "typing", "convId": "c_group"}
```

发送者是该会话成员时，服务端把 `{"type": "typing", "convId", "userId"}` 转发给会话里除发送者以外的所有人 [[server/src/index.ts:400-404]]。服务端不做节流，也不发"停止输入"；客户端自己决定提示显示多久。

## 被忽略的帧

服务端对不合规的帧一律静默丢弃，不回错误：

| 情况 | 处理 | 出处 |
|---|---|---|
| 不是合法 JSON | 丢弃 | [[server/src/index.ts:387-391]] |
| 还没成功 `hello` 就发了别的帧 | 丢弃 | [[server/src/index.ts:399]] |
| `typing` / `send` 的会话不存在，或发送者不是成员 | 丢弃 | [[server/src/index.ts:402]]、[[server/src/index.ts:407]] |
| `send` 的 `text` 去空白后为空 | 丢弃 | [[server/src/index.ts:408-409]] |
| 未知的 `type` | 丢弃 | 没有对应分支 |

唯一会回 `error` 帧的情况是 `hello` 里的用户不存在。

> [!tip] 客户端要自己兜底超时
> 因为失败的 `send` 不会有任何回应，客户端应当给乐观显示的气泡设一个超时：一段时间内没收到带同一 `clientId` 的 `message` 帧，就标为发送失败，让用户重发。

## 服务端帧

服务端可能推送十种帧 [[shared/types.ts:308-318]]。

| type | 内容 | 什么时候发 | 发给谁 |
|---|---|---|---|
| `ready` | `userId` | `hello` 成功 | 本连接 |
| `message` | `message`、`clientId?` | 新消息写入 | 会话全体成员 |
| `message:update` | `message` | 译文、标注、分享、编辑、语音合成有变化 | 会话全体成员 |
| `insight` | `insight` | 私下问答、误会提示的创建和状态变化 | 只发给提示的主人 |
| `conversation` | `conversation` | 会话新建、改设置、加成员、词典变化 | 会话全体成员 |
| `user` | `user` | 用户档案被修改 | 该用户所在各会话的全体成员 |
| `typing` | `convId`、`userId` | 有人在输入 | 同会话除本人外的成员 |
| `presence` | `online` | 有连接加入或断开 | 所有在线用户 |
| `toast` | `convId?`、`text` | 目前没有代码发送 | |
| `error` | `error` | `hello` 的用户不存在 | 本连接 |

### message 与 message:update

两者都携带完整的 `Message`，区别只在语义：`message` 表示"新来一条"，客户端应当追加；`message:update` 表示"这条变了"，客户端按 ID 整条替换。两种帧都由 `broadcastMessage` 发出 [[server/src/hub.ts:47-57]]。

`clientId` 只出现在推给作者本人的那一帧 `message` 里，其他成员收到的是 `undefined` [[server/src/hub.ts:53]]。作者的客户端用它找到本地的乐观气泡并替换成正式消息。

### 每个人看到的不一样

同一条消息推给不同成员时内容不同，过滤规则在 `viewMessage` [[server/src/hub.ts:36-45]]：

- 作者收到完整消息，包括每个接收方的译文，便于预览"对方会看到什么"。
- 其他成员的 `renderings` 里只有自己的那一份。
- 会话设置 `discloseAiRewrite` 为 `false` 时，非作者看不到 `aiAssisted`。

这对应 [设计文档 §10](/design/design#10-可见性矩阵) 的可见性矩阵。分享给全群的标注放在 `sharedNotes` 里，不受这层过滤，所以所有人都能看到。

### 一条消息会触发多少帧

以一条需要翻译的文字消息为例，每个成员通常会依次收到：

1. `message`：原文写入，`renderings` 为空 [[server/src/index.ts:424]]。
2. `message:update`：每个接收方的槽位被标记为 `pending`（同语言的接收方标为 `same-lang`）[[server/src/coordinator/index.ts:88-95]]。
3. `message:update`：快模型的首屏译文到了，`status: "done"`、`refining: true`，还没有标注 [[server/src/coordinator/index.ts:140-150]]。
4. `message:update`：带标注的完整译文到了，或者失败后的降级直译（`fallback: true`）[[server/src/coordinator/index.ts:151-162]]。

第 3 步不一定出现：如果完整渲染先返回，快译结果会被丢弃。语音消息在全部译文完成后，若配置了服务端合成，还会再来一帧带 `tts.audioUrl` 的 `message:update` [[server/src/voice/index.ts:123-124]]。

如果言外顺手往词典里收录了新词，还会穿插一帧 `conversation` [[server/src/coordinator/index.ts:276-279]]；如果判断出可能的误会，被提示的人会各自收到一帧 `insight`。

### insight

私下问答和误会提示都只推给 `insight.userId` 本人 [[server/src/hub.ts:63-65]]，其他成员不会知道它的存在。私下问答会推两次：提问时一帧 `pending`，模型答完一帧 `shown` 或 `error`。客户端按 `insight.id` 覆盖。

### presence

`online` 是当前所有至少有一条连接的用户 ID 列表 [[server/src/hub.ts:21]]。它发给所有在线用户，不按会话过滤 [[server/src/hub.ts:30-33]]，所以任何在线用户都能看到全站谁在线。同一用户开多个标签页时，只有最后一条连接断开后才会从列表里消失 [[server/src/hub.ts:15-19]]。

> [!warn] toast 尚未使用
> `ServerEvent` 里定义了 `toast` 帧，但服务端目前没有任何地方发送它。客户端可以先实现处理逻辑，但不要依赖它出现。

## 多连接与重复 hello

服务端按用户维护一个连接集合，同一用户可以同时有多条连接，每条都会收到完整推送 [[server/src/hub.ts:6-12]]。

同一条连接上再次发 `hello` 换成另一个用户时，服务端会把连接加入新用户的集合，但不会从旧用户的集合里移除；连接关闭时也只从最后声明的那个用户下摘除 [[server/src/index.ts:429]]。实际影响是这条连接会继续收到旧身份的推送。客户端切换用户时应当断开重连，而不是在原连接上再发 `hello`。

## 设计取舍

- **身份靠 hello 自报**。和 HTTP 接口一样，这里没有鉴权，适合课程原型和受控实验，不适合直接对公网开放。
- **失败静默**。非法帧不回错误，服务端的处理分支因此很短；代价是客户端拿不到失败原因，必须自己做超时和重试。
- **推送整条消息而不是差量**。每次 `message:update` 都带完整消息，带宽上有浪费，但客户端只需"按 ID 替换"一种操作，不会因为丢帧或乱序拼出错误状态。
- **过滤在服务端做**。别人的译文和标注根本不会发到你的客户端，而不是发过去再隐藏，这是可见性矩阵能够成立的前提。
