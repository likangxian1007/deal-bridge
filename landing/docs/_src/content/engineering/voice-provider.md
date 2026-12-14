---
title: 接入语音服务
desc: 语音识别和合成通过可插拔的 VoiceProvider 接入：实现接口、在 providers/index.ts 注册，服务端按注册顺序探活选用，没有可用引擎时退回浏览器。
group: 语音
order: 140
---

言外的语音整理只依赖大模型，但"把录音变成文字"和"把译文读出来"需要专门的语音引擎。服务端不绑定任何一家，而是定义了一个很小的 `VoiceProvider` 接口：实现它、注册它，`/api/voice/transcribe` 和语音消息的逐人合成就会自动用上；不注册，客户端就退回浏览器自带的 `SpeechRecognition` / `speechSynthesis`。

本页写给要接新引擎的人：接口长什么样、服务端怎么挑引擎、每个方法收到什么参数、产物放在哪。语音的整体流程见 [语音整理与语音对语音](/engineering/voice)。

> [!warn] 进行中
> main 分支上还没有注册任何 provider，`registerProviders()` 里只有注释示例（[[server/src/voice/providers/index.ts:5-10]]）。SenseVoice（识别）和 Edge TTS（合成）的 provider 正由语音线程开发，尚未合入。下文描述的是已经就位的接口和调用方，不代表这两个引擎已经可用。

## 接口

整个契约在一个文件里：

```code server/src/voice/provider.ts:1-33
```

- `name`：引擎名，会出现在 `capabilities.provider` 里（[[server/src/voice/index.ts:43]]）。
- `available()`：可选，探活。
- `transcribe()` / `synthesize()`：都可选。一个 provider 可以只做识别、只做合成，或者两样都做。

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

挑出来的结果也决定了 `capabilities`：识别和合成各自有没有可用引擎，决定 `asr` / `tts` 是 `server` 还是 `browser`；有合成引擎时 `voiceClone` 为 `true`（[[server/src/voice/index.ts:35-45]]）。

## transcribe：识别

调用方是 `POST /api/voice/transcribe`：

```code server/src/voice/index.ts:134-147
```

- **请求体**：原始音频字节，`express.raw` 接受任意 `Content-Type`，上限 25 MB（[[server/src/voice/index.ts:134]]）。
- **mime**：取请求头的 `Content-Type`，缺省按 `audio/webm`。浏览器 `MediaRecorder` 常见输出就是 webm/opus，引擎不支持的话要在 provider 里自己转码。
- **langs 提示**：`hints.langs` 是这个会话所有成员母语去重后的列表（[[server/src/voice/index.ts:140]]），例如中韩英日四人群就是 `['zh', 'ko', 'en', 'ja']`。它是"可能出现的语言"，不是"一定是这种语言"：说话人常常中英混说，所以不要把它当成单一语言参数硬传给引擎，更适合用来限定候选集或做自动检测的先验。会话不存在时为空数组。
- **userId / convId**：来自 query 参数，原样转给引擎，可用于按人做热词或日志。

返回值 `TranscribeResult` 原样作为 JSON 回给客户端（[[server/src/voice/index.ts:143]]）。`text` 必填；`emotion`、`events`、`prosody` 是可选的副产品，客户端可以把 `emotion` 继续传给 `/polish`，也可以把它们放进 `VoiceInfo` 随消息发出，之后合成时会被带进 `style`。引擎抛错时接口返回 502；没有识别引擎时返回 501，提示客户端改用浏览器识别（[[server/src/voice/index.ts:136]]）。

## synthesize：合成

调用方是语音消息渲染完成后的 `synthesizeForMessage`，每个接收方调用一次：

```code server/src/voice/index.ts:109-117
```

- `text`：该接收方的译文；接收方和说话人同语言时是原文。
- `lang`：接收方的母语代码（`r.lang`），引擎据此选音色。
- `opts.speakerUserId`：说话人 id，可用于给同一个人固定一个音色。
- `opts.referenceAudioPath`：说话人原始录音在磁盘上的路径，只有 `/upload` 存过且文件确实存在时才给（[[server/src/voice/index.ts:102]]、[[server/src/voice/index.ts:111]]）。做声音克隆的引擎拿它当参考音频。
- `opts.style`：JSON 字符串。接口注释写的是 `{emotion, prosody, instruct}`（[[server/src/voice/provider.ts:23-24]]），当前调用方实际只放了 `emotion` 和 `prosody`（[[server/src/voice/index.ts:103]]）。

