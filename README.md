# 言外 Subtext

**跨文化、跨语言的上下文感知聊天。** 每个会话里有一个看过整段对话的 AI「言外」，它结合上下文和每个成员的母语、文化、外语水平与彼此关系，帮每个人读懂"字面之外"的意思，同时把"发不发、怎么说"留给人自己决定。

复旦「社会计算」课程项目。设计文档见 [docs/design.md](docs/design.md)，界面规范见 [docs/ui/spec.md](docs/ui/spec.md)。

**在线体验**：<https://64.177.225.244/app/>（落地页 <https://64.177.225.244/>，文档 <https://64.177.225.244/docs/>）。演示模式下进入时选一个身份即可，之后可随时切换。

> 麦克风（按住说话、面对面、现场字幕）只在 HTTPS 或 localhost 下可用，这是浏览器的限制；微信、Kakao 的内置浏览器里也可能用不了，请点右上角「在浏览器中打开」。

## 「言外」能做什么

| 能力 | 触发 | 谁能看到 |
|---|---|---|
| 个性化渲染：每个接收方一份译文，按关系选语域（如对前辈用敬语），梗/术语/文化/语气/敬语/言外之意原地标注，解释深度按接收方对原文语言的水平分级，并给出多种解读与把握程度 | 消息发出 | 各接收方各自；发送者可预览 |
| 发送前检查：可能被误解或失礼时给出原因、改写（发送者自己的语言）、对方会看到的译文、意思守恒检查 | 点发送前 | 仅发送者 |
| 误会检测：回复看起来误读了前文时，私下分别提示可能误解的一方和原说话人，给出澄清建议 | 新消息到达 | 仅被提示者 |
| 私下问言外："他这句话到底什么意思" | 成员提问 | 仅提问者 |
| 群词典：AI 自动收录梗和术语，成员可增删改；人改过的条目锁定，AI 只能提建议；有版本历史可回滚 | 渲染时 / 成员编辑 | 全体成员 |
| 语音整理（类 Typeless）：混语转写、去口癖和说错重来、按场合调语气，被删片段可逐段恢复 | 按住说话 | 发送者 |
| 语音对语音：为每个接收方合成母语语音（可保留音色） | 语音消息发出 | 各接收方 |
| 我（档案）：言外对你的理解（身份、专业领域、常用术语、说话风格），归纳出来的先待你确认才会用；可设“联系人可见” | 「我」页 | 自己；联系人可见的条目对方也看得到 |
| 邀请链接：链接或二维码，可设有效期、随时撤销；对方免注册，填名字和母语就进群 | 会话「更多 → 邀请」，对方打开 `/join/:token` | 拿到链接的人 |
| 在别的软件里聊：把微信、Kakao 里的消息贴进来（或传截图），读懂 TA 的话；「帮我回」检查你要回的话并给出建议版，言外不代发 | 侧栏「在别的软件里聊？」，也可从系统分享进来 | 仅自己 |
| 现场确认单：把谈定的价格、数量、交期整理成双语对照卡，标出谈定 / 还没定，可打印、扫码各存一份；不是合同 | 交易会话「更多 → 生成确认单」 | 双方 |
| 面对面：一台手机放中间，上下分屏、上半屏倒过来朝向对方，各说各的语言 | 「更多 → 面对面」 | 在场两人 |
| 现场字幕：线下开会时一块屏幕显示字幕，在场的人扫码加入、各看自己语言 | 「更多 → 现场字幕」 | 在场的人 |

界面有三套主题：DeepSeek 蓝（默认，白底冷灰、主蓝 #4D6BFE）、深海夜间、纸墨朱批，在「设置 → 外观」里切换。颜色令牌以 [docs/ui/tokens.css](docs/ui/tokens.css) 为准，`web/src/themes.css` 与它保持一致。

## 快速开始

需要 Node.js 20+。

```bash
git clone https://github.com/likangxian1007/deal-bridge.git
cd deal-bridge
npm install
cp .env.example .env        # 填入 LLM_API_KEY
npm run dev                 # 界面 http://localhost:5173 ，服务 http://localhost:8787
```

首次启动会写入一组演示数据（kk / 지민 / Lucas / Yuki 的联合课题群、一个私聊，以及 kk 和 박서연 的跨境电商会话），并用模型实时渲染这些消息。数据存在 `data/db.json`，删掉即可重置；也可以 `POST /api/demo/reset`。

开发时的地址参数：`?as=u_kk&conv=c_trade` 以某人身份直接进入某个会话；`?split=u_kk,u_lucas` 左右分屏同时看两个人。

### 模型

默认用 DeepSeek（OpenAI 兼容接口）。任何兼容 `/chat/completions` 的服务都可以，改 `.env`：

