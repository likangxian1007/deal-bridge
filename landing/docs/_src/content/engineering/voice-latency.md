---
title: 语音链路的延迟与准确率
desc: 主分支的语音只有服务端整理和浏览器识别、朗读的回退；双引擎识别、热词和服务端朗读在 feat/voice 分支开发中。本页按段拆解耗时和错误来源，并列出还没做的优化。
group: 工程难点
order: 203
---

语音消息比文字消息多了三段：识别、整理、合成。每一段都会加延迟，也都会引入错误，而且错误会顺着链路往下传：识别听错一个词，整理时可能被当成口癖删掉，翻译时按错词翻，合成时再念出来。

这一页分两部分。主分支上已经有的：服务端整理，以及没有语音服务时退回浏览器的识别和朗读，流程见 [语音整理与语音对语音](/engineering/voice)。`feat/voice` 分支上开发中的：本地 sidecar 服务做双引擎识别和服务端朗读，接口约定见 [接入语音服务](/engineering/voice-provider)。

## 主分支：链路和每一段的耗时

主分支没有注册任何语音服务 [[server/src/voice/providers/index.ts:5-10]]，所以能力探测总是返回浏览器识别、浏览器朗读 [[server/src/voice/index.ts:35-45]]，`/transcribe` 返回 501 [[server/src/voice/index.ts:157]]。

