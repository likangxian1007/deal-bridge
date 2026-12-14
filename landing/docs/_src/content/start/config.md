---
title: 配置项
desc: 服务端读取的全部环境变量：默认值、取值范围、在代码里影响哪一处，按服务、模型、上下文、实验四组说明，附常见配置示例。
group: 开始
order: 30
---

言外服务端的所有配置都来自环境变量，集中在一个文件里读取：`server/src/config.ts`，一共 41 行。这一页逐项说明每个变量的默认值和作用。不设置任何变量也能启动，只是没有模型时言外的能力都不可用。

## 怎么读取

服务端启动时先算出仓库根目录，再用 `dotenv` 读取根目录下的 `.env` [[server/src/config.ts:5-6]]：

```code server/src/config.ts:5-6
```

因此 `.env` 必须放在仓库根目录，不是 `server/` 下。无论从哪个目录启动都读同一个文件。`dotenv` 默认不覆盖已经存在的环境变量，所以在命令行或进程管理器里设置的值优先于 `.env`。

几条通用规则：

- **空字符串等于没设置**。代码普遍用 `process.env.X || 默认值` 的写法，`.env.example` 里那些等号后面留空的行（比如 `LLM_FAST_MODEL=`）都会落到默认值。
- **布尔值**：`1`、`true`、`yes`、`on`（不分大小写）为真，其他非空值为假，空值取默认 [[server/src/config.ts:8-11]]。
- **数字**：直接用 `Number()` 转换，没有校验。写错会得到 `NaN`，服务端不会报错提示，要自己留意。
- **枚举**：`LLM_REASONING_FLAVOR` 和 `RENDER_EFFORT` 只是类型断言，不校验取值。

## 总表

| 变量 | 默认值 | 作用 | 出处 |
|---|---|---|---|
| `PORT` | `8787` | HTTP 和 WebSocket 共用的端口 | [[server/src/config.ts:14]] |
| `HOST` | `0.0.0.0` | 监听地址 | [[server/src/config.ts:15]] |
| `DATA_DIR` | `data` | 数据目录，相对仓库根目录解析 | [[server/src/config.ts:16]] |
| `LLM_BASE_URL` | `https://api.deepseek.com` | 模型接口地址，末尾的 `/` 会被去掉 | [[server/src/config.ts:18]] |
| `LLM_API_KEY` | 空 | 模型 API key | [[server/src/config.ts:19]] |
| `LLM_MODEL` | `deepseek-chat` | 主模型 | [[server/src/config.ts:21]] |
| `LLM_FAST_MODEL` | 同 `LLM_MODEL` | 快模型 | [[server/src/config.ts:23]] |
| `LLM_REASONING_FLAVOR` | `deepseek` | 推理参数的写法：`deepseek` / `openai` / `none` | [[server/src/config.ts:28]] |
| `LLM_TIMEOUT_MS` | `45000` | 单次模型请求超时，毫秒 | [[server/src/config.ts:29]] |
| `LLM_JSON_MODE` | `true` | 是否请求 JSON 输出模式 | [[server/src/config.ts:30]] |
| `RENDER_EFFORT` | `low` | 个性化渲染的推理强度：`off` / `low` / `high` | [[server/src/config.ts:35]] |
| `CONTEXT_MESSAGES` | `20` | 提示词里带多少条最近原文 | [[server/src/config.ts:36]] |
| `SUMMARY_EVERY` | `16` | 滚动摘要的更新节奏 | [[server/src/config.ts:37]] |
| `DEEPL_API_KEY` | 空 | 实验条件 A 的 DeepL 机翻基线 | [[server/src/config.ts:33]] |
| `SEED_DEMO` | `true` | 首次启动是否写入演示数据 | [[server/src/config.ts:38]] |

## 服务与存储

**`PORT`、`HOST`** 直接传给 `server.listen` [[server/src/index.ts:439]]。WebSocket 挂在同一个 HTTP 服务器上，不需要单独的端口。默认 `0.0.0.0` 监听所有网卡，局域网里的其他设备也能访问；只想本机访问或者放在反向代理后面时，设成 `127.0.0.1`。

**`DATA_DIR`** 用 `path.resolve(ROOT, ...)` 解析 [[server/src/config.ts:16]]：写相对路径时相对仓库根目录，写绝对路径就用绝对路径。目录不存在会自动创建 [[server/src/store.ts:25-27]]。里面有三样东西：

| 路径 | 内容 |
|---|---|
| `db.json` | 用户、会话、消息、私下提示，全部在一个文件里 |
| `events.jsonl` | 评估事件，每行一条 |
| `audio/` | 原始录音和合成语音，经 `/audio/` 对外提供 |

## 模型

言外只说一种协议：OpenAI 兼容的 `POST {LLM_BASE_URL}/chat/completions` [[server/src/llm.ts:47]]。DeepSeek、OpenAI、通义千问的兼容接口、Ollama、vLLM 都可以接。

**`LLM_API_KEY`** 非空时以 `Authorization: Bearer` 头发送 [[server/src/llm.ts:51]]。服务端认为"模型已配置"的条件是 key 非空，或者 `LLM_BASE_URL` 里出现 `localhost` 或 `127.0.0.1` [[server/src/config.ts:41]]。未配置时所有模型调用直接抛出提示让你配置 key [[server/src/llm.ts:29]]。

**`LLM_MODEL` 和 `LLM_FAST_MODEL`** 分两档，是为了把需要深入理解上下文的任务和需要快速响应的任务分开：

