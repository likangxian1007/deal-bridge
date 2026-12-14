---
title: 模型接入与推理强度
desc: 所有模型调用都走 llm.ts 里一个不到百行的 OpenAI 兼容客户端；主模型做重活，快模型做要等的活，推理参数按三种方言发送，也能直接接本地 Ollama。
group: 模型
order: 150
---

言外的五种能力和语音整理，归根到底都是"拼一段提示词，调一次大模型，拿回一个 JSON"。这件事全部收在 `server/src/llm.ts` 里：一个直接用 `fetch` 调 `/chat/completions` 的小客户端，没有引入任何 SDK。默认连 DeepSeek，但任何 OpenAI 兼容的接口都能接，包括 OpenAI、Qwen、vLLM 和本机的 Ollama（[[.env.example:3]]）。

本页讲清楚四件事：怎么配置、一次调用发出去的请求长什么样、推理强度怎么映射到不同厂商的参数、主模型和快模型分别用在哪里。提示词本身见 [提示词设计](/engineering/prompts)。

## 配置

所有模型相关的配置都从环境变量读，集中在 `config.llm`：

```code server/src/config.ts:17-31
```

| 变量 | 默认值 | 作用 |
|---|---|---|
| `LLM_BASE_URL` | `https://api.deepseek.com` | 接口根地址，末尾的 `/` 会被去掉，请求发到 `<base>/chat/completions` |
| `LLM_API_KEY` | 空 | 有值时作为 `Bearer` 头发送 |
| `LLM_MODEL` | `deepseek-chat` | 主模型 |
| `LLM_FAST_MODEL` | 同 `LLM_MODEL` | 快模型 |
| `LLM_REASONING_FLAVOR` | `deepseek` | 推理参数方言：`deepseek` / `openai` / `none` |
| `LLM_TIMEOUT_MS` | `45000` | 单次请求超时 |
| `LLM_JSON_MODE` | `true` | 是否发送 `response_format: json_object` |
| `RENDER_EFFORT` | `low` | 个性化渲染的推理强度（[[server/src/config.ts:34-35]]） |

`LLM_TIMEOUT_MS` 和 `LLM_JSON_MODE` 没有写进 `.env.example`，需要时手动加。

## 一次调用：chat()

```code server/src/llm.ts:28-70
```

请求体固定为两条消息：一条 `system`、一条 `user`（[[server/src/llm.ts:32-35]]）。言外不做多轮对话，会话历史、成员档案、词典这些"记忆"全部拼在 `user` 文本里（见 `memoryBlock`，[[server/src/coordinator/context.ts:83-101]]），所以每次调用都是无状态的。

其余默认值：`temperature` 0.3，`max_tokens` 4000，`stream: false`（[[server/src/llm.ts:36-38]]）。各调用方一般会自己传 `maxTokens`，见下文的表。

**超时**：每次请求用一个 `AbortController` 计时，默认 45 秒后中断，并统一抛出 `LLM request timed out`（[[server/src/llm.ts:43-45]]、[[server/src/llm.ts:64-66]]）。调用方也可以传入自己的 `signal`，两者任一触发都会中断请求；不过外部中断同样会被报成"超时"，目前没有调用方传 `signal`。

**错误**：HTTP 非 2xx 时抛 `LLMError`，消息里带状态码和响应体前 300 个字符；返回内容为空也抛错（[[server/src/llm.ts:56-62]]）。未配置时直接抛出中文提示，让人一眼知道要去填 `.env`（[[server/src/llm.ts:29]]）。

## 结构化输出：jsonMode、parseJSON、chatJSON

所有能力都要求模型"只返回 JSON"。为了在各家接口上都能用，这里做了三层保险。

第一层是 JSON 模式。调用方要 JSON 且 `jsonMode` 打开时，请求里加 `response_format: {type: 'json_object'}`（[[server/src/llm.ts:41]]）。不支持这个参数的后端可以设 `LLM_JSON_MODE=false` 关掉。

第二层是宽容解析。即使模型在 JSON 外面包了代码块或说了几句话，`parseJSON` 也能把对象抠出来：

```code server/src/llm.ts:72-80
```

先找三个反引号围起来的代码块（可带 `json` 标记），没有就用全文；然后取第一个 `{` 到最后一个 `}` 之间的部分解析。单元测试覆盖了"带代码块"和"前后有杂字"两种情况（[[server/test/unit.test.ts:14-17]]）。

第三层是重试。`chatJSON` 强制 `json: true`，默认失败后再试一次，网络错误、HTTP 错误、解析失败都会触发重试；只有调用方主动中断时不重试（[[server/src/llm.ts:82-94]]）。注意每次尝试各有自己的 45 秒超时，所以一次 `chatJSON` 最坏要等约 90 秒才最终失败。

## 推理强度：reasoningParams

调用方用统一的 `effort: 'off' | 'low' | 'high'` 表达"要不要深想"（[[server/src/llm.ts:4]]），不传就是 `off`（[[server/src/llm.ts:39]]）。不同厂商控制推理的参数不一样，`reasoningParams` 按 `LLM_REASONING_FLAVOR` 翻译成对应字段：

```code server/src/llm.ts:19-26
```

| flavor | `effort: 'off'` | `effort: 'low'` / `'high'` | 适用 |
|---|---|---|---|
| `deepseek` | `thinking: {type: 'disabled'}` | `reasoning_effort: <effort>` | DeepSeek（默认） |
| `openai` | 不发送 | `reasoning_effort: <effort>` | OpenAI 及兼容的推理模型 |
| `none` | 不发送 | 不发送 | Ollama、vLLM、较老的接口（[[server/src/config.ts:24-28]]） |

