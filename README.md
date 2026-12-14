# 言外 Subtext

**跨文化、跨语言的上下文感知聊天。** 每个会话里有一个看过整段对话的 AI「言外」，它结合上下文和每个成员的母语、文化、外语水平与彼此关系，帮每个人读懂"字面之外"的意思，同时把"发不发、怎么说"留给人自己决定。

复旦「社会计算」课程项目。设计文档见 [docs/design.md](docs/design.md)。

> 状态：服务端（AI 协调者 + 实时聊天 + 语音接口）已可运行；Web 界面开发中。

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

## 快速开始

需要 Node.js 20+。

```bash
git clone https://github.com/likangxian1007/deal-bridge.git
cd deal-bridge
npm install
cp .env.example .env        # 填入 LLM_API_KEY
npm run dev                 # http://localhost:8787
```

首次启动会写入一组演示数据（kk / 지민 / Lucas / Yuki 的联合课题群和一个私聊），并用模型实时渲染这些消息。数据存在 `data/db.json`，删掉即可重置；也可以 `POST /api/demo/reset`。

### 模型

默认用 DeepSeek（OpenAI 兼容接口）。任何兼容 `/chat/completions` 的服务都可以，改 `.env`：

| 变量 | 说明 |
|---|---|
| `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL` | 主模型：个性化渲染、误会检测、私下问答 |
| `LLM_FAST_MODEL` | 快模型：首屏快速译文、发送前检查、语音整理（默认同主模型） |
| `LLM_REASONING_FLAVOR` | `deepseek` / `openai` / `none`（Ollama、vLLM 等用 `none`） |
| `RENDER_EFFORT` | 个性化渲染的推理强度 `off` / `low` / `high` |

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
web/                    Web 界面（开发中）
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
