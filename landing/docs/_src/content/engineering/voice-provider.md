---
title: 接入语音服务
desc: 语音识别、合成和面对面模式通过可插拔的 VoiceProvider 接入：实现接口、在 providers/index.ts 注册，服务端按注册顺序探活选用；主分支自带对接本地语音服务的 sidecar。
group: 语音
order: 140
---

言外的语音整理只依赖大模型，但"把录音变成文字"和"把译文读出来"需要专门的语音引擎。服务端不绑定任何一家，而是定义了一个很小的 `VoiceProvider` 接口：实现它、注册它，`/api/voice/transcribe` 和语音消息的逐人合成就会自动用上；不注册，客户端就退回浏览器自带的 `SpeechRecognition` / `speechSynthesis`。

本页写给要接新引擎的人：接口长什么样、服务端怎么挑引擎、每个方法收到什么参数、产物放在哪。语音的整体流程见 [语音整理与语音对语音](/engineering/voice)。

主分支注册了一个 provider：`sidecar`，对接仓库里的本地语音服务 `voice-service/`（[[server/src/voice/providers/index.ts:5-8]]）。本页后半部分以它为例，说明一个 provider 要做的全部事情。语音服务本身怎么识别、怎么合成见 [语音整理与语音对语音](/engineering/voice#本地语音服务)。

## 接口

整个契约在一个文件里：

```code server/src/voice/provider.ts:1-42
```

- `name`：引擎名，会出现在 `capabilities.provider` 里（[[server/src/voice/index.ts:43]]）。
- `available()`：可选，探活。
- `cloning`：可选，声明合成是否用说话人自己的音色，决定 `capabilities.voiceClone`（[[server/src/voice/index.ts:41]]）。
- `transcribe()` / `synthesize()`：都可选。一个 provider 可以只做识别、只做合成，或者两样都做。
- `face()` / `file()`：可选，面对面模式的快速链路和它产出的音频文件，见 [面对面模式](/engineering/face-to-face)。

## 注册与选用

注册就是往模块级数组里追加（[[server/src/voice/index.ts:16-19]]）。约定的写法是把实现放在 `server/src/voice/providers/<name>.ts`，然后在 `providers/index.ts` 的 `registerProviders()` 里调用 `registerVoiceProvider`（[[server/src/voice/provider.ts:1]]）。服务端启动时在开始监听之前调用一次 `registerProviders()`（[[server/src/index.ts:437-441]]）。

每次需要识别或合成时，服务端用 `activeProvider` 现挑一个：

```code server/src/voice/index.ts:23-33
```

规则很简单：

1. 按注册顺序遍历，跳过没实现所需方法的。
2. 没实现 `available` 的视为一直可用；实现了的要返回 `true`；抛异常视为不可用。
3. 返回第一个满足条件的。

识别和合成是分开挑的，所以可以注册一个只做识别的 provider 和一个只做合成的 provider，各管一边。想要主备切换，就把主引擎先注册、备用后注册，主引擎探活失败时自动落到备用上。

> [!tip] 让 available() 便宜
> `available()` 没有缓存：每次 `/capabilities`、`/bootstrap`、`/transcribe`、`/tts` 以及每条语音消息的合成前都会调用。如果探活要发网络请求，建议在 provider 内部缓存几秒结果，并给请求加短超时，否则一个挂掉的引擎会拖慢所有这些接口。

挑出来的结果也决定了 `capabilities`：识别和合成各自有没有可用引擎，决定 `asr` / `tts` 是 `server` 还是 `browser`；`voiceClone` 取合成引擎声明的 `cloning`，没声明时按 `true` 算（[[server/src/voice/index.ts:35-45]]）。面对面模式也用 `activeProvider('face')` 现挑（[[server/src/voice/index.ts:203]]），但 `capabilities` 里没有对应的字段，客户端只能靠 501 判断它不可用。

## transcribe：识别

调用方是 `POST /api/voice/transcribe`：

```code server/src/voice/index.ts:155-168
```

- **请求体**：原始音频字节，`express.raw` 接受任意 `Content-Type`，上限 25 MB（[[server/src/voice/index.ts:155]]）。
- **mime**：取请求头的 `Content-Type`，缺省按 `audio/webm`。浏览器 `MediaRecorder` 常见输出就是 webm/opus，引擎不支持的话要在 provider 里自己转码。
- **langs 提示**：`hints.langs` 是这个会话所有成员母语去重后的列表（[[server/src/voice/index.ts:161]]），例如中韩英日四人群就是 `['zh', 'ko', 'en', 'ja']`。它是"可能出现的语言"，不是"一定是这种语言"：说话人常常中英混说，所以不要把它当成单一语言参数硬传给引擎，更适合用来限定候选集或做自动检测的先验。会话不存在时为空数组。
- **userId / convId**：来自 query 参数，原样转给引擎，可用于按人做热词或日志。

返回值 `TranscribeResult` 原样作为 JSON 回给客户端（[[server/src/voice/index.ts:164]]）。`text` 必填；`emotion`、`events`、`prosody` 是可选的副产品，客户端可以把 `emotion` 继续传给 `/polish`，也可以把它们放进 `VoiceInfo` 随消息发出，之后合成时会被带进 `style`。引擎抛错时接口返回 502；没有识别引擎时返回 501，提示客户端改用浏览器识别（[[server/src/voice/index.ts:157]]）。

## synthesize：合成

调用方是语音消息渲染完成后的 `synthesizeForMessage`，每个接收方调用一次：

```code server/src/voice/index.ts:130-138
```

- `text`：该接收方的译文；接收方和说话人同语言时是原文。
- `lang`：接收方的母语代码（`r.lang`），引擎据此选音色。
- `opts.speakerUserId`：说话人 id，可用于给同一个人固定一个音色。
- `opts.referenceAudioPath`：说话人原始录音在磁盘上的路径，只有 `/upload` 存过且文件确实存在时才给（[[server/src/voice/index.ts:123]]、[[server/src/voice/index.ts:132]]）。做声音克隆的引擎拿它当参考音频。
- `opts.style`：JSON 字符串。接口注释写的是 `{emotion, prosody, instruct}`（[[server/src/voice/provider.ts:23-24]]），当前调用方实际只放了 `emotion` 和 `prosody`（[[server/src/voice/index.ts:124]]）。

返回 `{audio, mime, voicePreserved?}`。服务端按 `mime` 里是否含 `wav` / `ogg` 决定扩展名，其余一律存成 `.mp3`（[[server/src/voice/index.ts:135]]）。`voicePreserved` 要如实填：只有真的用了说话人音色才返回 `true`，界面靠它标注"保留了音色 / 未保留音色"。单个接收方合成抛错只会打日志，不影响其他接收方。

## 音频文件放在哪

- 目录是 `<DATA_DIR>/audio`，`DATA_DIR` 默认是仓库根下的 `data`（[[server/src/config.ts:16]]）；服务端加载存储时自动创建（[[server/src/store.ts:27]]）。
- 原始录音由 `POST /api/voice/upload` 写入，文件名 `rec-<id>.<ext>`，同样是 25 MB 上限，扩展名按 mime 推断（wav / ogg / m4a / mp3，其余 webm），并记一条 `voice.recorded` 埋点（[[server/src/voice/index.ts:181-188]]）。
- 合成结果文件名 `tts-<消息id>-<接收方id>.<ext>`，同一条消息重新合成会覆盖。
- 整个目录以 `/audio` 静态挂出（[[server/src/index.ts:370]]），生产构建下的前端路由回退会绕开 `/audio`（[[server/src/index.ts:376]]）。

> [!warn] 已知限制
> `/audio` 是不带鉴权的静态目录，知道文件名就能下载；文件也没有清理机制。演示和课程评估规模没问题，真实部署前需要补访问控制和过期清理。

## 实例：sidecar

`server/src/voice/providers/sidecar.ts` 是主分支上唯一的实现，一个 provider 需要做的事它都做了。

### 探活带缓存和超时

```code server/src/voice/providers/sidecar.ts:18-32
```

地址默认 `http://127.0.0.1:8790`，可以用 `VOICE_SIDECAR_URL` 改。探活结果缓存 5 秒，单次请求最多等 800 毫秒。语音服务没启动时，页面加载最多多等 0.8 秒，之后 5 秒内直接按不可用处理，不会每个请求都去连一次。

### 识别：把会话里的词带过去

```code server/src/voice/providers/sidecar.ts:9-16
```

`hints` 里只有语言、用户和会话 id，provider 自己去取这个会话的成员名字和词典条目，作为 `vocab` 和 `langs` 一起放进查询串（[[server/src/voice/providers/sidecar.ts:39-46]]）。返回值把两个识别引擎各自的结果放进 `segments`，交给客户端再传给整理接口对照（[[server/src/voice/providers/sidecar.ts:48-59]]）。识别超时 60 秒。

### 合成：如实回报音色

声明 `cloning: false`（[[server/src/voice/providers/sidecar.ts:37]]），合成结果的 `voicePreserved` 取语音服务的响应头 `X-Voice-Preserved`（[[server/src/voice/providers/sidecar.ts:70-74]]），语音服务那边恒为 `0`（[[voice-service/app.py:336]]）。合成超时 180 秒（[[server/src/voice/providers/sidecar.ts:67]]）。

### 注册

```code server/src/voice/providers/index.ts:1-8
```

语音服务没在运行时，探活返回 `false`，`activeProvider` 跳过它，客户端退回浏览器。所以注册是无条件的，不需要配置开关。

## 接入另一种引擎

要接别的识别或合成服务，照 sidecar 的结构写一个新文件，在 `registerProviders()` 里注册即可。下面是一个只做合成、调用远程服务并上传参考音频的**示例**，不在仓库里，地址和接口都是假设的：

```ts
// server/src/voice/providers/clone-tts.ts（示例，不在仓库里；地址与接口均为假设）
import fs from 'node:fs';
import type { VoiceProvider } from '../provider.js';

const BASE = process.env.CLONE_TTS_URL || 'http://10.0.0.5:9000';
let probe = { at: 0, ok: false };

export const cloneTtsProvider: VoiceProvider = {
  name: 'clone-tts',
  cloning: true,

  async available() {
    if (Date.now() - probe.at < 10_000) return probe.ok; // 缓存 10 秒
    const ok = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(1500) })
      .then((r) => r.ok)
      .catch(() => false);
    probe = { at: Date.now(), ok };
    return ok;
  },

  async synthesize(text, lang, opts) {
    const form = new FormData();
    form.set('text', text);
    form.set('lang', lang);
    if (opts.style) form.set('style', opts.style);
    if (opts.referenceAudioPath) form.set('ref', new Blob([fs.readFileSync(opts.referenceAudioPath)]));
    const res = await fetch(`${BASE}/tts`, { method: 'POST', body: form });
    if (!res.ok) throw new Error(`clone-tts HTTP ${res.status}`);
    return {
      audio: Buffer.from(await res.arrayBuffer()),
      mime: res.headers.get('content-type') || 'audio/mpeg',
      voicePreserved: res.headers.get('x-voice-cloned') === '1',
    };
  },
};
```

然后在 `providers/index.ts` 里注册。合成是按注册顺序挑的，想让它优先于 sidecar 的 Edge TTS，就注册在前面；识别仍会落到 sidecar 上：

```ts
// server/src/voice/providers/index.ts（示例）
export function registerProviders() {
  registerVoiceProvider(cloneTtsProvider);
  registerVoiceProvider(sidecarProvider);
}
```

接好之后可以这样自检：`GET /api/voice/capabilities` 应返回 `asr: 'server'`、`tts: 'server'`、`voiceClone: true`。`provider` 字段优先报识别引擎的名字（[[server/src/voice/index.ts:43]]），这里会是 sidecar。把 sidecar 停掉再请求一次，`asr` 应变回 `browser`。

## 设计取舍

- **接口按能力拆，不按厂商拆**。识别和合成分开可选、分开挑选，方便"一家识别 + 另一家合成"的组合，也方便某一项退回浏览器而另一项仍在服务端。
- **探活放在 provider 里**。服务端不知道每个引擎怎样算"活着"，交给实现者决定；代价是调用方不做缓存，探活成本要由实现者自己控制，sidecar 用 5 秒缓存加 800 毫秒超时。
- **参考音频传路径不传字节**。合成在服务端进程内调用，直接给磁盘路径最省事；如果引擎跑在另一台机器上，provider 要自己读文件再上传，如上面示例那样。
- **面对面模式只转发**。`face()` 原样转发请求体、原样返回响应流，接口里不定义面对面模式的请求和响应结构。好处是语音服务可以自己演进流格式；代价是换一个语音服务就要实现同样的 NDJSON 约定，聊天服务端不做任何校验。
