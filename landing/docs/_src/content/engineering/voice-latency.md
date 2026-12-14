---
title: 语音链路的延迟与准确率
desc: 聊天里的语音要过识别、整理、渲染、合成四段，每一段都加延迟、也都会引入错误。本页按段拆解本地语音服务开着和没开时的耗时、错误来源，以及还没做的优化。
group: 工程难点
order: 203
---

语音消息比文字消息多了三段：识别、整理、合成。每一段都会加延迟，也都会引入错误，而且错误会顺着链路往下传：识别听错一个词，整理时可能被当成口癖删掉，翻译时按错词翻，合成时再念出来。

主分支的语音有两种运行状态。本地语音服务 `voice-service/` 开着时，识别走 SenseVoice 加 Whisper，朗读走 Edge TTS；没开时，识别和朗读退回浏览器，只有整理在服务端。流程见 [语音整理与语音对语音](/engineering/voice)，provider 的探活和超时见 [接入语音服务](/engineering/voice-provider)。线下的 [面对面模式](/engineering/face-to-face) 是另一条专门为速度设计的链路，本页只在对比时提到它。

## 每一段在哪里做、花多久

| 段 | 语音服务开着 | 语音服务没开 | 出处 |
|---|---|---|---|
| 识别 | 服务端，两个引擎串行 | 浏览器 `SpeechRecognition`，边说边出字 | [[voice-service/app.py:211-242]] [[server/src/voice/index.ts:1-2]] |
| 整理 | 聊天服务端，快模型一次调用，带另一个引擎的结果 | 同左，没有第二份结果 | [[server/src/voice/index.ts:63-116]] |
| 发送前检查 | 聊天服务端，快模型 | 同左 | [[server/src/coordinator/index.ts:545]] |
| 渲染 | 与文字消息相同的两段式渲染 | 同左 | [[server/src/coordinator/index.ts:123]] |
| 朗读 | 服务端，每个接收方一次 Edge TTS，并行 | 浏览器 `speechSynthesis`，几乎即时 | [[server/src/voice/index.ts:125-143]] |

语音服务的调研文档记录了一组实测（RTX 级显卡，3 位听者）：识别约 2 秒，整理约 5 到 6 秒，翻译加合成约 7 到 10 秒 [[docs/voice/research.md:95]]。作为对比，面对面模式把整理、翻译、检查合成一次流式调用，第一个译文片段约 1 到 2 秒就能出来 [[docs/voice/research.md:101-102]]。

## 延迟

### 识别：两个引擎串行

语音服务的 `transcribe()` 先跑 SenseVoice，再跑 Whisper，识别耗时是两者之和 [[voice-service/app.py:217-229]]。单看速度，SenseVoice 处理 6 秒语音只要 0.28 秒，Whisper turbo 约 1 秒 [[docs/voice/research.md:40-41]]；默认用的是 large-v3 [[.env.example:27]]，比 turbo 慢，而且 Whisper 用 5 路束搜索 [[voice-service/app.py:195]]。

- 显存或 CPU 紧张时设 `VOICE_DUAL_ASR=0`，只用 SenseVoice，代价是专有名词更容易听错 [[.env.example:25-26]]。
- 成员语言都不在 SenseVoice 支持的中英日韩粤里时，只跑 Whisper [[voice-service/app.py:58]] [[voice-service/app.py:217]]。
- 识别之后还要做一次韵律分析 [[voice-service/app.py:239]]，结果只用于合成。

### 冷启动和并发

- **模型懒加载，加载有锁。** 两个模型第一次用到时才加载，共用一把锁 [[voice-service/app.py:66-87]]。启动时默认在后台线程预加载，还会对 SenseVoice 空跑一次来预热显卡 [[voice-service/app.py:583-597]]。预加载完成之前到的第一段录音要等模型加载完。
- **推理没有排队。** `/asr` 把识别丢进线程池 [[voice-service/app.py:300]]，锁只保护加载，不保护推理。几个人同时录音时，几个识别会同时跑在同一块显卡上，没有并发上限，也没有优先级。

### 整理会随会话变慢

聊天服务端的整理输入不只是这段转写，而是完整的会话记忆：成员、关系、词典、摘要、最近 20 条原文 [[server/src/voice/index.ts:78-96]]。用户松手之后要等这一次调用返回才能看到整理结果，而它的输入长度跟着会话一起涨。词典越大，按住说话越慢，见 [词条变多之后](/engineering/glossary-scale) 和 [长对话的上下文](/engineering/context-length)。