返回 `{audio, mime, voicePreserved?}`。服务端按 `mime` 里是否含 `wav` / `ogg` 决定扩展名，其余一律存成 `.mp3`（[[server/src/voice/index.ts:114]]）。`voicePreserved` 要如实填：只有真的用了说话人音色才返回 `true`，界面靠它标注"保留了音色 / 未保留音色"。单个接收方合成抛错只会打日志，不影响其他接收方。

## 音频文件放在哪

- 目录是 `<DATA_DIR>/audio`，`DATA_DIR` 默认是仓库根下的 `data`（[[server/src/config.ts:16]]）；服务端加载存储时自动创建（[[server/src/store.ts:27]]）。
- 原始录音由 `POST /api/voice/upload` 写入，文件名 `rec-<id>.<ext>`，同样是 25 MB 上限，扩展名按 mime 推断（wav / ogg / m4a / mp3，其余 webm），并记一条 `voice.recorded` 埋点（[[server/src/voice/index.ts:160-167]]）。
- 合成结果文件名 `tts-<消息id>-<接收方id>.<ext>`，同一条消息重新合成会覆盖。
- 整个目录以 `/audio` 静态挂出（[[server/src/index.ts:370]]），生产构建下的前端路由回退会绕开 `/audio`（[[server/src/index.ts:376]]）。

> [!warn] 已知限制
> `/audio` 是不带鉴权的静态目录，知道文件名就能下载；文件也没有清理机制。演示和课程评估规模没问题，真实部署前需要补访问控制和过期清理。

## 最小示例

下面是一个**示例**，不在仓库里。它假设本机有一个语音 sidecar 服务（地址和三个接口 `/health`、`/asr`、`/tts` 都是假设的），展示一个 provider 需要做的全部事情：探活带缓存和超时、识别时把语言提示传过去、合成时如实回报是否保留了音色。

```ts
// server/src/voice/providers/sidecar.ts（示例，sidecar 地址与接口均为假设）
import fs from 'node:fs';
import type { VoiceProvider } from '../provider.js';

const BASE = process.env.VOICE_SIDECAR_URL || 'http://127.0.0.1:9000';
let probe = { at: 0, ok: false };

export const sidecarProvider: VoiceProvider = {
  name: 'sidecar',

  async available() {
    if (Date.now() - probe.at < 10_000) return probe.ok; // 缓存 10 秒
    const ok = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(1500) })
      .then((r) => r.ok)
      .catch(() => false);
    probe = { at: Date.now(), ok };
    return ok;
  },

  async transcribe(audio, mime, hints) {
    const res = await fetch(`${BASE}/asr?langs=${hints.langs.join(',')}`, {
      method: 'POST',
      headers: { 'Content-Type': mime },
      body: audio,
    });
    if (!res.ok) throw new Error(`sidecar asr HTTP ${res.status}`);
    const out = (await res.json()) as { text: string; lang?: string; emotion?: string };
    return { text: out.text, langs: out.lang ? [out.lang] : undefined, emotion: out.emotion };
  },

  async synthesize(text, lang, opts) {
    const form = new FormData();
    form.set('text', text);
    form.set('lang', lang);
    if (opts.style) form.set('style', opts.style);
    if (opts.referenceAudioPath) form.set('ref', new Blob([fs.readFileSync(opts.referenceAudioPath)]));
    const res = await fetch(`${BASE}/tts`, { method: 'POST', body: form });
    if (!res.ok) throw new Error(`sidecar tts HTTP ${res.status}`);
    return {
      audio: Buffer.from(await res.arrayBuffer()),
      mime: res.headers.get('content-type') || 'audio/mpeg',
      voicePreserved: res.headers.get('x-voice-cloned') === '1',
    };
  },
};
```

然后在 `providers/index.ts` 里注册：

```ts
// server/src/voice/providers/index.ts（示例）
import { registerVoiceProvider } from '../index.js';
import { sidecarProvider } from './sidecar.js';

export function registerProviders() {
  registerVoiceProvider(sidecarProvider);
}
```

接好之后可以这样自检：`GET /api/voice/capabilities` 应返回 `asr: 'server'`、`tts: 'server'`、`provider: 'sidecar'`；把 sidecar 停掉再请求一次，应变回 `browser`。

## 设计取舍

- **接口按能力拆，不按厂商拆**。识别和合成分开可选、分开挑选，方便"一家识别 + 另一家合成"的组合，也方便某一项退回浏览器而另一项仍在服务端。
- **探活放在 provider 里**。服务端不知道每个引擎怎样算"活着"，交给实现者决定；代价是调用方不做缓存，探活成本要由实现者自己控制。
- **参考音频传路径不传字节**。合成在服务端进程内调用，直接给磁盘路径最省事；如果引擎跑在另一台机器上，provider 要自己读文件再上传，如上面示例那样。
