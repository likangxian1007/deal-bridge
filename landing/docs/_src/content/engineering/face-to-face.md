---
title: 面对面模式
desc: 一台手机两个人，松手后识别、整理、翻译和失礼检查合成一次流式调用，译文逐字推给对方半屏。本页讲 NDJSON 流的格式、聊天服务端的代理、延迟从哪里省下来，以及降级与隐私。
group: 语音
order: 145
---

面对面模式（F17）是线下场景的入口：手机平放在两人中间，上下分屏，各有一个绑定自己语言的"按住说话"按钮。一方松手后，对方半屏要尽快出现译文，自己半屏显示整理后的原话；如果这句话按双方关系可能失礼，自己半屏闪一行短提示。设计目标是松手后 2 到 3 秒出译文 [[docs/platform-offline.md:213]]，界面和交互见 [设计文档 §9](/design/design#9-功能清单与需求映射) 的 F17。

它和 [语音整理与语音对语音](/engineering/voice) 里的聊天语音是两条独立的链路。聊天语音分三次请求（识别、整理、渲染）走完，每一步都带完整的会话记忆；面对面模式只发一次请求，用一条 NDJSON 流把各阶段的结果依次推回来，为了速度舍掉了会话记忆。

> [!note] 只有接口，没有界面
> 主分支上有聊天服务端的代理路由和语音服务里的实现。分屏、按钮、私下提示位置这些界面部分由 Web 客户端负责，Web 客户端尚未合入主分支（见 [路线图](/roadmap)）。现在可以用 `voice-service/README.md` 里的读流示例直接调接口 [[voice-service/README.md:100-120]]。

## 一次请求的全过程

```flow
{
  "title": "松手之后",
  "cols": 5,
  "nodes": [
    {"id": "client", "label": "客户端", "sub": "audio + meta", "col": 1, "row": 1},
    {"id": "proxy", "label": "聊天服务端", "sub": "/api/voice/face", "col": 2, "row": 1},
    {"id": "asr", "label": "识别", "sub": "按钮指定语言", "col": 3, "row": 1},
    {"id": "llm", "label": "一次流式调用", "sub": "整理 翻译 检查", "col": 4, "row": 1},
    {"id": "delta", "label": "delta", "sub": "译文逐段推送", "col": 4, "row": 2},
    {"id": "check", "label": "check", "sub": "source + warn", "col": 5, "row": 2},
    {"id": "tts", "label": "朗读", "sub": "Edge TTS 可选", "col": 5, "row": 1},
    {"id": "done", "label": "done", "sub": "最终结果与耗时", "col": 5, "row": 3}
  ],
  "edges": [
    {"from": "client", "to": "proxy", "label": "multipart"},
    {"from": "proxy", "to": "asr", "label": "原样转发"},
    {"from": "asr", "to": "llm", "label": "asr 行"},
    {"from": "llm", "to": "delta", "label": "边生成边推"},
    {"from": "llm", "to": "tts", "label": "译文完整即开始"},
    {"from": "llm", "to": "check", "label": "JSON 尾巴"},
    {"from": "tts", "to": "done", "label": "音频地址"},
    {"from": "check", "to": "done", "label": "随后"}
  ],
  "steps": [
    {"nodes": ["client", "proxy"], "edges": [0], "text": "客户端把录音和一段 meta JSON 用 multipart 发给聊天服务端，meta 里写明源语言、目标语言和双方关系。"},
    {"nodes": ["proxy", "asr"], "edges": [1], "text": "聊天服务端不解析请求体，原样转给语音服务的 /face。语音服务按按钮给的语言只跑一个识别引擎，识别完先推一行 asr。"},
    {"nodes": ["asr", "llm", "delta"], "edges": [2, 3], "text": "一次流式调用同时做整理、翻译和失礼检查。模型先输出译文，语音服务边收边推 delta 行，对方半屏逐字显示。"},
    {"nodes": ["llm", "tts"], "edges": [4], "text": "译文一结束就开始合成语音，不等后面的 JSON 尾巴。"},
    {"nodes": ["llm", "check"], "edges": [5], "text": "模型接着输出分隔符和一行 JSON：整理后的原话和给说话人的提示。语音服务立刻推一行 check，不等语音合成完。"},
    {"nodes": ["tts", "check", "done"], "edges": [6, 7], "text": "语音合成完成后推最后一行 done，带上最终译文、音频地址和各阶段耗时。"}
  ]
}
```

## 请求

`POST /api/voice/face`，`multipart/form-data`，两个字段：`audio` 是录音，任意常见格式；`meta` 是 JSON [[voice-service/README.md:51-71]]。`meta` 里只有 `srcLang` 和 `tgtLang` 必填，缺了返回 400 [[voice-service/app.py:451-453]]。几个值得说明的字段：

- **`srcLang`** 是按下的那个按钮的语言。面对面模式不做自动语种识别，也不做说话人分离，这正是"两个按钮"设计的用意 [[docs/platform-offline.md:142]]。
- **`relation`** 是说话人相对听者的关系，取 `senior`、`junior`、`customer`、`seller` 等预设值，也可以是一句自由文本 [[voice-service/llm.py:232-234]] [[voice-service/llm.py:240]]。它决定译文用敬语还是平语，也是失礼检查的依据。
- **`speakerLang`** 是说话人的母语，失礼提示用它写，默认等于 `srcLang` [[voice-service/llm.py:241]]。中国人按韩语按钮说韩语时要传 `zh`，否则提示会用韩语写。
- **`mode`** 取 `full` 或 `lite`，见下文的降级。
- **`text`** 用于重新提交：带上次识别出的文字，跳过识别，此时可以不带录音 [[voice-service/app.py:458-462]] [[voice-service/app.py:473-474]]。
- **`save`** 默认不保存原始录音，见下文的隐私。

## 响应：NDJSON 流

响应是 `application/x-ndjson`，每行一个 JSON，按 `stage` 区分 [[voice-service/README.md:73-85]]：

| stage | 内容 | 给谁看 |
|---|---|---|
| `asr` | 识别出的原文、情绪、事件、引擎、耗时 | 说话人自己，错了可以重说 |
| `delta` | 译文的一段增量 | 对方半屏，逐字出现 |
| `check` | 整理后的原话 `source` 和失礼提示 `warn`，只在 `full` 模式 | 说话人自己，`warn` 非空时闪 2 秒 |
| `done` | 最终的 `source`、`translation`、`warn`，可选的音频地址，各阶段耗时 | 双方；`translation` 以这一行为准 |
| `error` | 出错原因，后面一定还跟一行 `done` | 客户端 |

识别出错、模型未配置、模型调用出错这三种情况，都先推一行 `error`，再推一行 `pending: true` 的 `done` [[voice-service/app.py:480-484]] [[voice-service/app.py:493-497]] [[voice-service/app.py:532-538]]。录音短于 0.3 秒或识别结果为空时，直接推一行 `empty: true` 的 `done` [[voice-service/app.py:475-476]] [[voice-service/app.py:488-492]]。客户端因此可以只认一条规则：读到 `done` 就结束。

## 延迟从哪里省下来

聊天语音按"识别、整理、渲染、合成"串行走，各自带完整记忆。面对面模式在每一段都做了取舍。

### 识别只跑一个引擎

按钮已经指明了语言，所以只跑一个识别引擎，并且强制指定语言：中英日韩粤用 SenseVoice，其他语言才用 Whisper [[voice-service/app.py:422-430]]。聊天语音默认两个引擎都跑，再交给整理模型对照纠错 [[voice-service/app.py:211-242]]，面对面模式不做这一步。

### 整理、翻译、检查合成一次调用

提示词要求模型一次完成三件事：先在心里整理（删口癖、改口只留最终意思、改正明显听错的词），再翻译整理后的意思，最后判断这句话按双方关系会不会失礼 [[voice-service/llm.py:209-226]]。输出格式是"译文纯文本、分隔符 `<<<META>>>`、一行 JSON"。把译文放在最前面，是为了让对方尽早看到字。

失礼提示要求很短：中文不超过 14 个字，其他语言不超过 8 个词，因为只显示 2 秒 [[voice-service/llm.py:220]]。

调用参数：温度 0.2，`full` 模式输出上限 700 token，`lite` 模式 400 [[voice-service/llm.py:316]]；用 DeepSeek 时默认关闭思考 [[voice-service/llm.py:288-289]]。

### 边收边推，分隔符不能漏给对方

模型的输出是流式到达的，分隔符 `<<<META>>>` 可能被切在两个片段之间。语音服务每次只推出"确定不是分隔符开头"的那部分，可能是分隔符前缀的结尾先扣住，等下一个片段到了再判断 [[voice-service/llm.py:250-255]] [[voice-service/llm.py:331-337]]：

```code voice-service/llm.py:316-337
```

模型没输出分隔符时，整段都当译文；末尾如果恰好是一个带 `source` 字段的 JSON，就把它剥下来当尾巴 [[voice-service/llm.py:338-344]]。尾巴解析失败时，`source` 退回识别原文，`warn` 为空 [[voice-service/llm.py:345-352]]，也就是说检查失败时不提示，而不是误报。

### 先出提示，再出语音

译文一完整，语音服务就开始合成，不等 JSON 尾巴 [[voice-service/app.py:526-529]]；尾巴到了先推 `check`，再等语音 [[voice-service/app.py:541-542]]。韵律分析只服务于语音合成，和模型调用并行跑 [[voice-service/app.py:498-500]]。

### 连接和模型提前热好

- 面对面模式用一个共享的 HTTP 客户端，保持到模型服务的长连接，并且不走系统代理 [[voice-service/llm.py:271-278]]。
- 在 Windows 上，第一次建 TLS 上下文要约 1.8 秒，会阻塞事件循环，所以启动时在后台线程里预先建好 [[voice-service/llm.py:262-268]]。
- 启动预加载还会对 SenseVoice 空跑一次，避免第一句话付出 GPU 预热的时间 [[voice-service/app.py:583-597]]。

### 实测

`voice-service/README.md` 记录了一组热启动下的实测，计时从语音服务收到请求算起：第一个译文片段约 1.7 到 2.0 秒，译文完整约 2.2 秒，带语音的 `done` 约 5 秒；服务刚启动后的第一句要多 1 到 2 秒 [[voice-service/README.md:122-131]]。语音那 3 秒左右主要是 Edge TTS 的网络往返，这也是 `check` 要先发的原因。

## 聊天服务端的代理

聊天服务端只做转发 [[server/src/voice/index.ts:201-242]]：

```code server/src/voice/index.ts:201-242
```

- **没有语音服务时返回 501** [[server/src/voice/index.ts:203-204]]。是否可用和其他语音能力一样，由 provider 的 `available()` 决定，见 [接入语音服务](/engineering/voice-provider)。
- **请求体原样转发**，包括 multipart 的边界，所以 `Content-Type` 头也原样带过去 [[server/src/voice/providers/sidecar.ts:77-84]]。
- **按行转发**。上游的字节流按换行切开，一行一行写给客户端，不会把半行 JSON 发出去 [[server/src/voice/index.ts:224-236]]；响应头关掉缓存和反向代理缓冲 [[server/src/voice/index.ts:216-220]]。
- **改写音频地址**。语音服务给的是它自己的 `/files/<name>`，代理在转发时改成 `/api/voice/face/files/<name>` [[server/src/voice/index.ts:221-223]]，客户端只需要和聊天服务端打交道。对应的取文件路由再去语音服务拿 [[server/src/voice/index.ts:244-251]] [[server/src/voice/providers/sidecar.ts:86-90]]。
- **客户端断开就取消上游**。响应关闭时中止上游请求，语音服务那边的模型调用和合成不再继续占资源 [[server/src/voice/index.ts:205-206]]。
- **记一条 `voice.face` 事件** [[server/src/voice/index.ts:240]] [[shared/types.ts:274]]。

> [!warn] 代理没有超时
> provider 的 `face()` 只在调用方没传 `signal` 时才用 90 秒超时 [[server/src/voice/providers/sidecar.ts:82]]，而代理总是传自己的 `AbortController` [[server/src/voice/index.ts:209]]，所以经由聊天服务端的面对面请求没有超时，只在客户端断开时结束。语音服务自己调模型时有 60 秒的读超时 [[voice-service/llm.py:276]]。

## 降级

降级分三档 [[voice-service/README.md:87-93]]：

- **正常**：`mode: "full"`，识别、整理、翻译、检查、语音全做。
- **弱网**：`mode: "lite"`，换用精简提示词，只翻译、顺手去口癖，不检查、不合成 [[voice-service/llm.py:228-230]] [[voice-service/app.py:454-456]]，`done` 标 `pending: true` [[voice-service/app.py:553-554]]。网好了以后，客户端用 `mode: "full"` 加上次识别的文字重新提交，补上整理、提示和语音。
- **断网**：服务端不参与，客户端把录音暂存在本地，恢复后再提交。

带 `text` 的重新提交跳过识别，实测 1 到 2 秒就能拿到完整结果 [[voice-service/README.md:129]]。

## 隐私

面对面模式录的是对面那个人的声音，而对方可能没装言外、也没同意过什么。所以：

- **默认不保存原始录音**。只有请求显式要求 `save` 时才写盘 [[voice-service/app.py:457]] [[voice-service/app.py:469-471]]。
- **失礼提示只给说话人**。提示词要求用说话人的母语写 [[voice-service/llm.py:246]]，接口文档要求客户端不要朗读、不要显示在对方半屏 [[voice-service/README.md:84]]。这条边界由客户端遵守，服务端只是把 `warn` 和译文放在不同的字段里。

> [!warn] 已知限制
> - **合成的语音文件不清理**。给听者合成的音频写在语音服务的输出目录里 [[voice-service/app.py:276-279]] [[voice-service/app.py:512]]，没有过期机制；取文件的路由也不鉴权，知道文件名就能下载 [[server/src/voice/index.ts:244-251]]。文件名是 16 位随机十六进制，猜中的概率很低，但不是访问控制。
> - **不带会话记忆，也不留下会话**。设计里面对面模式要带会话记忆、双方档案和词典，对话结束后保存为一个会话 [[docs/platform-offline.md:153-155]]。现在的实现只用关系和名字：请求里的 `convId`、`userId` 只用来记事件，"打样"这类群词典里已有的译法不会被用上，说过的话也不会进入任何会话。
> - **一句一译**。每次请求只看这一句，不看上一句。对方问"那 400 个呢"，模型不知道"那"指的是什么。

## 设计取舍

- **一次调用而不是三次。** 整理、翻译、检查分开调用质量更容易控制，但每次都要付一个模型往返。合成一次调用、译文先出，是用"提示词更复杂、输出格式要自己解析"换"第一个字提前一两秒出现"。
- **按钮指定语言，而不是自动识别。** 少了一次语种判断，识别引擎可以强制语言，混说时也不会判错；代价是用户按错按钮时整句识别都会错，只能重说。
- **不带记忆。** 带上会话记忆和档案，提示词会长出几倍，第一个字的延迟跟着变长。当前实现先保证速度；要把设计里的"认识说话的人"做进来，比较可行的是只带命中的词条和双方档案里的几条术语，而不是整份记忆，思路和 [词条变多之后](/engineering/glossary-scale) 里的按需召回一样。
- **检查宁可漏报。** JSON 尾巴解析失败时不提示 [[voice-service/llm.py:351]]，提示词也要求"只有比较明确的风险才提示" [[voice-service/llm.py:220]]。线下没有撤回，一句误报的"你这样说不礼貌"比漏报更伤对话。
