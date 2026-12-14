---
title: 技术选型与取舍
desc: 服务端只用 Express、ws、nanoid、dotenv 四个运行时依赖，自写 LLM 客户端和 JSON 文件存储；这页说明每个选择的理由和代价。
group: 总览
order: 20
---

言外是一个课程原型，目标是让一组四五个人在浏览器里真实地聊起来，并且能把每次 AI 调用和用户操作记下来做评估。选型的出发点因此很朴素：依赖尽量少，换模型不改代码，一台笔记本 `npm run dev` 就能跑，数据能直接打开看。

这页按层列出实际用到的技术，每项给出代码出处；最后一节集中说代价。模块之间如何协作见 [架构总览](/engineering/overview)。

## 运行时与语言

- **Node.js 20+，ESM**。根目录 `package.json` 声明 `engines.node >= 20`，用 npm workspaces 管理 `server` 子包 [[package.json:7-13]]。
- **TypeScript，不编译**。开发和生产都用 `tsx` 直接运行 `src/index.ts`，`tsc` 只做类型检查（`--noEmit`）[[server/package.json:6-12]]。好处是没有构建产物、没有 source map 问题；代价是生产启动时多一次转译，原型规模下可以忽略。
- **前后端共享类型**。数据模型和 WebSocket 协议都写在 `shared/types.ts`，文件头注明它同时供服务端和 Web 客户端使用 [[shared/types.ts:1-2]]；服务端的 `tsconfig` 把 `../shared` 纳入类型检查范围 [[server/tsconfig.json:13]]。协议字段一改，服务端的类型检查就会报错。详见 [数据模型](/engineering/data-model)。

服务端的全部运行时依赖只有四个：

```code server/package.json:13-18
```

## HTTP 与实时通道

- **Express 5** 负责 REST 接口（用户、会话、词典、发送前检查、私下问答、评估事件导出），请求体上限 2 MB [[server/src/index.ts:23-24]]。
- **ws** 挂在同一个 HTTP server 的 `/ws` 路径上 [[server/src/index.ts:380-381]]，承载 `hello` / `send` / `typing` 三种客户端帧，服务端每 30 秒发一次 ping 保活 [[server/src/index.ts:433-435]]。
- 消息发送走 WebSocket 而不是 REST：客户端发 `send` 帧，服务端写入消息、立即广播，再异步触发言外的三项能力 [[server/src/index.ts:405-427]]。渲染结果分多次以 `message:update` 推回，这正是两段式渲染需要的（见 [个性化渲染](/engineering/rendering)）。
- 推送前按观看者过滤：接收方只拿到自己那份译文，作者拿到全部 [[server/src/hub.ts:36-45]]。这一步放在服务端而不是前端，是为了让"别人的译文和标注不可见"成为数据层面的保证，而不是界面约定。协议细节见 [WebSocket 协议](/engineering/websocket) 和 [实时推送与可见性](/engineering/realtime)。

> [!note] Web 客户端不在仓库里
> 服务端会在 `web/dist` 存在时把它作为静态站点托管，并把非 `/api`、`/audio`、`/ws` 的路径回退到 `index.html` [[server/src/index.ts:373-377]]。但当前仓库没有 `web/` 目录，README 标注为"开发中"。本站描述的行为都以服务端为准。

## 模型接入：自写的 OpenAI 兼容客户端

没有使用任何 LLM SDK。`server/src/llm.ts` 不到 100 行，直接 `fetch` 任意 OpenAI 兼容的 `/chat/completions` 端点，默认是 DeepSeek [[server/src/config.ts:17-31]]。

几个值得注意的细节：

- **推理参数按"风味"切换**。不同服务商控制推理强度的字段不同：`deepseek` 风味在 `off` 时发 `thinking: {type: 'disabled'}`，否则发 `reasoning_effort`；`openai` 风味只发 `reasoning_effort`；`none` 什么都不发，给 Ollama、vLLM 这类不认这些字段的服务用 [[server/src/llm.ts:19-26]]。
- **超时**：每次请求用 `AbortController` 计时，默认 45 秒 [[server/src/config.ts:29]] [[server/src/llm.ts:43-45]]。
- **JSON 输出**：需要结构化结果的调用通过 `chatJSON`，默认带 `response_format: json_object`，可以用 `LLM_JSON_MODE` 关掉 [[server/src/config.ts:30]] [[server/src/llm.ts:41]]。解析时先剥掉 Markdown 代码围栏，再取第一个 `{` 到最后一个 `}` 之间的内容 [[server/src/llm.ts:73-80]]，以兼容不支持 JSON 模式、喜欢加前后缀说明的模型。
- **重试一次**：`chatJSON` 默认在失败（网络错误、超时、解析失败）后再试一次 [[server/src/llm.ts:82-94]]。所以一次渲染最坏要等约 2 × 45 秒才会进入降级路径。
- 默认 `temperature` 0.3，`max_tokens` 4000，各调用点按需覆盖 [[server/src/llm.ts:36-37]]。

### 主模型与快模型

配置里分了两个模型名，快模型默认等于主模型 [[server/src/config.ts:20-23]]。实际分工如下：

