# voice-service · 言外的语音模块

本地运行的 Python 服务，给聊天 app 提供"按住说话"和"语音对语音"。全部组件开源，可自部署。

```
录音 ─┬─ SenseVoice（混说识别 + 情绪 + 笑声等事件）
      └─ Whisper large-v3（用群词典、成员名字做提示）
           ↓ DeepSeek：对照两份结果纠正听错 → 去口癖/改口/重复 → 按场合调语气
      整理后的文字（可回退每一处删除）
           ↓ DeepSeek：按每个听者的母语和关系口语化翻译，梗本地化 + 解释 + 情绪标签
      Edge TTS：用听者母语读出来，语速/音高/音量跟着说话人的节奏和情绪走
```

不做声音克隆：对方听到的是合成音，带着你的节奏和情绪，不是你的音色。

## 启动

1. 按显卡装 PyTorch（https://pytorch.org），再 `pip install -r requirements.txt`。
2. 在仓库根目录的 `.env` 里填 `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`（DeepSeek 或任意 OpenAI 兼容服务）。
3. `npm run voice`（或 `start.bat` / `./start.sh`）。首次运行会下载 SenseVoiceSmall 和 Whisper large-v3。
4. 打开 http://127.0.0.1:8790/demo/ 是语音实验室；聊天服务端检测到它在线会自动使用（`VOICE_SIDECAR_URL`）。

只有 CPU 或显存紧张时设 `VOICE_DUAL_ASR=0`，只用 SenseVoice。

## 接口

| 路由 | 用途 |
| --- | --- |
| `GET /health` | 状态 |
| `POST /asr?langs=&vocab=` | 原始音频 → `{text, hypotheses[], langs, emotion, events, prosody}` |
| `POST /polish` | `{raw, level, context, hypotheses, events}` → `{text, removed[], fixed[], style, notes}` |
| `POST /dictate` | multipart（audio + meta）= 识别 + 整理 |
| `POST /speak` | `{text, srcLang, emotion, prosody, context}` → 每个听者的译文、本地化的梗、情绪标签和语音 |
| `POST /tts` | `{text, lang, style}` → 音频（聊天服务端用） |
| `POST /face` | 面对面模式（F17）：multipart（audio + meta）→ NDJSON 流，见下节 |

`context` 的格式见 `llm.py` 里的 `_context_block`：说话人、听者（母语、外语水平、关系）、会话类型、最近消息、群词典。

## 面对面模式（F17）：`POST /face`

一台手机两个人，每人一个"按住说话"按钮，各绑一种语言（见 `docs/platform-offline.md` §2.2）。这条链路只追求快：

```
录音 → SenseVoice（语言由按钮指定，不跑 Whisper）
     → DeepSeek 一次流式调用：整理 + 翻译 + 失礼检查（先吐译文，再吐 {source, warn}）
     → Edge TTS（可选，用听者母语读）
```

聊天服务端的同名入口是 `POST /api/voice/face`：原样转发请求体和流，音频地址改写成 `/api/voice/face/files/<name>`；语音服务没开时返回 **501**。

**请求**：`multipart/form-data`

| 字段 | 说明 |
| --- | --- |
| `audio` | 录音（webm/ogg/mp4/wav/mp3 都行） |
| `meta` | JSON，见下 |

```jsonc
{
  "srcLang": "zh",            // 必填：按下的是哪个语言的按钮（不做自动语种/说话人识别）
  "tgtLang": "ko",            // 必填：对方的语言
  "relation": "junior",       // 可选：说话人对听者而言是 senior/junior/peer/colleague/friend/stranger/customer/seller，或一句自由文本
  "speakerName": "kk", "listenerName": "지민 선배",  // 可选
  "speakerLang": "zh",        // 可选：说话人的母语，warn 用它写；默认 = srcLang（中国人按韩语按钮时传 zh）
  "mode": "full",             // full（默认）| lite（弱网）
  "tts": true,                // 是否给听者合成语音（lite 下忽略）
  "save": false,              // 默认不保存原始录音（同意原则）；true 时 done 里多一个 recordingUrl
  "text": "…",                // 可选：重新提交时已知的识别结果，跳过识别（此时 audio 可省）
  "gender": "female"          // 可选：TTS 声音；默认按说话人音高判断
}
```