`deepseek` 方言下 `off` 会显式发送关闭字段，而不是省略，不依赖模型自己的默认行为；`openai` 方言下 `off` 什么都不发。`none` 用于根本不认识这些字段的后端，避免参数报错。

## 主模型与快模型

两个模型的分工原则写在配置注释里：主模型做个性化渲染、误会检测、私下问答；快模型做发送前检查和语音整理（[[server/src/config.ts:20-23]]）。实际每个调用点的参数如下：

| 调用 | 模型 | effort | maxTokens | 出处 |
|---|---|---|---|---|
| 完整个性化渲染（含标注、词典候选） | 主 | `RENDER_EFFORT`，默认 `low` | 6000 | [[server/src/coordinator/index.ts:138]] |
| 误会检测 | 主 | `low` | 2000 | [[server/src/coordinator/index.ts:408]] |
| 私下问言外 | 主 | `low` | 1500 | [[server/src/coordinator/index.ts:499]] |
| 快速首译 | 快 | `off` | 1200 | [[server/src/coordinator/index.ts:285-296]] |
| 发送前检查 | 快 | `off` | 2500 | [[server/src/coordinator/index.ts:545]] |
| 滚动摘要 | 快 | `off` | 800 | [[server/src/coordinator/index.ts:572-578]] |
| 渲染失败时的降级直译 | 快 | `off` | 800 | [[server/src/coordinator/index.ts:352-358]] |
| 实验对照组 A / B' 的翻译 | 快 | `off` | 800 | [[server/src/coordinator/index.ts:308-317]] |
| 语音整理 | 快 | `off` | 1500 | [[server/src/voice/index.ts:103-107]] |

划分的依据是"谁在等"：

- **用户正等着的，用快模型、关推理**。发送前检查卡在发送按钮上，语音整理卡在松手之后，摘要和降级直译是辅助性的。
- **结果要细、可以晚一点的，用主模型、开低推理**。完整渲染要同时决定语域、标注和多种解读，误会检测要保守判断，这两件事值得多想一步。渲染的等待用双轨来掩盖：完整渲染和快速首译同时发出，快速译文一两秒先到，标记为 `refining`，完整结果到达后替换（[[server/src/coordinator/index.ts:137-150]]）。

渲染结果会在 `modelVersion` 里记下主模型名（[[server/src/coordinator/index.ts:221]]），对照组记快模型名或 `deepl`（[[server/src/coordinator/index.ts:318]]），方便评估时区分。

## llmConfigured：怎样算"已配置"

判断只有一行（[[server/src/config.ts:41]]）：有 API key，或者接口地址里出现 `localhost` / `127.0.0.1`，就算已配置。后一条是为本地模型开的口子：Ollama 这类服务不需要 key，`chat()` 也只在 key 非空时才加 `Authorization` 头（[[server/src/llm.ts:51]]）。

这个判断用在几处：`chat()` 入口拦截（[[server/src/llm.ts:29]]）、`/api/health` 和 `/api/bootstrap` 的 `llm.configured` 字段（[[server/src/index.ts:45]]、[[server/src/index.ts:91]]）、首次启动时是否渲染演示消息（[[server/src/index.ts:34]]），以及启动日志里显示模型名还是 `NOT CONFIGURED`（[[server/src/index.ts:440]]）。

> [!warn] 局域网地址不会被识别
> 判断只认 `localhost` 和 `127.0.0.1` 两个字面值。模型跑在局域网另一台机器（如 `192.168.x.x`）、`0.0.0.0` 或 Docker 的 `host.docker.internal` 上时会被当成"未配置"，所有调用直接报错。这时给 `LLM_API_KEY` 填任意非空占位值即可绕过。

## 接本地 Ollama

README 给了一个可用的组合（[[README.md:46]]）：

```
LLM_BASE_URL=http://localhost:11434/v1
LLM_MODEL=qwen2.5:14b
LLM_REASONING_FLAVOR=none
```

- `LLM_API_KEY` 留空即可，地址里有 `localhost`，`llmConfigured()` 为真。
- `LLM_REASONING_FLAVOR` 必须是 `none`，否则会带上 Ollama 不认识的推理字段。
- 如果所用版本的兼容接口不接受 `response_format`，设 `LLM_JSON_MODE=false`；`parseJSON` 仍会从纯文本回答里抽取 JSON。
- 本地模型生成慢，完整渲染最多要 6000 个 token，45 秒很可能不够，建议同时调大 `LLM_TIMEOUT_MS`。也可以给 `LLM_FAST_MODEL` 配一个更小的模型，专门承担上表里的快模型调用。

## 设计取舍

- **自己写客户端，不用 SDK**。只需要一个接口、两条消息、几个参数，自己写不到一百行，换后端只改环境变量。代价是流式输出、工具调用这些能力都没有，需要时要自己补。
- **不流式，用双轨渲染换首屏速度**。`stream: false` 让解析简单可靠（整段 JSON 一次拿到），首屏延迟靠快模型的快速首译来压。代价是每条消息至少两次调用。
- **用 JSON 约定，不用函数调用**。各家对 function calling 的支持参差不齐，"只返回 JSON + 宽容解析 + 重试一次"在本地小模型上也能工作。代价是字段缺失或类型不对只能在调用方逐个兜底，例如 `asKind` / `asConf` 对枚举值的归一化（[[server/src/coordinator/index.ts:24-27]]）。