| 调用 | 模型 | 推理强度 | 出处 |
|---|---|---|---|
| 完整个性化渲染 | 主模型 | `RENDER_EFFORT`，默认 `low` | [[server/src/coordinator/index.ts:138]] |
| 误会检测 | 主模型 | `low` | [[server/src/coordinator/index.ts:408]] |
| 私下问答 | 主模型 | `low` | [[server/src/coordinator/index.ts:499]] |
| 快速首译 | 快模型 | `off` | [[server/src/coordinator/index.ts:293-294]] |
| 降级直译、实验对照条件 | 快模型 | `off` | [[server/src/coordinator/index.ts:314-315]] |
| 发送前检查 | 快模型 | `off` | [[server/src/coordinator/index.ts:545]] |
| 滚动摘要 | 快模型 | `off` | [[server/src/coordinator/index.ts:575-576]] |
| 语音整理 | 快模型 | `off` | [[server/src/voice/index.ts:105-106]] |

原则是：用户在等、且任务相对机械的（首译、发送前检查、语音整理）用快模型并关掉推理；需要读懂上下文做判断的（完整标注、误会、问答）用主模型。换模型和本地部署的配置见 [模型接入](/engineering/models)。

## 存储：一个 JSON 文件加一个事件日志

- 全部业务数据（用户、会话、消息、私下提示）在内存里是一个对象，落盘为 `data/db.json` [[server/src/store.ts:11-22]]。
- 写入做了 300 毫秒合并：多次修改只触发一次落盘 [[server/src/store.ts:44-50]]；落盘先写 `.tmp` 再 `rename`，避免写到一半崩溃留下半个文件 [[server/src/store.ts:52-57]]。进程收到 `SIGINT` 时同步保存一次 [[server/src/index.ts:443-446]]。
- 评估事件追加写入 `data/events.jsonl`，一行一个 JSON，写入时自动补上匿名用户编号、实验条件和任务编号 [[server/src/store.ts:105-116]]。
- 文件头注释直接写明了定位："够原型用，需要时换 SQLite / Postgres" [[server/src/store.ts:1]]。详见 [存储与评估事件](/engineering/storage)。

## 其他小选择

- **ID**：`nanoid` 的自定义字母表，12 位小写字母和数字 [[server/src/store.ts:9]]。短、URL 安全，放进提示词里也不占多少 token（每条消息在上下文里都带着 `[id]`）。
- **语言识别**：没有引入语言检测库，而是按 Unicode 区段数字符：谚文、假名、汉字、拉丁、西里尔、泰文、阿拉伯文各计一类，按比例判定 [[server/src/coordinator/lang.ts:2-27]]。它只用来在模型回答之前先决定谁需要翻译，模型返回的 `source_lang` 会覆盖它（见 [个性化渲染](/engineering/rendering)）。
- **语音**：ASR / TTS / 音色克隆抽象成可插拔的 `VoiceProvider` 接口 [[server/src/voice/provider.ts:27-42]]，主分支自带一个实现，对接仓库里的 Python 语音服务 `voice-service/`（FastAPI，SenseVoice 和 Whisper 识别，Edge TTS 合成）[[server/src/voice/providers/index.ts:5-8]]。语音服务没开时前端退回浏览器自带的 SpeechRecognition 和 speechSynthesis（见 [接入语音服务](/engineering/voice-provider)）。
- **测试**：单元测试用 Node 自带的 `node:test`，由 `tsx --test` 运行，覆盖语言识别、JSON 容错解析和语音删除片段定位 [[server/test/unit.test.ts:7-31]]；另有一个需要真实模型和运行中服务器的端到端冒烟脚本 [[server/scripts/smoke.ts:1-2]]，见 [测试](/engineering/testing)。

## 设计取舍

**不用数据库。** 好处是零配置、数据一眼可读、研究者可以直接拷走 `db.json` 和 `events.jsonl` 分析。代价是每次落盘都把整个库序列化一遍，消息越多越慢；只能单进程运行；没有查询能力，`findMessage` 要遍历所有会话 [[server/src/store.ts:80-86]]。课程演示和十几组的实验规模下这些都不是问题。

**不用 LLM SDK。** 换成 Ollama 或其他 OpenAI 兼容服务只需要改 `.env`，不需要改代码。代价是流式输出、工具调用、结构化输出校验这些 SDK 提供的能力都没有；目前所有调用都是 `stream: false` [[server/src/llm.ts:38]]，靠"快译先到、完整结果后到"的两段式来缓解等待感。

**不用任务队列。** 每条新消息到达时，`onMessage` 直接以 fire-and-forget 的方式并发启动渲染、误会检测和摘要三个异步任务 [[server/src/coordinator/index.ts:594-598]]。实现简单，但进程重启时正在进行的调用会丢失，消息会停在 `pending` 状态，只能由用户手动重试。

**没有身份认证。** WebSocket 的 `hello` 帧只检查 `userId` 是否存在 [[server/src/index.ts:392-396]]，REST 接口的 `userId` 也直接取自请求体。这是为了支持演示时的"视角切换"（[设计文档 §9](/design/design#9-功能清单与需求映射)），但也意味着这个服务端不能直接暴露在公网上。

> [!warn] 部署注意
> 当前没有登录、鉴权和限流。任何能访问端口的人都可以冒充任意成员、读取其私下提示、调用模型消耗额度。正式部署前至少需要在前面加一层认证。
