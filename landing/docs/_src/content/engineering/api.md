---
title: HTTP 接口
desc: 服务端全部 REST 路由的参考：方法、路径、请求体、返回值和错误码，包括 /api/voice 下的语音接口和静态资源托管。
group: 参考
order: 170
---

这一页列出服务端注册的每一条 HTTP 路由。主体在 `server/src/index.ts`，语音相关的七条挂在 `/api/voice` 下，定义在 `server/src/voice/index.ts`。实时消息的收发不走 HTTP，见 [WebSocket 协议](/engineering/websocket)。

读这页时记住一点：HTTP 接口只负责"改状态"和"取快照"。多数写操作改完数据后会通过 WebSocket 把新状态推给相关成员（表里"推送"一列），客户端应当以推送为准更新界面，而不是只依赖 HTTP 的返回值。

## 通用约定

- **请求体**：全局挂了 `express.json`，JSON 体上限 2 MB [[server/src/index.ts:24]]。语音上传、转写和面对面模式三条路由单独用 `express.raw` 收二进制，上限 25 MB [[server/src/voice/index.ts:155]] [[server/src/voice/index.ts:181]] [[server/src/voice/index.ts:202]]。
- **错误格式**：统一是 `{"error": "原因"}`，由一个小工具函数写出 [[server/src/index.ts:26]]。少数 409 冲突会额外带上 `current` 字段（服务器上的当前版本）。
- **身份**：没有登录和鉴权。调用方在请求体或查询串里自报 `userId`，服务端大多只检查这个用户是否存在，有的接口连这一步也没有。
- **ID 格式**：12 位小写字母加数字 [[server/src/store.ts:9]]。用户 ID 前缀 `u_`，会话 ID 前缀 `c_`，消息、词条、提示没有前缀。

> [!warn] 没有鉴权
> 任何能访问端口的人都可以冒充任意 `userId`、导出评估事件、调用 `/api/demo/reset` 清空数据。目前只适合本地开发和受控的实验环境，部署时的处理见 [部署与自托管](/start/deploy)。

## 路由总表

| 方法 | 路径 | 作用 | 推送 | 出处 |
|---|---|---|---|---|
| GET | `/api/health` | 健康检查 | | [[server/src/index.ts:45]] |
| GET | `/api/users` | 列出全部用户 | | [[server/src/index.ts:47]] |
| POST | `/api/users` | 新建用户 | | [[server/src/index.ts:49-67]] |
| PATCH | `/api/users/:id` | 修改档案 | `user` | [[server/src/index.ts:69-77]] |
| GET | `/api/bootstrap` | 当前用户的完整快照 | | [[server/src/index.ts:79-95]] |
| POST | `/api/conversations` | 新建会话 | `conversation` | [[server/src/index.ts:102-123]] |
| PATCH | `/api/conversations/:id` | 改标题、改设置 | `conversation` | [[server/src/index.ts:125-133]] |
| POST | `/api/conversations/:id/members` | 加成员 | `conversation` | [[server/src/index.ts:135-144]] |
| POST | `/api/precheck` | 发送前检查 | | [[server/src/index.ts:149-159]] |
| POST | `/api/ask` | 私下问言外 | `insight` | [[server/src/index.ts:161-170]] |
| PATCH | `/api/insights/:id` | 更新提示状态 | `insight` | [[server/src/index.ts:172-189]] |
| POST | `/api/conversations/:id/glossary` | 新增词条 | `conversation` | [[server/src/index.ts:202-231]] |
| PATCH | `/api/conversations/:id/glossary/:gid` | 修改词条 | `conversation` | [[server/src/index.ts:233-253]] |
| POST | `/api/conversations/:id/glossary/:gid/revert` | 回滚到某版本 | `conversation` | [[server/src/index.ts:255-273]] |
| DELETE | `/api/conversations/:id/glossary/:gid` | 删除词条（软删） | `conversation` | [[server/src/index.ts:275-285]] |
| POST | `/api/conversations/:id/glossary/:gid/restore` | 恢复已删词条 | `conversation` | [[server/src/index.ts:287-295]] |
| POST | `/api/messages/:id/share` | 把一条标注分享给全群 | `message:update` | [[server/src/index.ts:298-311]] |
| POST | `/api/messages/:id/retry` | 重新渲染 | `message:update` | [[server/src/index.ts:313-318]] |
| POST | `/api/messages/:id/edit` | 作者编辑原文 | `message:update` | [[server/src/index.ts:320-333]] |
| POST | `/api/events` | 写一条评估事件 | | [[server/src/index.ts:336-341]] |
| GET | `/api/events` | 导出评估事件 | | [[server/src/index.ts:343-355]] |
| POST | `/api/demo/reset` | 清空并重建演示数据 | | [[server/src/index.ts:357-366]] |
| GET | `/api/voice/capabilities` | 语音能力 | | [[server/src/voice/index.ts:152]] |
| POST | `/api/voice/transcribe` | 服务端语音识别 | | [[server/src/voice/index.ts:155-168]] |
| POST | `/api/voice/polish` | 语音转写整理 | | [[server/src/voice/index.ts:170-178]] |
| POST | `/api/voice/upload` | 上传原始录音 | | [[server/src/voice/index.ts:181-188]] |
| POST | `/api/voice/tts` | 重新合成语音 | `message:update` | [[server/src/voice/index.ts:191-199]] |
| POST | `/api/voice/face` | 面对面模式，NDJSON 流 | | [[server/src/voice/index.ts:201-242]] |
| GET | `/api/voice/face/files/:name` | 面对面模式的合成音频 | | [[server/src/voice/index.ts:244-251]] |
| GET | `/audio/*` | 录音与合成音频文件 | | [[server/src/index.ts:370]] |