| 用主模型 | 用快模型 |
|---|---|
| 带标注的完整个性化渲染 [[server/src/coordinator/index.ts:138]] | 首屏快译 [[server/src/coordinator/index.ts:293]] |
| 误会检测 [[server/src/coordinator/index.ts:408]] | 发送前检查 [[server/src/coordinator/index.ts:545]] |
| 私下问答 [[server/src/coordinator/index.ts:499]] | 滚动摘要 [[server/src/coordinator/index.ts:575]] |
| | 语音整理 [[server/src/voice/index.ts:105]] |
| | 完整渲染失败后的降级直译 [[server/src/coordinator/index.ts:355]] |
| | 实验条件 A / B' 的基线翻译 [[server/src/coordinator/index.ts:314]] |

主模型的调用没有显式指定模型，由 `chat` 落到 `config.llm.model` [[server/src/llm.ts:31]]。`LLM_FAST_MODEL` 留空时依次退到 `LLM_MODEL`、`deepseek-chat`，也就是两档用同一个模型。

**`LLM_REASONING_FLAVOR`** 决定怎么告诉模型"要不要思考、想多深"。不同服务商的参数写法不同：

```code server/src/llm.ts:19-26
```

- `deepseek`：关闭推理时发 `thinking: {type: "disabled"}`，否则发 `reasoning_effort`。
- `openai`：关闭时什么都不发，否则发 `reasoning_effort`。
- `none`：任何时候都不发。Ollama、vLLM 和老接口不认识这些参数，有的会直接报错，用这个值。

写了这三个以外的值时，按 `openai` 的方式处理。

**`LLM_TIMEOUT_MS`** 是单次请求的超时，到时间就中止请求并报超时 [[server/src/llm.ts:43-44]]。`chatJSON` 失败后会再试一次 [[server/src/llm.ts:82-94]]，所以一次结构化调用最坏要等两倍超时。本地跑大模型时如果经常超时，调大这个值。

**`LLM_JSON_MODE`** 为真时，需要结构化输出的请求会带上 `response_format: {type: "json_object"}` [[server/src/llm.ts:41]]。有些兼容接口不支持这个参数会报错，这时设成 `false`。关掉后服务端仍然会从回答里抠出 JSON，能容忍代码块和前后的说明文字 [[server/src/llm.ts:73-80]]。

## 推理强度与上下文

**`RENDER_EFFORT`** 只影响带标注的完整渲染这一步 [[server/src/coordinator/index.ts:138]]。`off` 最快，`high` 对言外之意的判断可能更细，但更慢更贵。其他能力的推理强度写死在代码里：误会检测和私下问答用 `low`，发送前检查、快译、摘要、语音整理都是 `off`。

**`CONTEXT_MESSAGES`** 是每次调用模型时带上的最近原文条数 [[server/src/coordinator/context.ts:72]]。更早的消息不会逐条出现在提示词里，而是由滚动摘要代替。首屏快译不受这个值影响，固定只带 6 条 [[server/src/coordinator/index.ts:284]]。

**`SUMMARY_EVERY`** 控制滚动摘要多久更新一次 [[server/src/coordinator/index.ts:562-568]]。每来一条新消息，服务端计算有多少条消息已经滑出最近窗口、但还没进摘要；这个数达到 `max(4, SUMMARY_EVERY / 2 向下取整)` 时，用快模型把它们并入摘要。默认值下，窗口外累积 8 条就更新一次。

两个值一起决定提示词的长度：窗口越大，模型看到的原文越多，判断越准，但每次调用越贵越慢。

## 实验与演示

**`DEEPL_API_KEY`** 只在实验条件 A（普通机翻基线）的会话里使用 [[server/src/coordinator/index.ts:306-307]]。key 以 `:fx` 结尾时请求 DeepL 免费版的地址，否则请求付费版 [[server/src/coordinator/index.ts:336]]。不配置时，条件 A 改用快模型按"逐句直译"的提示词翻译。实验条件的含义见 [评估方案](/design/evaluation)。

**`SEED_DEMO`** 为真且数据目录里没有 `db.json` 时，启动会写入演示数据 [[server/src/index.ts:31]]。只在首次启动生效；已有数据时它不起作用。正式部署建议设为 `false`。`POST /api/demo/reset` 不看这个开关，总会重建演示数据。

## 不在 config.ts 里的变量

冒烟脚本单独读一个 `BASE_URL`，指定要测试的服务器地址，缺省 `http://localhost:8787` [[server/scripts/smoke.ts:5]]。它只影响 `npm run smoke`，服务端不读。

## 配置示例

DeepSeek（默认，只需要 key）：

```bash
LLM_API_KEY=sk-...
```

本地 Ollama：

```bash
LLM_BASE_URL=http://localhost:11434/v1
LLM_MODEL=qwen2.5:14b
LLM_REASONING_FLAVOR=none
LLM_TIMEOUT_MS=120000
```

主模型用强模型、其余用便宜模型：

```bash
LLM_BASE_URL=https://api.openai.com/v1
LLM_API_KEY=sk-...
LLM_MODEL=<强模型名>
LLM_FAST_MODEL=<便宜模型名>
LLM_REASONING_FLAVOR=openai
```

服务器部署：

```bash
HOST=127.0.0.1
PORT=8787
DATA_DIR=/var/lib/yanwai
SEED_DEMO=false
```

> [!note] 修改后要重启
> 配置在模块加载时读取一次 [[server/src/config.ts:13-39]]，运行中改 `.env` 不会生效。`.env` 不是被 `import` 的源码，`npm run dev` 的 `tsx watch` 不会因为它变化而重启，改完需要手动重启。
