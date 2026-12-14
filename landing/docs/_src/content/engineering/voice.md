---
title: 语音整理与语音对语音
desc: 按住说话后由两个识别引擎各听一遍，快模型对照纠错并去掉口癖和说错重来，被删片段可逐段恢复；语音消息发出后为每个接收方合成母语语音，语音服务没开时退回浏览器。
group: 语音
order: 130
---

语音在言外里分两段。第一段在发送前：用户按住说话，松手后拿到一段原始转写，言外把"嗯、那个、三点不对四点"这类口语痕迹整理掉，填进输入框，同时告诉用户删了哪几段，每一段都能点回来。第二段在发送后：这条消息被渲染成每个接收方的母语译文之后，再为每个接收方各合成一段母语语音。对应设计文档的 R7 和 R8（[[docs/design.md:259-263]]）。

聊天服务端的语音代码在 `server/src/voice/` 下：`index.ts` 是路由和流程，`polish-prompt.ts` 是整理用的提示词，`provider.ts` 定义可插拔的识别 / 合成引擎接口，`providers/sidecar.ts` 是对接本地语音服务的实现。语音服务本身是仓库根下的 `voice-service/`，一个独立的 Python 进程。引擎怎么接见 [接入语音服务](/engineering/voice-provider)，线下一台手机两人用的链路见 [面对面模式](/engineering/face-to-face)。

> [!note] 语音服务开着和没开着
> 主分支注册了唯一一个 provider：本地语音服务 [[server/src/voice/providers/index.ts:5-8]]。用 `npm run voice` 启动它以后 [[package.json:20]]，识别走 SenseVoice 加 Whisper，朗读走 Edge TTS；没启动时探活失败，`/capabilities` 返回 `asr: 'browser'`、`tts: 'browser'`，`/transcribe` 和 `/tts` 返回 501，客户端退回浏览器自带的识别和朗读 [[server/src/voice/providers/index.ts:1-2]]。整理只依赖大模型，两种情况下都可用。

## 整体流程

```flow
{
  "title": "一条语音消息的旅程",
  "cols": 5,
  "nodes": [
    {"id": "mic", "label": "按住说话", "sub": "浏览器录音", "col": 1, "row": 1},
    {"id": "asr", "label": "转写", "sub": "服务端或浏览器", "col": 2, "row": 1},
    {"id": "polish", "label": "/polish", "sub": "快模型整理", "col": 3, "row": 1},
    {"id": "draft", "label": "草稿", "sub": "恢复片段·发送前检查", "col": 4, "row": 1},
    {"id": "upload", "label": "/upload", "sub": "原声存 data/audio", "col": 1, "row": 2},
    {"id": "send", "label": "/ws send", "sub": "sentVia=voice", "col": 4, "row": 2},
    {"id": "render", "label": "个性化渲染", "sub": "renderMessage", "col": 5, "row": 2},
    {"id": "tts", "label": "逐人合成", "sub": "每个接收方一份", "col": 5, "row": 3},
    {"id": "audio", "label": "/audio", "sub": "静态音频目录", "col": 4, "row": 3}
  ],
  "edges": [
    {"from": "mic", "to": "asr", "label": "录音"},
    {"from": "asr", "to": "polish", "label": "raw"},
    {"from": "polish", "to": "draft", "label": "text+spans"},
    {"from": "mic", "to": "upload", "label": "原声"},
    {"from": "draft", "to": "send", "label": "发送"},
    {"from": "upload", "to": "send", "label": "audioUrl"},
    {"from": "send", "to": "render", "label": "onMessage"},
    {"from": "render", "to": "tts", "label": "onRendered"},
    {"from": "tts", "to": "audio", "label": "写文件"}
  ],
  "steps": [
    {"nodes": ["mic", "asr"], "edges": [0], "text": "客户端先看 capabilities：asr 为 server 时把录音 POST 到 /api/voice/transcribe，为 browser 时用浏览器自带的 SpeechRecognition。语音服务开着时是前者，两个识别引擎各给一份结果。"},
    {"nodes": ["mic", "upload"], "edges": [3], "text": "原始录音另外上传到 /api/voice/upload，存成 data/audio/rec-<id>.<ext>，拿回一个 audioUrl，供接收方听原声。"},
    {"nodes": ["asr", "polish"], "edges": [1], "text": "原始转写交给 /api/voice/polish，快模型先对照另一个引擎的结果纠正听错，再按会话场合去口癖、去说错重来，并逐条列出改了什么、删了什么。"},
    {"nodes": ["polish", "draft"], "edges": [2], "text": "整理结果进入草稿，被删片段带着在原始转写里的位置返回，界面可以逐段恢复。草稿发出前照常走发送前检查。"},
    {"nodes": ["draft", "upload", "send"], "edges": [4, 5], "text": "客户端发 send 帧，sentVia 为 voice，voice 字段里带 audioUrl、原始转写、removedSpans 等。"},
    {"nodes": ["send", "render"], "edges": [6], "text": "服务端照常为每个接收方渲染译文，只是提示模型这条消息是口语整理来的，译文保持口语感。"},
    {"nodes": ["render", "tts", "audio"], "edges": [7, 8], "text": "渲染结束后触发 onRendered 钩子，有合成引擎时为每个接收方合成一段母语音频，写到 /audio 下并挂到该接收方的 rendering 上。"}
  ]
}
```