| 段 | 在哪里做 | 耗时取决于 | 出处 |
|---|---|---|---|
| 识别 | 浏览器 `SpeechRecognition` | 浏览器和系统，边说边出字 | [[server/src/voice/index.ts:1-2]] |
| 整理 | 服务端，快模型一次调用 | 提示词长度，最多 45 秒一次、失败再试一次 | [[server/src/voice/index.ts:63-116]] |
| 发送前检查 | 服务端，快模型 | 同上，见 [延迟与两段式渲染](/engineering/latency#发送前检查的缓存) | [[server/src/coordinator/index.ts:545]] |
| 渲染 | 服务端，与文字消息相同 | 两段式渲染 | [[server/src/coordinator/index.ts:123]] |
| 朗读 | 浏览器 `speechSynthesis` | 浏览器，几乎即时 | [[server/src/voice/index.ts:121-122]] |

### 整理这一步会随会话变慢

整理的输入不只是这段转写，而是完整的会话记忆：成员、关系、词典、摘要、最近 20 条原文 [[server/src/voice/index.ts:78-96]]。用户松手之后要等这一次调用返回才能看到整理结果，而它的输入长度跟着会话一起涨。词典越大，按住说话的体验越慢，见 [词条变多之后](/engineering/glossary-scale) 和 [长对话的上下文](/engineering/context-length)。

整理真正需要的上下文其实很少：说话人和听者的关系（决定语气）、词典里的词条名（决定专有名词怎么写）、最近一两条消息（决定指代）。

### 朗读要等完整渲染

合成挂在渲染结束后的钩子上 [[server/src/voice/index.ts:149]]，渲染结束指的是完整渲染完成或降级完成之后 [[server/src/coordinator/index.ts:162-163]]。快速首译到了也不会触发合成。所以接上语音服务以后，接收方要等完整渲染加上合成两段时间才能听到语音；完整渲染失败时，合成用的是降级直译 [[server/src/voice/index.ts:127]]。

### 能力探测没有缓存

`activeProvider()` 每次都逐个调用 provider 的 `available()` [[server/src/voice/index.ts:23-33]]，`capabilities()` 为识别和合成各调一次 [[server/src/voice/index.ts:36-37]]，而启动数据 `/api/bootstrap` 每次都会调用 `capabilities()` [[server/src/index.ts:92]]。主分支没有 provider，这一步是空的；接上一个探活很慢的 provider 后，每次打开页面都要多等。探活结果需要 provider 自己缓存，`feat/voice` 的 sidecar 就是这么做的（见下文）。

## 主分支：准确率的几处来源

### 识别没有热词

浏览器识别拿不到群里的名字和术语。服务端识别接口留了提示参数，但只有成员语言、用户和会话 id [[server/src/voice/provider.ts:4-8]]，语言来自成员母语的去重 [[server/src/voice/index.ts:161]]。人名、课题缩写、群内梗最容易被听错。

### 整理可能误删

整理提示词要求"不添加内容，保留名字、数字和态度" [[server/src/voice/polish-prompt.ts:13]]，但识别听错的词在模型看来可能就是口癖或说错重来，会被删掉。为了让说话人能发现并恢复，模型必须逐条列出删了什么，服务端再把这些片段定位回原始转写 [[server/src/voice/index.ts:48-61]]：

```code server/src/voice/index.ts:48-61
```

这里有两个会让"可恢复"失效的情况：

- **模型列出的片段不是原文。** 模型改写了被删片段（例如补了标点、改了大小写），在原文里找不到，这一段就被静默丢弃 [[server/src/voice/index.ts:55]]。界面上它不会显示为"被删除"，说话人无从恢复。
- **重复片段定位到错误位置。** 先从上一个片段之后找，找不到再从头找 [[server/src/voice/index.ts:53-54]]。模型列出的顺序和原文不一致时，回头搜索可能落到前面另一个同样的"嗯"上。

### 语气调整可能改变意思

整理会按听者关系轻微调整礼貌程度 [[server/src/voice/polish-prompt.ts:15]]，并用一句话告诉说话人改了什么 [[server/src/voice/polish-prompt.ts:18]]。这句话是提示，不是校验：服务端不比较整理前后的意思是否一致。

### 整理失败时

`/polish` 出错返回 502 [[server/src/voice/index.ts:175-177]]。是否退回原始转写由客户端决定，服务端不替它做。

## feat/voice 分支：双引擎识别和服务端朗读

> [!warn] 开发中
> 本节代码在 `feat/voice` 分支，尚未合入主分支。下面的代码块用 `git show origin/feat/voice:<文件>` 取出，行号以该分支为准，合入时可能变化。

这个分支加了一个本地 Python 服务 `voice-service/`，以及聊天服务端的 provider `server/src/voice/providers/sidecar.ts`。链路变成：录音上传到服务端，服务端转给 sidecar；sidecar 用 SenseVoice 和 Whisper large-v3 两个开源引擎听同一段录音；整理时把两份结果都交给模型对照纠错；朗读用 Edge TTS，按说话人的语速、音高、情绪调参数。分支里明确**不做声音克隆**，对方听到的是合成音。

### 延迟

分支里的调研文档记录了一组实测（RTX 级显卡，3 位听者）：识别约 2 秒，整理约 5 到 6 秒，翻译加合成约 7 到 10 秒（`docs/voice/research.md`，feat/voice 分支）。几处决定延迟的代码：

```ts title="server/src/voice/providers/sidecar.ts（feat/voice 分支）"
let cache = { at: 0, ok: false };
async function reachable(): Promise<boolean> {
  if (Date.now() - cache.at < 5000) return cache.ok;
  let ok = false;
  try {
    const r = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(800) });
    ok = r.ok;
  } catch {
    ok = false;
  }
  cache = { at: Date.now(), ok };
  return ok;
}
// transcribe: fetch(`${BASE}/asr?...`, { ..., signal: AbortSignal.timeout(60_000) })
// synthesize: fetch(`${BASE}/tts`, { ..., signal: AbortSignal.timeout(180_000) })
```

- **探活带缓存。** 结果缓存 5 秒，单次探活最多 800 毫秒。sidecar 没启动时，页面最多多等 0.8 秒，之后 5 秒内直接走浏览器。
- **识别超时 60 秒，合成超时 180 秒。** 合成每个接收方一次，主分支的 `synthesizeForMessage()` 对所有接收方并行 [[server/src/voice/index.ts:125-143]]。
- **两个引擎串行跑。** sidecar 的 `transcribe()` 先跑 SenseVoice，再跑 Whisper，识别耗时是两者之和。显存或 CPU 紧张时设 `VOICE_DUAL_ASR=0` 只用 SenseVoice；成员语言都不在 SenseVoice 支持范围（中英日韩粤）时只跑 Whisper。
- **冷启动。** 模型在第一次使用时加载，加载过程有锁；启动时默认在后台线程预加载（`VOICE_PRELOAD`）。预加载完成之前到达的第一段录音要等模型加载。
- **推理没有排队。** 识别在线程池里执行（`asyncio.to_thread`），锁只保护模型加载，几个人同时录音会同时占用同一块显卡，没有并发上限。

### 准确率

```ts title="server/src/voice/providers/sidecar.ts（feat/voice 分支）"
/** Words the recogniser should expect in this conversation: members' names + glossary terms. */
function vocabFor(convId: string): string[] {
  const conv = store.conversation(convId);
  if (!conv) return [];
  const names = membersOf(conv).map((u) => u.name);
  const terms = (conv.glossary || []).filter((g) => !g.removed).map((g) => g.term);
  return [...new Set([...names, ...terms])].filter(Boolean).slice(0, 60);
}
```

- **热词来自词典和成员名。** 成员名在前，词典条目按数组顺序在后，最多 60 个。sidecar 把它们写进 Whisper 的 `initial_prompt`（"常用词：……"），让专有名词和英文词按群里的写法拼。
- **两份结果交给模型对照。** `polish()` 新增 `alternatives` 参数，把另一个引擎的结果作为"Another recogniser heard"附在原始转写后面；提示词的第一步是"以原始转写为底稿，只改有把握的听错，并逐条列进 `fixed`"。返回值多了 `fixed` 字段，界面可以展示"sdes → slides"这样的纠正。
- **主转写优先用 Whisper。** 两个引擎都有结果时，`text` 取 Whisper 的，SenseVoice 主要贡献情绪标签和笑声等事件。

> [!warn] 词典变大后热词会被截断
> 60 个上限里先放成员名，词典条目按收录先后排在后面。词典超过几十条以后，**最新**收录的词反而进不了热词，而新词恰恰是识别最容易错的。这和 [词条变多之后](/engineering/glossary-scale) 里的按需召回是同一个问题：热词也应该按相关性选，而不是取前 60 个。开发分支 `deal-bridge-chat` 工作区里的 `hotwordsFrom()` 把说话人个人档案里的术语排在词典前面、上限 50 个，同样是按顺序截断，见 [个人档案的规模与边界](/engineering/persona-scale)。

## 还没做的

> [!warn] 尚未实现
> 以下各项在两个分支里都没有。

- **整理用精简上下文。** 只给关系、命中的词条名和最近一两条消息，而不是完整记忆，直接缩短松手后的等待。
- **流式识别和增量整理。** 现在是松手后整段处理。边说边识别、按句整理可以把等待分摊到说话过程里。调研文档把真正的同声传译列为不在本项目范围内。
- **用首译先合成。** 快速首译到了就先合成一版，完整渲染到了再替换。代价是接收方可能先听到一个后来被改掉的说法，语音不像文字那样能"跳一下"而不被注意。
- **按相关性选热词。** 对最近几条消息和说话人档案做匹配，选出最可能出现的词，而不是取前 N 个。
- **音频文件清理。** 原始录音 [[server/src/voice/index.ts:184-185]] 和合成音频 [[server/src/voice/index.ts:136-137]] 都写进 `data/audio/`，没有任何清理。会话越多，目录越大。
- **整理前后意思校验。** 对数字、日期、名字做确定性比对，整理后丢了数字就提示说话人。开发分支的 `keyfacts.ts` 已经有一套数字抽取和比对，可以复用，见 [个人档案的规模与边界](/engineering/persona-scale#同一分支里的确定性核对)。

## 设计取舍

- **两个引擎而不是一个。** 用多一倍的识别时间（串行时）换专有名词和混说的准确率。SenseVoice 快、能给情绪；Whisper 认词准、能用热词。显存不够时可以退回单引擎。
- **把纠错交给整理模型。** 不在识别端做投票或对齐，而是让已经带着上下文的整理模型对照两份结果。好处是能用上词典和最近消息；代价是纠错和整理在同一次调用里，模型改错了不容易分辨是"纠错"还是"整理"造成的，所以要求它把纠正单独列进 `fixed`。
- **不做声音克隆。** 克隆对显卡和安装要求高，这是课程项目，重点放在语音转文字这条链的准确度上。合成音保留语速和情绪，接收方可以切回听原声。
