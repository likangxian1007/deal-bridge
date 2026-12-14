---
title: 常见问题
desc: 跑不起来、看不到译文、模型怎么换、数据存在哪、为什么有的功能返回 403，按现象查。
order: 20
---

## 启动后日志里写着 LLM: NOT CONFIGURED

没有配置模型。在仓库根目录建 `.env`，至少写上 `LLM_API_KEY`；用本地模型（如 Ollama）时把 `LLM_BASE_URL` 指向 `localhost`，可以不填 key [[server/src/config.ts:41]]。改完重启服务。没有模型时聊天照常收发，只是不会有译文和注解。详见 [配置项](/start/config)。

## 消息发出去了，对方一直显示"翻译中"

按顺序检查：

1. 打开 `/api/health`，看 `llm` 是否为 `true`。
2. 看服务端日志里有没有 `[render] failed`。完整渲染失败时，言外会自动降级为普通翻译并标记 `fallback`；如果连降级也失败，那条译文会变成 `error`。
3. 模型响应太慢时会在 `LLM_TIMEOUT_MS`（默认 45 秒）后中止 [[server/src/llm.ts]]。换一个更快的模型，或把 `RENDER_EFFORT` 调成 `off`。

单条消息可以用 `POST /api/messages/:id/retry` 重新渲染。

## 为什么发送前检查、私下问返回 403

这个会话被设成了对照实验条件 A 或 B'。对照条件下只保留翻译，言外的其他能力都会关闭 [[server/src/index.ts:147]]。把会话设置里的 `condition` 改回 `B` 即可。见 [实验条件](/engineering/experiment)。

## 发送前检查失败，会不会拦住消息

不会。检查失败时接口返回 502，前端应当照常允许发送；设计上任何一次 AI 失败都不阻塞人和人的交流 [[server/src/index.ts:149-159]]。

## 怎么换模型

模型接入走 OpenAI 兼容的 `/chat/completions`，换模型只需要改环境变量：`LLM_BASE_URL`、`LLM_MODEL`、`LLM_FAST_MODEL`，以及推理强度的写法 `LLM_REASONING_FLAVOR`（`deepseek`、`openai` 或 `none`）。默认是 DeepSeek。见 [模型接入与推理强度](/engineering/models)。

## 数据存在哪里，怎么清空

全部在 `DATA_DIR`（默认 `data/`）下：`db.json` 是用户、会话、消息、词典和提示；`events.jsonl` 是评估事件；`audio/` 是录音和合成语音。

- 想回到演示数据：`POST /api/demo/reset`，会清空数据并重新生成演示群聊。
- 想完全从头开始：停掉服务，删除 `data/` 目录再启动。`SEED_DEMO=false` 时不会生成演示数据。

见 [存储与评估事件](/engineering/storage)。

## 演示数据里的四个人是谁

kk（中文，上海）、지민（韩语，首尔，课题组里高一届的前辈）、Lucas（英语，美国德州的交换生）、Yuki（日语，东京的交换生，习惯委婉表达）。一个四人群聊加一个一对一聊天，首次启动时由言外实时渲染，所以演示里看到的是真实的模型输出 [[server/src/seed.ts]]。

## 语音识别要装什么

不装也能用：语音服务没开时，识别和朗读回退到浏览器的 SpeechRecognition 和 speechSynthesis，服务端的语音整理（去口头禅、口误）照常可用。想要更准的识别和服务端朗读，按 `voice-service/README.md` 装好 PyTorch 和依赖，再运行 `npm run voice` [[voice-service/README.md:16-23]]，聊天服务端检测到它在线就会自动使用。有 NVIDIA 显卡会快很多；只有 CPU 时设 `VOICE_DUAL_ASR=0` 只用一个识别引擎。详见 [语音整理与语音对语音](/engineering/voice#本地语音服务)。

## 我的 API key 会被提交到仓库吗

不会，前提是只写在 `.env` 里。`.env` 已在 `.gitignore` 中。不要把 key 写进代码、文档或提交说明。

## 这份文档和代码对不上

每页顶部写着按哪个提交核对的。代码改了之后，改对应的 `landing/docs/_src/content/` 下的 Markdown，再运行 `node landing/docs/_src/build.mjs`。文中的代码出处在构建时从仓库读取，行号不对时构建会给出警告。