| 变量 | 说明 |
|---|---|
| `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` | 主模型：个性化渲染、误会检测、私下问答 |
| `LLM_FAST_MODEL` | 快模型：首屏快速译文、发送前检查、语音整理（默认同主模型） |
| `LLM_REASONING_FLAVOR` | `deepseek` / `openai` / `none`（Ollama、vLLM 等用 `none`） |
| `RENDER_EFFORT` | 个性化渲染的推理强度 `off` / `low` / `high`（默认 `low`） |
| `LLM_TIMEOUT_MS` / `LLM_CONCURRENCY` / `LLM_MAX_RETRIES` / `LLM_JSON_MODE` | 单次请求超时（默认 45000）、同时在途请求数（默认 6）、429/5xx 重试次数（默认 2）、是否要求 JSON 输出（默认开） |
| `RENDER_DEADLINE_MS` / `RENDER_FULL_DEADLINE_MS` / `RENDER_FALLBACK_DEADLINE_MS` | 快译首屏、完整标注、失败后直译的时间预算 |
| `VISION_MODEL` / `VISION_BASE_URL` / `VISION_API_KEY` | 读截图用的视觉模型（DeepSeek 只收文字；不设时上传截图会提示不支持）。地址和密钥默认沿用 `LLM_*` |
| `DEEPL_API_KEY` | 可选：实验条件 A 的普通机翻基线 |

### 部署相关

| 变量 | 说明 |
|---|---|
| `PORT` / `HOST` | 监听地址，默认 `8787` / `0.0.0.0` |
| `DATA_DIR` | 数据目录，默认 `data` |
| `AUTH_MODE` | `demo`（默认，身份由客户端声明，配合“以谁的身份看”）或 `token`（首次进入时发放个人令牌，之后每个请求都要带） |
| `SEED_DEMO` | 是否写入演示数据，默认开 |
| `RESEED_ON_UPGRADE` | 演示数据版本升级时会备份旧库并重写；设为 `0` 保留旧库 |
| `CONTEXT_MESSAGES` / `SUMMARY_EVERY` | 送进模型的最近原文条数（默认 20）、每多少条做一次滚动摘要（默认 16） |
| `GLOSSARY_PROMPT_BUDGET` / `GLOSSARY_LOCKED_CAP` | 每次注入提示词的词典字符上限（默认 3000）、额外带上的锁定词条数（默认 12） |
| `VOICE_SIDECAR_URL` | 语音服务（识别 / 合成）地址，默认 `http://127.0.0.1:8790`；连不上时前端退回浏览器自带语音 |

本地模型示例（Ollama）：`LLM_BASE_URL=http://localhost:11434/v1`，`LLM_MODEL=qwen2.5:14b`，`LLM_REASONING_FLAVOR=none`。

## 架构

```
server/                 Node + TypeScript（tsx 运行），Express + WebSocket
  src/coordinator/      「言外」：五种能力共享一份会话记忆（档案 + 关系 + 词典 + 滚动摘要 + 最近原文）
    context.ts          会话记忆的组装
    prompts.ts          各能力的系统提示词
    index.ts            个性化渲染（快译 + 完整标注两段式）、误会检测、私下问答、发送前检查、滚动摘要
  src/voice/            语音：整理接口 + 可插拔 VoiceProvider（ASR / TTS / 音色克隆）
  src/hub.ts            实时推送与按观看者过滤（可见性矩阵，见 design.md §10）
  src/store.ts          JSON 文件存储 + 评估事件日志（data/events.jsonl）
shared/types.ts         前后端共享的数据模型
web/                    Web 界面：Vite + React + TypeScript（开发端口 5173，代理 /api、/ws、/audio）
```

每条消息的原文写入后不再修改；译文、标注、解释都是挂在消息 id 上的派生物，可以重新生成。AI 的改写只在发送前、经发送者点选后生效。

### 主要接口

| 方法 | 路径 | 用途 |
|---|---|---|
| WS | `/ws` | `hello` / `send` / `typing`；服务端推送 `message`、`message:update`、`insight`、`conversation` 等 |
| GET | `/api/bootstrap?userId=` | 当前用户可见的全部会话、消息（已按可见性过滤）和私下提示 |
| POST | `/api/precheck` | 发送前检查 |
| POST | `/api/ask` | 私下问言外 |
| POST/PATCH/DELETE | `/api/conversations/:id/glossary[/:gid]` | 群词典（带版本号冲突检测、回滚） |
| POST | `/api/voice/polish` / `transcribe` / `upload` / `tts` | 语音整理、识别、上传录音、合成 |
| GET/POST/DELETE | `/api/conversations/:id/invites[/:token]` | 邀请链接的列出、生成、撤销 |
| GET/POST | `/api/invites/:token` / `/api/invites/:token/join` | 入会预览与加入（新访客免注册） |
| GET | `/api/events?format=csv` | 导出评估事件 |

### 语音扩展

在 `server/src/voice/providers/` 实现 `VoiceProvider`（见 `provider.ts`）并在 `providers/index.ts` 注册。没有注册或服务不可达时，前端退回浏览器自带的 SpeechRecognition / speechSynthesis。

## 评估支持

会话设置里的 `condition` 对应评估方案的三种实验条件（[docs/evaluation.md](docs/evaluation.md) §2.1）：

- `A`：普通逐句机翻（配置 `DEEPL_API_KEY` 时用 DeepL），没有标记、检查、私问、词典、误会提示
- `B`：言外完整版
- `B'`：同一模型逐句翻译，不给上下文和档案

所有事件按 design.md §13 的名字写入 `data/events.jsonl`，自动带上匿名用户编号、实验条件和任务编号。

## 测试

```bash
npm test            # 单元测试
npm run smoke       # 端到端冒烟：需要先 npm run dev 并使用演示数据
```

## License

MIT