## 能力探测：capabilities

客户端启动时从 `/api/bootstrap` 拿到一份 `voice` 字段（[[server/src/index.ts:92]]），也可以单独请求 `GET /api/voice/capabilities`（[[server/src/voice/index.ts:152]]）。结构定义在 [[shared/types.ts:321-327]]：

```code server/src/voice/index.ts:35-45
```

- `asr` / `tts`：有可用的服务端引擎时为 `server`，否则为 `browser`，客户端据此决定走服务端接口还是浏览器的 `SpeechRecognition` / `speechSynthesis`（约定写在 [[server/src/voice/index.ts:1-2]] 和 [[server/src/voice/providers/index.ts:1-2]]）。
- `voiceClone`：取合成引擎自己声明的 `cloning`，没有声明时只要有合成引擎就为 `true`（[[server/src/voice/index.ts:41]]）。本地语音服务声明了 `cloning: false`（[[server/src/voice/providers/sidecar.ts:37]]），所以语音服务开着时它是 `false`。某一段音频是否真的保留了音色，看每个 rendering 上的 `tts.voicePreserved`。
- `polish`：恒为 `true`。整理只依赖大模型，不依赖语音引擎。

"可用"由 `activeProvider` 判断：按注册顺序找第一个实现了对应方法、且 `available()` 返回真（或没实现 `available`）的 provider，探活抛异常按不可用处理（[[server/src/voice/index.ts:23-33]]）。

> [!note] 浏览器回退的代码不在本仓库
> 服务端只负责报告 `browser` 和在没有引擎时返回 501（[[server/src/voice/index.ts:157]]、[[server/src/voice/index.ts:196]]）。真正调用 `SpeechRecognition` / `speechSynthesis` 的是 Web 客户端，客户端仍在开发中，尚未合入 main（[[README.md:7]]）。

## 语音整理：POST /api/voice/polish

请求体是 `{convId, userId, raw, level?, emotion?, prosody?, alternatives?, events?}`，`raw` 必填，缺了返回 400；模型出错返回 502（[[server/src/voice/index.ts:170-178]]）。核心在 `polish()`：

```code server/src/voice/index.ts:63-116
```

几个要点：