## 系统

### GET /api/health

无参数。返回 `{"ok": true, "llm": <是否已配置模型>, "model": "<主模型名>"}` [[server/src/index.ts:45]]。`llm` 来自 `llmConfigured()`：填了 `LLM_API_KEY`，或者 `LLM_BASE_URL` 指向 `localhost` / `127.0.0.1` 时为 `true` [[server/src/config.ts:41]]。它不会真的去请求模型，所以 `llm: true` 只说明配置齐了，不说明 key 有效。

### POST /api/demo/reset

无请求体。依次做四件事：清空内存里的数据库并立即落盘、删除 `events.jsonl`、重新写入演示数据、在后台按顺序重新渲染演示消息，然后立刻返回 `{"ok": true}` [[server/src/index.ts:357-366]]。

- 不删除 `data/audio/` 下的音频文件。
- 不向已连接的 WebSocket 客户端发任何通知，客户端需要自己重新拉 `/api/bootstrap`。
- 不检查 `SEED_DEMO`，也不检查模型是否已配置；未配置时渲染失败会被静默吞掉。

## 用户

### GET /api/users

返回全部 `User` 数组，不做过滤 [[server/src/index.ts:47]]。

### POST /api/users

| 字段 | 必填 | 说明 |
|---|---|---|
| `name` | 是 | 截断到 32 个字符 |
| `nativeLang` | 是 | 语言代码，如 `zh`、`ko`；不校验 |
| `avatar` | | 缺省取 `name`，截断到前 2 个字符 |
| `color` | | 缺省按已有用户数在 7 色调色板里轮换 |
| `region` / `culture` | | 缺省空串 |
| `levels` / `relations` | | 缺省 `{}`；结构见 `User` 类型 [[shared/types.ts:26-40]] |

缺 `name` 或 `nativeLang` 返回 400 `name and nativeLang are required`。成功返回新建的 `User`，ID 为 `u_` 加随机串 [[server/src/index.ts:53-64]]。这条接口不推送任何帧。

### PATCH /api/users/:id

只接受白名单里的字段：`name`、`avatar`、`color`、`nativeLang`、`region`、`culture`、`levels`、`relations`、`explainDepthOverride` [[server/src/index.ts:72]]。值原样写入，不做类型和长度校验（注意这里 `name` 不会被截断）。用户不存在返回 404 `user not found`。

保存后，服务端对这个用户所在的每个会话，向全体成员（包括本人）推送一帧 `{"type": "user", "user": ...}` [[server/src/index.ts:75]]。一个人同时在多个会话里时，共同成员会收到重复的 `user` 帧，客户端按 ID 覆盖即可。

### GET /api/bootstrap?userId=

客户端启动时拉的完整快照。`userId` 不存在返回 404 `user not found`。返回 `Bootstrap` [[shared/types.ts:329-337]]：