整理真正需要的上下文其实很少：说话人和听者的关系（决定语气）、词典里的词条名（决定专有名词怎么写）、最近一两条消息（决定指代）。面对面模式只带关系和名字，这也是它快的原因之一。

整理走 `chatJSON()`，默认每次最多等 45 秒、失败再试一次 [[server/src/llm.ts:82-94]]，最坏情况和文字消息一样，见 [延迟与两段式渲染](/engineering/latency#最坏情况)。

### 朗读要等完整渲染

合成挂在渲染结束后的钩子上 [[server/src/voice/index.ts:149]]，渲染结束指的是完整渲染完成或降级完成之后 [[server/src/coordinator/index.ts:162-163]]。快速首译到了也不会触发合成，所以接收方要等完整渲染加上合成两段时间才能听到语音。完整渲染失败时，合成用的是降级直译 [[server/src/voice/index.ts:127]]。

Edge TTS 是网络服务，单独一次调用就要 3 到 4 秒 [[docs/voice/research.md:107]]。provider 给合成的超时是 180 秒 [[server/src/voice/providers/sidecar.ts:67]]，每个接收方各一次，并行发出，最慢的那个决定什么时候广播 [[server/src/voice/index.ts:125-145]]。

### 能力探测

`activeProvider()` 每次都逐个调用 provider 的 `available()` [[server/src/voice/index.ts:23-33]]，`capabilities()` 为识别和合成各调一次 [[server/src/voice/index.ts:36-37]]，而启动数据 `/api/bootstrap` 每次都会调用 `capabilities()` [[server/src/index.ts:92]]。服务端不缓存，靠 provider 自己：sidecar 缓存 5 秒、单次最多等 800 毫秒 [[server/src/voice/providers/sidecar.ts:20-32]]，所以语音服务没开时，页面加载最多多等 0.8 秒。

## 准确率

### 热词只取前 60 个

Whisper 的 `initial_prompt` 里放成员名字和群词典条目，让专有名词按群里的写法拼 [[voice-service/app.py:176-181]]。热词由聊天服务端给出：

```code server/src/voice/providers/sidecar.ts:9-16
```

成员名字在前，词典条目按数组顺序在后，取前 60 个。词典条目按收录先后排列，所以词典超过几十条以后，**最新**收录的词反而进不了热词，而新词恰恰是识别最容易错的。这和 [词条变多之后](/engineering/glossary-scale) 里的按需召回是同一个问题。

另外两处小问题：

- 热词用逗号拼进查询串 [[server/src/voice/providers/sidecar.ts:40]]，语音服务按逗号拆开 [[voice-service/app.py:300]]。词条本身带英文逗号时会被拆成两个词。
- 浏览器识别拿不到任何热词。语音服务没开时，人名、课题缩写、群内梗最容易被听错，也没有第二份结果可供整理时对照。

### 两份结果，由整理模型对照

两个引擎都有结果时，主转写取 Whisper 的，情绪和笑声等事件取 SenseVoice 的 [[voice-service/app.py:230-236]]，两份文字都放在 `segments` 里返回 [[server/src/voice/providers/sidecar.ts:57-58]]。客户端把另一份交给 `/polish` 的 `alternatives`，整理提示词的第一步就是以原始转写为底稿、只改有把握的听错，并逐条列进 `fixed` [[server/src/voice/polish-prompt.ts:7-9]]。调研文档记了一个例子：SenseVoice 把 slides 听成 sdes，被纠了回来 [[docs/voice/research.md:92]]。

纠错只在模型"有把握"时发生。两个引擎听错的方式一样时（例如都不认识一个新造的梗），对照也救不回来，只能靠热词。

### 整理可能误删

整理提示词要求保留全部内容、名字和数字，不加新内容 [[server/src/voice/polish-prompt.ts:13]]，但识别听错的词在模型看来可能就是口癖或说错重来，会被删掉。为了让说话人能发现并恢复，模型必须逐条列出删了什么，服务端再把这些片段定位回原始转写 [[server/src/voice/index.ts:48-61]]：

```code server/src/voice/index.ts:48-61
```

这里有两个会让"可恢复"失效的情况：

- **模型列出的片段不是原文。** 模型改写了被删片段（例如补了标点、改了大小写），在原文里找不到，这一段就被静默丢弃 [[server/src/voice/index.ts:55]]。界面上它不会显示为"被删除"，说话人无从恢复。
- **重复片段定位到错误位置。** 先从上一个片段之后找，找不到再从头找 [[server/src/voice/index.ts:53-54]]。模型列出的顺序和原文不一致时，回头搜索可能落到前面另一个同样的"嗯"上。

纠错之后又多了一种情况：`fixed` 改过的词如果后来又被删掉，模型列出的被删片段可能是纠正后的写法，在原始转写里找不到。

### 语气调整可能改变意思

整理会按听者关系轻微调整礼貌程度 [[server/src/voice/polish-prompt.ts:15]]，并用一句话告诉说话人改了什么 [[server/src/voice/polish-prompt.ts:18]]。这句话是提示，不是校验：服务端不比较整理前后的意思是否一致。

### 整理失败时

`/polish` 出错返回 502 [[server/src/voice/index.ts:175-177]]。是否退回原始转写由客户端决定，服务端不替它做。

### 两份整理实现

语音服务自己也有一套整理和翻译：`/polish`、`/dictate`、`/speak`，给它自带的语音实验页用 [[voice-service/README.md:27-37]]，提示词写在 `voice-service/llm.py` 里 [[voice-service/llm.py:75]]。聊天服务端不调用这些接口，用的是自己的 `polish()` 和协调者的渲染。两边的提示词各自维护，调了一边不会影响另一边；拿语音实验页的效果去推断聊天里的效果时要注意这一点。

## 还没做的

> [!warn] 尚未实现
> 以下各项在主分支上都没有。

- **整理用精简上下文。** 只给关系、命中的词条名和最近一两条消息，而不是完整记忆，直接缩短松手后的等待。面对面模式已经证明了这条路的速度收益。
- **流式识别和增量整理。** 现在是松手后整段处理。边说边识别、按句整理可以把等待分摊到说话过程里。
- **识别并发控制。** 给显卡上的推理加一个队列，按"面对面模式 > 聊天语音"排优先级，避免几个人同时录音时互相拖慢。
- **用首译先合成。** 快速首译到了就先合成一版，完整渲染到了再替换。代价是接收方可能先听到一个后来被改掉的说法，语音不像文字那样能"跳一下"而不被注意。
- **按相关性选热词。** 对最近几条消息和说话人做匹配，选出最可能出现的词，而不是取前 60 个。设计里还要求把个人档案里的常用术语也作为热词 [[docs/design.md:263]]，个人档案目前只在开发中，见 [个人档案的规模与边界](/engineering/persona-scale)。
- **音频文件清理。** 原始录音 [[server/src/voice/index.ts:184-185]] 和合成音频 [[server/src/voice/index.ts:136-137]] 都写进 `data/audio/`，语音服务也把自己的产物写在它的输出目录 [[voice-service/app.py:276-279]]，都没有任何清理。
- **整理前后意思校验。** 对数字、日期、名字做确定性比对，整理后丢了数字就提示说话人。开发中的关键信息核对已经有一套数字抽取和比对，可以复用，见 [个人档案的规模与边界](/engineering/persona-scale#同一分支里的确定性核对)。

## 设计取舍

- **两个引擎而不是一个。** 用多一倍的识别时间换专有名词和混说的准确率。SenseVoice 快、能给情绪；Whisper 认词准、能用热词。显存不够时可以退回单引擎。
- **把纠错交给整理模型。** 不在识别端做投票或对齐，而是让已经带着上下文的整理模型对照两份结果。好处是能用上词典和最近消息；代价是纠错和整理在同一次调用里，模型改错了不容易分辨是"纠错"还是"整理"造成的，所以要求它把纠正单独列进 `fixed`。
- **语音服务是独立进程。** 识别模型要显卡和 Python 生态，放进 Node 服务不现实。独立进程让聊天服务端在没有显卡的机器上也能跑，语音服务没开时自动退回浏览器；代价是多一跳本地 HTTP，以及两套代码要分别部署。
- **不做声音克隆。** 克隆对显卡和安装要求高，这是课程项目，重点放在语音转文字这条链的准确度上 [[docs/voice/research.md:91]]。合成音保留语速和情绪，接收方可以切回听原声。