- **带上下文整理**。给模型的输入不只是转写，还拼了会话记忆（成员档案、词典、摘要、最近消息，见 `memoryBlock`，[[server/src/coordinator/context.ts:83-101]]）、说话人是谁、私聊还是群聊、说话人和每个其他成员的关系（[[server/src/voice/index.ts:78-96]]）。这样"对前辈稍微客气一点"才有依据。
- **用快模型、关推理**：`model: config.llm.fastModel`、`effort: 'off'`、`maxTokens: 1500`（[[server/src/voice/index.ts:103-107]]）。松手到文字出现的等待直接影响手感，所以这里不用主模型。模型选择见 [模型接入与推理强度](/engineering/models)。
- **对照另一个识别引擎**。`alternatives` 是同一段录音被其他识别引擎听成的样子，和原始转写不同的才会以 `Another recogniser heard` 附在后面（[[server/src/voice/index.ts:91-93]]）。服务端识别时，语音服务把两个引擎的结果都放在 `segments` 里返回（[[server/src/voice/providers/sidecar.ts:57-58]]），由客户端转交给 `/polish`。模型据此纠正的词逐条放进 `fixed`，`from` 和 `to` 相同的会被过滤掉（[[server/src/voice/index.ts:113]]）。
- **兜底**：模型返回的 `text` 为空时退回原始转写（[[server/src/voice/index.ts:110]]）。
- `emotion` 和 `events`（笑声等）会写进提示词（[[server/src/voice/index.ts:85-86]]），提示词据此决定保不保留玩笑语气；`prosody` 被接收了但没有进入提示词，只是透传占位。

提示词 `POLISH_SYSTEM` 分三步（[[server/src/voice/polish-prompt.ts:5-19]]）：

1. **纠正听错**：以原始转写为底稿，只在有把握时改词，名字、术语和梗按词典的写法拼，每处改动列进 `fixed`，拿不准就不改（[[server/src/voice/polish-prompt.ts:7-9]]）。
2. **整理**：保留自然的中英混说不翻译；去掉口癖、说错重来（"三点，不对，四点"只留"四点"）、结巴重复；保留全部内容、名字、数字和态度，不加新内容（[[server/src/voice/polish-prompt.ts:11-13]]）。
3. **按场合调语气**：按听的人是谁轻微调整礼貌程度，不改立场、决定和事实（[[server/src/voice/polish-prompt.ts:15]]）。

每个删掉的片段按原样、按顺序列出并标原因；调了语气或纠正了听错，用说话人母语写一句 `notes`（[[server/src/voice/polish-prompt.ts:17-18]]）。

### 三档整理强度

`level` 取 `raw` / `smooth` / `concise`（[[shared/types.ts:116]]），由 `levelInstruction` 追加一行指令（[[server/src/voice/polish-prompt.ts:21-30]]）：

| 档位 | 做什么 | 是否调语气 |
|---|---|---|
| `raw` | 只纠正听错和标点，什么都不删，`removed` 必须为空 | 不调 |
| `smooth`（默认，不传也是它） | 整理成通顺自然的聊天书面语 | 按场合轻调 |
| `concise` | 整理后再压成同样内容下最短的自然说法 | 按场合轻调 |

### 被删片段为什么能逐段恢复

模型只返回被删片段的文本，不返回位置。如果直接让模型给下标，中文和混排文本里它几乎一定数错。所以服务端用 `locateRemoved` 自己把片段映射回原始转写的 `[start, end)`：

```code server/src/voice/index.ts:48-61
```

- 维护一个游标，从上一段的结尾往后找，这样"我们，呃，我们"里两个"我们"能按顺序对上。
- 往后找不到时再从头找一次；还找不到就丢弃这一条，不报错。
- `reason` 不在 `filler / false-start / repeat / other` 里的一律记为 `other`。
- 最后按 `start` 排序。