| 字段 | 内容 |
|---|---|
| `me` | 当前用户 |
| `users` | 全部用户 |
| `conversations` | 当前用户所在的会话，按最后一条消息时间倒序 [[server/src/index.ts:82]] |
| `messages` | `会话 ID → 消息数组`，每条都已按观看者过滤 [[server/src/index.ts:84]] |
| `insights` | 只属于当前用户的私下提示（问答、误会提示） |
| `llm` | `{configured, model}` |
| `voice` | 语音能力，同 `/api/voice/capabilities` |

消息过滤由 `viewMessage` 完成：作者看到所有接收方的译文，其他人只看到自己那一份；会话关闭了"AI 改写披露"时，非作者看不到 `aiAssisted` 标记 [[server/src/hub.ts:36-45]]。规则来自 [设计文档 §10](/design/design#10-可见性矩阵)。

## 会话

### POST /api/conversations

| 字段 | 说明 |
|---|---|
| `creatorId` | 创建者，会自动并入成员 |
| `memberIds` | 其他成员 ID 数组 |
| `kind` | `dm` 或其他；只有恰好两人时 `dm` 才生效，否则建成 `group` |
| `title` | 缺省为成员名用 `、` 连接 |
| `condition` | 实验条件 `A` / `B` / `B'`，缺省 `B`；不校验取值 |
| `taskId` | 评估任务编号，可选 |

成员去重后不足两人返回 400 `need at least two members`；有不存在的成员返回 400 `unknown member` [[server/src/index.ts:104-106]]。两人私聊会先找已有的同成员私聊，找到就直接返回那个会话，不新建 [[server/src/index.ts:107-110]]。

新会话的设置默认全开：`precheck`、`discloseAiRewrite`、`autoCollectGlossary` 都是 `true` [[server/src/index.ts:118]]。成功返回 `Conversation`，同时向全体成员推送 `conversation` 帧。

### PATCH /api/conversations/:id

请求体可含 `title`（截断到 60 字符）和 `settings`（与现有设置浅合并）[[server/src/index.ts:128-129]]。会话不存在返回 404 `conversation not found`。没有成员校验，任何人都能改任意会话的设置，包括实验条件。

### POST /api/conversations/:id/members

请求体 `{"userId": "..."}`。会话或用户不存在返回 404 `not found`。已是成员时不重复添加；私聊加到三人以上时自动改为群聊 [[server/src/index.ts:139-140]]。推送的 `conversation` 帧会发给包括新成员在内的所有人。

## 言外能力

这三条接口只在实验条件为 `B`（完整言外）的会话里开放，判断在 [[server/src/index.ts:147]]。条件为 `A` 或 `B'` 时返回 403 `disabled in this experiment condition`。会话 ID 查不到时按 `B` 处理，请求会继续往下走，再在协调者内部报错。

### POST /api/precheck

请求体 `{convId, userId, draft}`。`draft` 去掉首尾空白后为空返回 400 `empty draft`。成功返回 `PrecheckResult` [[shared/types.ts:240-252]]：风险等级、问题列表、改写建议、各接收方会看到的译文预览、意思守恒检查和语域说明。

模型调用失败（包括会话或用户不存在）返回 502，而不是 500 [[server/src/index.ts:155-158]]。这是有意的：按 [设计文档 §11](/design/design#11-失败与降级)，检查失败不能阻止发送，客户端收到 502 应当照常发出消息。

同一会话、同一发送者、同一草稿的检查结果缓存 5 分钟，缓存最多 200 条，失败的结果不缓存 [[server/src/coordinator/index.ts:516-527]]。检查用快模型 `LLM_FAST_MODEL`。

### POST /api/ask

请求体 `{convId, userId, question, messageId?}`。`messageId` 指向用户在问的那条消息，可选。`question` 为空返回 400 `empty question`；会话或用户不存在返回 400（这里不是 502）[[server/src/index.ts:167-169]]。

这是一个"先回执、后答案"的接口。HTTP 立即返回一条 `status: "pending"`、`answer` 为空的 `Insight`，同时通过 WebSocket 把它推给提问者；模型答完后再推一次同 ID 的 `insight` 帧，`status` 变为 `shown`，失败时为 `error`，`answer` 里写着失败原因 [[server/src/coordinator/index.ts:497-510]]。客户端要按 ID 用推送覆盖本地那条。

### PATCH /api/insights/:id

请求体 `{"status": "inserted" | "dismissed" | "shown"}`。提示不存在返回 404 `not found`。三个值以外的 `status` 不会写入，但接口仍然返回 200 并重推一次当前状态 [[server/src/index.ts:176-188]]。

对误会提示（`kind: "misunderstanding"`），改成 `inserted` 或 `dismissed` 会额外记一条评估事件 `misunderstanding.clarify_inserted` 或 `misunderstanding.dismissed`。接口不检查调用者是不是提示的主人。

## 群词典

五条路由共享一个查找函数，会话或词条不存在时统一返回 404 `entry not found` [[server/src/index.ts:192-200]]。每次修改后都向全体成员推送 `conversation` 帧，词典就在 `conversation.glossary` 里。

### POST /api/conversations/:id/glossary

| 字段 | 说明 |
|---|---|
| `userId` | 编辑者，写入 `createdBy` 和 `lockedBy` |
| `term` | 必填，去首尾空白 |
| `kind` | 标注类别，缺省 `term` |
| `meanings` | `语言代码 → 释义`，缺省 `{}` |
| `note` | 备注，可选 |
| `lang` | 词条语言，缺省 `zh` |

会话不存在返回 404 `conversation not found`；`term` 为空返回 400 `term required`。已有同名词条（不区分大小写）且未被删除时返回 409，体为 `{"error": "exists", "current": <现有词条>}` [[server/src/index.ts:207-208]]。同名词条已被删除时，新词条会替换掉它。

成员新建的词条 `source` 为 `member`，并且立即被 `lockedBy` 锁定：之后 AI 只能对它提建议，不能直接改 [[server/src/coordinator/index.ts:251-253]]。

### PATCH /api/conversations/:id/glossary/:gid

请求体 `{userId, baseVersion?, term?, meanings?, note?, kind?}`。带了 `baseVersion` 且与服务器上的版本不一致时返回 409 `{"error": "version conflict", "current": ...}` [[server/src/index.ts:238]]；不带就跳过冲突检查。`meanings` 与原有释义合并而不是整体替换。

每次修改版本号加一，锁定人改为本次编辑者，清掉 AI 留下的待确认建议，并在 `history` 里追加一条完整快照 [[server/src/index.ts:243-248]]。

### POST /api/conversations/:id/glossary/:gid/revert

请求体 `{userId, version}`。在 `history` 里找不到该版本返回 404 `version not found`。回滚不会删除历史，而是把目标版本的 `term`、`meanings`、`note` 复制出来，作为一个新版本追加 [[server/src/index.ts:262-268]]。

> [!note] 演示数据里的词条不能回滚
> 种子数据里的 `SNA` 词条 `history` 为空数组 [[server/src/seed.ts:84]]，对它调用 revert 会得到 404。

### DELETE /api/conversations/:id/glossary/:gid?userId=

软删除：只把 `removed` 置为 `true`，返回 `{"ok": true}` [[server/src/index.ts:279-284]]。`userId` 从查询串读取，只用于记录评估事件。被删除的词条 AI 不会再自动收录回来 [[server/src/coordinator/index.ts:250]]。

### POST /api/conversations/:id/glossary/:gid/restore

把 `removed` 改回 `false` 并返回词条。不加版本号，也不记评估事件 [[server/src/index.ts:291-294]]。

## 消息

发消息走 WebSocket 的 `send` 帧，这里只有三条对已有消息的操作。

### POST /api/messages/:id/share

请求体 `{userId, annotationId}`。在该用户自己那份译文里找这条标注，找不到（包括消息不存在）返回 404 `annotation not found` [[server/src/index.ts:301-303]]。

成功后标注的 `visibility` 改为 `conversation`，并被复制进消息的 `sharedNotes`，于是全体成员都能看到 [[server/src/index.ts:304-306]]。重复分享同一条标注会覆盖而不是叠加。返回 `{"ok": true}`。

### POST /api/messages/:id/retry

消息不存在返回 404 `not found`。否则在后台重新跑一遍渲染，立即返回 `{"ok": true}` [[server/src/index.ts:316-317]]。新的译文通过 `message:update` 推送。模型从未配置时种下的演示消息，配置好后可以用它补渲染。

### POST /api/messages/:id/edit

请求体 `{userId, text}`。只有作者能编辑，否则返回 403 `only the author can edit`；消息不存在时也返回这个 403，而不是 404 [[server/src/index.ts:323]]。`text` 为空返回 400 `empty text`。

编辑不覆盖历史：旧原文连同消息的创建时间被追加到 `versions`，新文本成为 `original`，所有译文清空后重新渲染 [[server/src/index.ts:326-331]]。编辑只触发渲染，不会重新做误会检测。

## 评估事件

### POST /api/events

请求体 `{name, userId, convId?, messageId?, data?}`。缺 `name` 或 `userId` 返回 400 `name and userId required`。`name` 不校验是否属于 `EvalEventName` 列表 [[shared/types.ts:255-278]]。

服务端写入时会自动补上时间戳、匿名用户编号（`P-` 加 `userId` 的 SHA-1 前 8 位）、会话的实验条件和任务编号 [[server/src/store.ts:102-116]]。

### GET /api/events

默认返回 JSON 数组，包含服务端补充的全部字段。带 `?format=csv` 时返回 CSV，列为 `at,name,userId,convId,messageId,data`，时间是 ISO 格式，所有值加双引号，`data` 是转义后的 JSON 字符串 [[server/src/index.ts:345-352]]。

> [!warn] CSV 里是原始 userId
> CSV 导出的是 `userId` 而不是 `anonUserId`。如果要交给他人分析，先改用 JSON 导出取 `anonUserId`，或者自行替换。

## 语音

语音路由在启动时挂到 `/api/voice` 下 [[server/src/index.ts:369]]。服务端语音识别、合成和面对面模式依赖可插拔的 `VoiceProvider`，主分支注册了对接本地语音服务的 `sidecar` [[server/src/voice/providers/index.ts:5-8]]。语音服务没在运行时，`transcribe`、`tts` 和 `face` 返回 501，由前端退回浏览器自带的识别和合成，详见 [接入语音服务](/engineering/voice-provider)。

### GET /api/voice/capabilities

返回 `VoiceCapabilities` [[server/src/voice/index.ts:35-45]]：

| 字段 | 含义 |
|---|---|
| `asr` | 有可用的识别 provider 为 `server`，否则 `browser` |
| `tts` | 有可用的合成 provider 为 `server`，否则 `browser` |
| `voiceClone` | 合成 provider 声明的 `cloning`，没声明时有合成即为 `true`；本地语音服务为 `false` |
| `polish` | 恒为 `true`，整理只依赖大模型 |
| `provider` | provider 名称，可能为空 |

### POST /api/voice/transcribe?convId=&userId=

请求体是原始音频字节，`Content-Type` 写音频的 MIME，缺省按 `audio/webm` 处理。服务端会把会话成员的母语作为语言提示传给 provider [[server/src/voice/index.ts:161-163]]。没有 provider 返回 501 `no server ASR provider; use browser recognition`；provider 出错返回 502。成功返回 provider 的识别结果（文本、语言、情绪、韵律等，结构见 [[server/src/voice/provider.ts:10-17]]）。

### POST /api/voice/polish

请求体 `{convId, userId, raw, level?, emotion?, prosody?, alternatives?, events?}`。`raw` 是原始转写，`level` 为 `raw` / `smooth` / `concise`；`alternatives` 是其他识别引擎对同一段录音的结果，`events` 是笑声等声音事件 [[server/src/voice/index.ts:172-174]]。缺 `raw` 返回 400 `raw is required`；会话或用户不存在、模型失败都返回 502 [[server/src/voice/index.ts:170-178]]。

成功返回的结构如下。以冒烟脚本里的原始转写 `嗯……那个，明天的 meeting 我们，呃，……` 为例，模型说删掉了"呃"，服务端在原文里找到它的位置：

```json
{
  "text": "整理后的文本",
  "removed": [{"text": "呃", "reason": "filler"}],
  "removedSpans": [{"start": 21, "end": 22, "text": "呃", "reason": "filler"}],
  "fixed": [],
  "notes": "可选的说明"
}
```

`fixed` 是对照其他识别结果纠正的听错，每项 `{from, to, why?}` [[server/src/voice/index.ts:113]]。`removedSpans` 是服务端把模型返回的删除片段重新定位回原始转写后的偏移量，供前端逐段恢复 [[server/src/voice/index.ts:48-61]]。整理用快模型，关闭推理 [[server/src/voice/index.ts:103-107]]。

### POST /api/voice/upload?convId=&userId=

请求体是原始录音字节。按 `Content-Type` 决定扩展名（wav / ogg / m4a / mp3，其余一律 webm），保存为 `data/audio/rec-<随机ID>.<扩展名>`，记一条 `voice.recorded` 事件，返回 `{"audioUrl": "/audio/rec-....webm"}` [[server/src/voice/index.ts:181-188]]。客户端随后把这个 URL 放进 `send` 帧的 `voice.audioUrl`。

### POST /api/voice/tts

请求体 `{"messageId": "..."}`。消息不存在返回 404 `message not found`；没有合成 provider 返回 501。否则为这条语音消息的每个接收方重新合成母语音频，完成后推送 `message:update` 并返回 `{"ok": true}` [[server/src/voice/index.ts:191-199]]。只对 `sentVia` 为 `voice` 的消息生效，文字消息会直接跳过 [[server/src/voice/index.ts:120]]。

### POST /api/voice/face?convId=&userId=

面对面模式（F17）。请求体是 `multipart/form-data`，含 `audio` 和 `meta` 两个字段，聊天服务端不解析，原样转给语音服务；响应是 `application/x-ndjson` 流，每行一个 JSON，按 `asr`、`delta`、`check`、`done` 的顺序到达，出错时多一行 `error`。音频地址会被改写到下面的取文件路由。语音服务没在运行时返回 501；连不上返回 502 [[server/src/voice/index.ts:201-242]]。字段和流格式详见 [面对面模式](/engineering/face-to-face)。

### GET /api/voice/face/files/:name

从语音服务取面对面模式合成的音频。没有语音服务返回 501，文件不存在返回 404 [[server/src/voice/index.ts:244-251]]。

### GET /audio/*

`data/audio/` 目录的静态托管 [[server/src/index.ts:370]]，原始录音和合成音频都从这里取。

## 前端静态托管

如果仓库根目录下存在 `web/dist`，服务端会托管其中的静态文件，并把所有不以 `api`、`audio`、`ws` 开头的 GET 请求回退到 `index.html`，供前端路由使用 [[server/src/index.ts:373-377]]。Web 界面还在开发中，仓库里暂时没有这个目录，详见 [部署与自托管](/start/deploy)。

## 错误码速查

| 状态码 | 含义 | 出现在 |
|---|---|---|
| 400 | 必填参数缺失或为空 | 新建用户、新建会话、precheck、ask、词条、编辑、事件、polish |
| 400 | 会话或用户不存在 | `/api/ask`（其他接口用 404 或 502） |
| 403 | 实验条件不是 `B` | precheck、ask |
| 403 | 不是消息作者，或消息不存在 | `/api/messages/:id/edit` |
| 404 | 资源不存在 | 用户、会话、提示、词条、版本、标注、消息 |
| 409 | 词条重名或版本冲突，体内带 `current` | 词典新增、词典修改 |
| 501 | 没有可用的服务端语音 provider | transcribe、tts、face |
| 502 | 模型或语音 provider 调用失败 | precheck、transcribe、polish、face |

另外，`PATCH /api/users/:id` 和 `PATCH /api/conversations/:id` 直接读 `req.body` 的属性，没有像其他路由那样做空值保护 [[server/src/index.ts:73]]。调用这两条接口时请始终带上 `Content-Type: application/json` 和一个 JSON 对象。

## 设计取舍

- **写操作的结果以推送为准**。HTTP 返回值只是给调用者的回执，真正让所有成员同步的是 WebSocket 推送。这样多端登录同一个用户、或者别人改了词典时，界面的更新路径只有一条。代价是客户端必须同时处理两种来源的同一份数据。
- **慢操作先回执**。私下问答和重新渲染都立即返回，结果走推送；发送前检查是例外，因为发送者在等它决定发不发，所以同步返回，再用缓存抵消重复点击的成本。
- **检查失败用 502 而不是 500**。前端可以据此区分"言外暂时不可用"和"请求本身有问题"，前者不阻止发送。
- **没有鉴权**。这是课程原型的取舍：所有身份都是自报的。接入真实用户之前，至少需要在这一层加上会话级的身份校验和成员校验。