**响应**：`application/x-ndjson`，每行一个 JSON，按顺序：

| stage | 字段 | 何时 |
| --- | --- | --- |
| `asr` | `text, lang, emotion, events, engine, ms` | 识别完成 |
| `delta` | `text` | 译文的增量片段（流式，拼起来就是译文），给对方半屏逐字显示 |
| `check` | `source, warn, ms` | 仅 full：译文结束后立刻给出，不等 TTS。`warn` 非空时在说话人自己半屏闪 2 秒「重说 / 照样说」 |
| `done` | `source, translation, warn, srcLang, tgtLang, mode, audioUrl?, kept?, pending?, empty?, recordingUrl?, ttsError?, timings` | 最后一行。`translation` 以它为准（覆盖拼出来的 delta） |
| `error` | `error` | 出错时，后面仍然会跟一行 `done`（`pending: true`） |

- `source`：整理后的原话（删口癖、改口只留最终意思），给说话人自己半屏显示。
- `warn`：只给说话人看的短提示，用说话人母语写，没问题时是空字符串。例：对长辈说「야, 빨리 와서 밥 먹어」→「윗사람에게 반말·재촉」。**不要朗读、不要显示在对方半屏**。
- `timings`（毫秒，从服务收到请求算起）：`asr`、`firstDelta`、`translation`、`llm`、`tts`、`total`。

**降级三档**：

| 档 | 客户端做什么 | 服务端 |
| --- | --- | --- |
| 正常 | `mode: "full"` | 识别 + 整理/翻译/检查 + TTS |
| 弱网 | `mode: "lite"` | 识别 + 翻译（不整理、不检查、不合成），`done.pending: true`。客户端把这条标成"待补"，网好了用 `mode: "full"` + `meta.text`（上次的 `asr.text`）重新提交，补上整理、warn 和语音 |
| 断网 | 录音暂存在本地（IndexedDB），显示"已离线" | 不涉及。恢复后照常提交那段录音即可 |

**同意与隐私**：面对面模式默认不写原始录音（`save` 默认 false），磁盘上只留给听者的 TTS 文件。

**iOS 音频解锁（客户端）**：iOS Safari 只允许在用户手势里开始播放音频。要在**按下按钮的那次手势里**（`pointerdown`/`touchstart` 处理函数里，同步地）解锁：
`audioCtx.resume()`，或者对之后要用的 `<audio>` 元素先 `play()` 一段静音再 `pause()`。之后收到 `done.audioUrl` 时用同一个元素播放就不会被拦。别等到 `done` 回来才第一次 `play()`，那时已经不在手势里了。

**读流示例（浏览器）**：

```js
const fd = new FormData();
fd.append('audio', blob, 'rec.webm');
fd.append('meta', JSON.stringify({ srcLang: 'zh', tgtLang: 'ko', relation: 'junior', mode: 'full', tts: true }));
const res = await fetch('/api/voice/face', { method: 'POST', body: fd });
if (res.status === 501) { /* 没有语音服务：退回浏览器识别或提示 */ }
const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
let buf = '';
for (;;) {
  const { value, done } = await reader.read();
  if (done) break;
  buf += value;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const ev = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    // ev.stage: asr | delta | check | done | error
  }
}
```

**实测延迟**（RTX 显卡 + DeepSeek，`VOICE_DUAL_ASR=0`，从服务收到请求算起，热启动）：

| 样例 | 识别 | 第一个译文片段 | 译文完整 | done（含 TTS） |
| --- | --- | --- | --- | --- |
| kk.mp3 zh→ko（经聊天服务端 `/api/voice/face`，客户端计时） | — | 1.7 s | — | 5.1 s |
| jimin.mp3 ko→zh | 0.47 s | 1.8 s | 2.2 s | 5.4 s |
| kk.mp3 zh→ko lite | 0.61 s | 2.0 s | 2.2 s | 2.2 s（无 TTS） |
| 文本重提交 ko→zh | — | 0.9–1.8 s | 1.0–2.0 s | 1.1–2.1 s |

服务启动后的第一条要多 1–2 秒（模型和到 LLM 的连接还是冷的）。TTS 是 Edge TTS 的网络往返（单独调用也要 3–4 秒），所以 `check` 先发出来：文字在 2–3 秒内出现，语音晚 3 秒左右。