返回值里的 `removedSpans` 正好对上 `VoiceInfo.removedSpans`（[[shared/types.ts:109-128]]），客户端拿着 `start/end` 就能在"整理前"的原文上高亮，并把任意一段插回去。恢复动作的埋点事件名已经定义为 `voice.restored_removed_span`（[[shared/types.ts:272]]）。这段逻辑有单元测试，用的正是设计文档里的例句，断言每个 span 切出来都等于原文片段、且顺序单调（[[server/test/unit.test.ts:19-31]]）。`npm run smoke` 的第 5 步会对演示群跑一次真实整理（[[server/scripts/smoke.ts:62-75]]）。

## 发送语音消息

客户端发送时用普通的 `send` 帧，只是带上 `sentVia: 'voice'` 和 `voice` 对象（[[shared/types.ts:296-306]]）。服务端原样存进消息，记一条 `voice.sent` 埋点，然后和文字消息一样进入 `onMessage`（[[server/src/index.ts:405-426]]）。

语音消息在言外内部只有两处区别对待：会话记忆里这条消息会带 `[voice]` 标记（[[server/src/coordinator/context.ts:68]]）；个性化渲染时额外告诉模型"这是口语整理来的，译文保持口语语气"（[[server/src/coordinator/index.ts:123]]）。

原始录音通过 `POST /api/voice/upload` 单独上传，请求体是原始字节，上限 25 MB，按 `Content-Type` 决定扩展名，存为 `rec-<id>.<ext>`，返回 `/audio/...` 地址（[[server/src/voice/index.ts:181-188]]）。

## 语音对语音：synthesizeForMessage

协调者在每条消息渲染完成后调用 `afterRender`，依次触发通过 `onRendered` 注册的钩子（[[server/src/coordinator/index.ts:29-34]]、[[server/src/coordinator/index.ts:368-372]]）。语音模块在建路由时把 `synthesizeForMessage` 挂了上去（[[server/src/voice/index.ts:149]]）：

```code server/src/voice/index.ts:119-146
```

