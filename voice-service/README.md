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

`context` 的格式见 `llm.py` 里的 `_context_block`：说话人、听者（母语、外语水平、关系）、会话类型、最近消息、群词典。