- 不是语音消息直接返回；没有合成引擎也直接返回，留给客户端用 `speechSynthesis` 朗读译文（[[server/src/voice/index.ts:120-122]]）。
- **每个接收方一份**。遍历 `m.renderings`：状态为 `done` 的合成译文，`same-lang`（接收方和说话人同语言）的合成原文，`pending` / `error` 的跳过（[[server/src/voice/index.ts:127]]）。作者自己没有 rendering，所以不会给自己合成。
- 发送者原声的本地路径作为 `referenceAudioPath` 传给引擎，供做音色克隆的引擎使用；`emotion` 和 `prosody` 打包成 JSON 字符串放在 `style` 里（[[server/src/voice/index.ts:123-124]]）。本地语音服务不做克隆，只把 `style` 转过去（[[server/src/voice/providers/sidecar.ts:62-68]]），由它按说话人的语速、音高和情绪调 Edge TTS 的参数（[[voice-service/app.py:265-273]]）。
- 产物写成 `tts-<消息id>-<接收方id>.<ext>`，挂到 `r.tts = {audioUrl, voicePreserved, style}`（[[server/src/voice/index.ts:135-138]]）。引擎是否真的用了说话人的音色由它自己回报，界面据此如实标注，对应 [设计文档 §11](/design/design#11-失败与降级) 的"声音克隆不可用时标注未保留音色"。
- 单个接收方合成失败只打日志，不影响其他人；全部结束后广播一次消息更新（[[server/src/voice/index.ts:139-145]]）。

`POST /api/voice/tts {messageId}` 可以手动重新合成（[[server/src/voice/index.ts:191-199]]）。注意注释写的是"一个接收方"，实际调用的是同一个 `synthesizeForMessage`，会把这条消息的所有接收方都重做一遍。

## 本地语音服务

`voice-service/` 是一个 FastAPI 服务，默认监听 `127.0.0.1:8790`（[[voice-service/app.py:600-602]]），聊天服务端通过 `VOICE_SIDECAR_URL` 找到它（[[.env.example:22-27]]）。安装和启动见 [[voice-service/README.md:16-23]]，接口总表见 [[voice-service/README.md:25-37]]。和聊天服务端相关的是四个接口：

| 语音服务 | 聊天服务端谁在用 | 做什么 |
|---|---|---|
| `GET /health` | provider 探活 | 报告设备、是否双引擎、已加载的模型（[[voice-service/app.py:283-287]]） |
| `POST /asr` | `/api/voice/transcribe` | 两个识别引擎各听一遍，返回主结果和两份候选（[[voice-service/app.py:290-304]]） |
| `POST /tts` | 语音消息的逐人合成 | Edge TTS 合成，响应头 `X-Voice-Preserved` 恒为 `0`（[[voice-service/app.py:325-338]]） |
| `POST /face` | `/api/voice/face` | 面对面模式，见 [面对面模式](/engineering/face-to-face) |

识别的做法（[[voice-service/app.py:211-242]]）：

- **SenseVoice** 快，擅长中英混说，顺带给出情绪和笑声等事件；**Whisper large-v3** 认词更准，并且用成员名字和群词典当提示，让专有名词按群里的写法拼（[[voice-service/app.py:176-181]]）。热词由聊天服务端给出，成员名字在前、词典条目在后，最多 60 个（[[server/src/voice/providers/sidecar.ts:9-16]]）。
- 两个引擎都跑时，主结果取 Whisper 的文字，情绪和事件取 SenseVoice 的（[[voice-service/app.py:230-236]]）。Whisper 出错就只用 SenseVoice；成员语言都不在 SenseVoice 支持的中英日韩粤里时，只跑 Whisper（[[voice-service/app.py:217-229]]）。
- 显存或 CPU 紧张时设 `VOICE_DUAL_ASR=0`，只用 SenseVoice（[[voice-service/README.md:23]]）。
- 识别结果还带韵律分析（语速、音高、音量），之后合成时用来让译音的节奏跟着说话人走（[[voice-service/app.py:239-240]]）。

各段的耗时和准确率问题见 [语音链路的延迟与准确率](/engineering/voice-latency)。

## 设计取舍

- **整理不依赖语音引擎**。`polish` 只吃文本，浏览器识别和服务端识别的结果走同一个接口，所以语音服务没开时 R7 也完整可用。代价是浏览器识别的质量和语种支持参差不齐，混语转写往往不如专门的 ASR，也没有第二份结果可供对照纠错。
- **两个识别引擎，交给整理模型对照**。不在识别端投票或对齐，而是让已经带着词典和最近消息的整理模型去判断哪个词听错了。代价是识别时间是两个引擎之和，纠错和整理混在同一次调用里，所以要求模型把纠正单独列进 `fixed`。
- **不做声音克隆**。克隆对显卡和安装要求高，课程项目把精力放在识别和整理的准确度上；接收方听到的是合成音，带着说话人的节奏和情绪，可以切回听原声（[[voice-service/README.md:14]]）。
- **位置由服务端算，不让模型算**。模型只负责"删了什么"，`locateRemoved` 负责"在哪"。代价是同一片段在原文里出现多次时可能对到别的位置，找不到的片段会被静默丢弃，恢复列表可能比模型实际删掉的少。
- **合成挂在渲染之后**。TTS 读的是最终译文，和接收方看到的文字一致；代价是语音要等完整渲染（含标注）结束才开始合成，比只等快速译文慢。

> [!warn] 已知限制
> - `viewMessage` 只过滤 `renderings`，`voice` 字段原样发给所有成员（[[server/src/hub.ts:36-45]]），也就是说接收方客户端能拿到整理前的原始转写和被删片段。界面上是否展示由客户端决定，但数据层面没有隔离。
> - `available()` 每次请求 capabilities、转写、合成时都会调用，服务端不缓存。本地语音服务的 provider 自己把探活结果缓存 5 秒，单次探活最多 800 毫秒（[[server/src/voice/providers/sidecar.ts:20-32]]）。
