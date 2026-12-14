"""言外 voice sidecar.

Local, open-source speech pipeline used by the chat server (and by the standalone demo):
  ASR   : SenseVoiceSmall (zh/en/ja/ko/yue, code-switching, emotion + audio events)
          faster-whisper large-v3-turbo for other languages
  LLM   : any OpenAI-compatible endpoint (DeepSeek by default) for polish / speech translation
  TTS   : Edge TTS with prosody mapped from the speaker's voice (keeps tone)
          optional CosyVoice 3 server for cross-lingual voice cloning (keeps timbre too)

Run:  python app.py      (reads ../.env and ./.env)
"""
from __future__ import annotations

import asyncio
import io
import json
import os
import re
import subprocess
import tempfile
import threading
import time
import urllib.parse
import uuid
from pathlib import Path

import numpy as np
import soundfile as sf
import librosa
import httpx
from fastapi import FastAPI, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, JSONResponse, FileResponse, RedirectResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

HERE = Path(__file__).resolve().parent


def _load_env():
    for p in (HERE.parent / ".env", HERE / ".env"):
        if p.exists():
            for line in p.read_text(encoding="utf-8").splitlines():
                m = re.match(r"\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$", line)
                if m and not line.lstrip().startswith("#"):
                    os.environ.setdefault(m.group(1), m.group(2).strip().strip('"').strip("'"))


_load_env()

import llm  # noqa: E402  (after env)
import prosody as pros  # noqa: E402

SR = 16000
DEVICE = os.getenv("VOICE_DEVICE") or ("cuda:0" if __import__("torch").cuda.is_available() else "cpu")
DUAL_ASR = os.getenv("VOICE_DUAL_ASR", "1") != "0"
OUT = Path(os.getenv("VOICE_OUT_DIR", HERE / "out"))
OUT.mkdir(parents=True, exist_ok=True)
SENSEVOICE_LANGS = {"zh", "en", "ja", "ko", "yue"}

app = FastAPI(title="yanwai-voice")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"],
                   expose_headers=["X-Voice-Engine", "X-Voice-Preserved", "X-Voice-Kept", "X-Voice-Params"])

# ---------------------------------------------------------------- models ---------
_models: dict = {}
_lock = threading.Lock()


def sensevoice():
    with _lock:
        if "sv" not in _models:
            from funasr import AutoModel
            _models["sv"] = AutoModel(model="iic/SenseVoiceSmall", vad_model="fsmn-vad",
                                      vad_kwargs={"max_single_segment_time": 30000},
                                      device=DEVICE, disable_update=True, log_level="ERROR")
        return _models["sv"]


def whisper():
    with _lock:
        if "wh" not in _models:
            from faster_whisper import WhisperModel
            name = os.getenv("WHISPER_MODEL", "large-v3")
            dev = "cuda" if DEVICE.startswith("cuda") else "cpu"
            _models["wh"] = WhisperModel(name, device=dev, compute_type="float16" if dev == "cuda" else "int8")
        return _models["wh"]


# ---------------------------------------------------------------- audio ----------
def decode_audio(data: bytes, mime: str = "") -> np.ndarray:
    """Return mono float32 16 kHz. WAV/FLAC/OGG/MP3 via libsndfile; anything else via ffmpeg if present."""
    try:
        y, sr = sf.read(io.BytesIO(data), dtype="float32", always_2d=True)
        y = y.mean(axis=1)
    except Exception:
        ff = _ffmpeg()
        if not ff:
            raise HTTPException(415, f"cannot decode {mime or 'audio'}; send 16-bit WAV or install ffmpeg")
        with tempfile.NamedTemporaryFile(delete=False, suffix=".bin") as f:
            f.write(data)
            src = f.name
        try:
            out = subprocess.run([ff, "-v", "error", "-i", src, "-f", "s16le", "-ac", "1", "-ar", str(SR), "-"],
                                 capture_output=True, check=True).stdout
        finally:
            os.unlink(src)
        return np.frombuffer(out, dtype=np.int16).astype(np.float32) / 32768
    if sr != SR:
        y = librosa.resample(y, orig_sr=sr, target_sr=SR)
    return y.astype(np.float32)


def _ffmpeg():
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        from shutil import which
        return which("ffmpeg")


def wav_bytes(y: np.ndarray, sr: int = SR) -> bytes:
    b = io.BytesIO()
    sf.write(b, y, sr, format="WAV", subtype="PCM_16")
    return b.getvalue()


# ---------------------------------------------------------------- ASR ------------
_TAG = re.compile(r"<\|([^|]+)\|>")
_EMOJI = re.compile("[\U0001F300-\U0001FAFF\u2600-\u27BF]")
EMO_MAP = {"HAPPY": "happy", "SAD": "sad", "ANGRY": "angry", "NEUTRAL": "neutral", "FEARFUL": "fearful",
           "DISGUSTED": "disgusted", "SURPRISED": "surprised", "EMO_UNKNOWN": None}
EVENT_MAP = {"Laughter": "laughter", "Applause": "applause", "Cry": "cry", "Sneeze": "sneeze",
             "Cough": "cough", "Breath": "breath", "BGM": "music"}


def parse_sensevoice(tagged: str) -> dict:
    langs, emos, events, texts = [], [], [], []
    for seg in re.split(r"(?=<\|(?:zh|en|ja|ko|yue|nospeech)\|>)", tagged):
        if not seg.strip():
            continue
        tags = _TAG.findall(seg)
        body = _EMOJI.sub("", _TAG.sub("", seg)).strip()
        for t in tags:
            if t in ("zh", "en", "ja", "ko", "yue"):
                langs.append(t)
            elif t in EMO_MAP and EMO_MAP[t]:
                emos.append(EMO_MAP[t])
            elif t in EVENT_MAP:
                events.append(EVENT_MAP[t])
        if body:
            texts.append(body)
    text = ""
    for t in texts:  # CJK segments join directly; Latin/Hangul segments need a space
        if text and (re.search(r"[A-Za-z0-9.,!?\uac00-\ud7af]$", text) and re.match(r"[A-Za-z0-9\uac00-\ud7af]", t)):
            text += " "
        text += t
    strong = [e for e in emos if e != "neutral"]
    emotion = max(set(strong), key=strong.count) if strong else ("neutral" if emos else None)
    return {"text": text, "langs": list(dict.fromkeys(langs)), "emotion": emotion,
            "events": list(dict.fromkeys(events))}


_CJK = re.compile(r"[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]")
_LAT = re.compile(r"[A-Za-z]{2,}")


def detect_mix(text: str, langs: list[str]) -> list[str]:
    """SenseVoice tags one language per segment; add English if Latin words are embedded in CJK speech."""
    out = list(langs)
    if _CJK.search(text) and _LAT.search(text) and "en" not in out:
        out.append("en")
    return out


def whisper_prompt(vocab: list[str], langs: list[str]) -> str:
    """Whisper's initial_prompt biases spelling: we feed it the group's glossary and members' names,
    in simplified Chinese with embedded English, which is exactly the register people speak in."""
    words = [v for v in dict.fromkeys(v.strip() for v in vocab or []) if v][:60]
    head = "以下是群聊里的语音，普通话里会夹杂英文单词，用简体中文。" if "zh" in (langs or ["zh"]) else ""
    return (head + ("常用词：" + "、".join(words) + "。" if words else "")).strip()


_FULL = {",": "，", "?": "？", "!": "！", ":": "：", ";": "；"}


def cjk_punct(t: str) -> str:
    """Whisper writes ASCII punctuation inside Chinese; use full-width next to CJK characters."""
    t = re.sub(r"(?<=[\u3400-\u9fff])([,?!:;])\s*", lambda m: _FULL[m.group(1)], t)
    return re.sub(r"(?<=[\u3400-\u9fff])\.(?!\d)", "。", t)


def run_whisper(y: np.ndarray, vocab: list[str], langs: list[str], language: str | None = None) -> dict:
    t = time.time()
    segs, info = whisper().transcribe(y, beam_size=5, vad_filter=True, condition_on_previous_text=False,
                                      language=language, initial_prompt=whisper_prompt(vocab, langs) or None)
    text = cjk_punct("".join(s.text for s in segs).strip())
    return {"engine": "Whisper large-v3", "text": text, "lang": info.language, "ms": int((time.time() - t) * 1000)}


def run_sensevoice(y: np.ndarray, language: str = "auto") -> dict:
    t = time.time()
    r = sensevoice().generate(input=y, cache={}, language=language, use_itn=True, batch_size_s=60,
                              merge_vad=True, merge_length_s=15)
    tagged = "".join(x.get("text", "") for x in r)
    res = parse_sensevoice(tagged)
    res.update(engine="SenseVoice", tagged=tagged, ms=int((time.time() - t) * 1000))
    return res


def transcribe(y: np.ndarray, hint_langs: list[str], vocab: list[str] | None = None) -> dict:
    """Two open-source recognisers listen to the same audio:
    SenseVoice  -> fast, robust to code-switching, gives emotion + audio events (laughter ...)
    Whisper     -> strongest on wording; biased toward the group's glossary and names via initial_prompt
    The LLM later reconciles them (see llm.polish). Either one alone still works."""
    t0 = time.time()
    only_whisper = bool(hint_langs) and not (set(hint_langs) & SENSEVOICE_LANGS)
    hyps = []
    sv = None
    if not only_whisper:
        sv = run_sensevoice(y)
        hyps.append({"engine": sv["engine"], "text": sv["text"], "ms": sv["ms"]})
    wh = None
    if DUAL_ASR or only_whisper:
        try:
            wh = run_whisper(y, vocab or [], hint_langs or (sv or {}).get("langs") or [])
            hyps.append({"engine": wh["engine"], "text": wh["text"], "ms": wh["ms"]})
        except Exception as e:  # model missing / no GPU memory: SenseVoice alone is fine
            hyps.append({"engine": "Whisper", "text": "", "error": str(e)[:160]})
    primary = (wh or {}).get("text") or (sv or {}).get("text") or ""
    langs = list((sv or {}).get("langs") or [])
    if wh and wh.get("lang") and wh["lang"] not in langs:
        langs.append(wh["lang"]) if langs else langs.insert(0, wh["lang"])
    res = {"text": primary, "hypotheses": hyps, "langs": detect_mix(primary, langs),
           "emotion": (sv or {}).get("emotion"), "events": (sv or {}).get("events", []),
           "engine": " + ".join(h["engine"] for h in hyps if h.get("text"))}
    lang = res["langs"][0] if res["langs"] else (hint_langs[0] if hint_langs else "zh")
    res["lang"] = lang
    res["prosody"] = pros.analyze(y, primary, lang).dict()
    res["durationMs"] = res["prosody"]["durationMs"]
    res["asrMs"] = int((time.time() - t0) * 1000)
    return res


# ---------------------------------------------------------------- TTS ------------
VOICES = {
    "zh": ("zh-CN-XiaoxiaoNeural", "zh-CN-YunxiNeural"), "yue": ("zh-HK-HiuMaanNeural", "zh-HK-WanLungNeural"),
    "en": ("en-US-AvaNeural", "en-US-AndrewNeural"), "ja": ("ja-JP-NanamiNeural", "ja-JP-KeitaNeural"),
    "ko": ("ko-KR-SunHiNeural", "ko-KR-InJoonNeural"), "fr": ("fr-FR-DeniseNeural", "fr-FR-HenriNeural"),
    "de": ("de-DE-KatjaNeural", "de-DE-ConradNeural"), "es": ("es-ES-ElviraNeural", "es-ES-AlvaroNeural"),
    "ru": ("ru-RU-SvetlanaNeural", "ru-RU-DmitryNeural"), "vi": ("vi-VN-HoaiMyNeural", "vi-VN-NamMinhNeural"),
    "th": ("th-TH-PremwadeeNeural", "th-TH-NiwatNeural"), "ar": ("ar-SA-ZariyahNeural", "ar-SA-HamedNeural"),
}
async def edge_tts(text: str, lang: str, gender: str, controls: dict) -> bytes:
    import edge_tts as et
    voice = VOICES.get(lang, VOICES["en"])[0 if gender != "male" else 1]
    com = et.Communicate(text, voice, rate=controls["rate"], pitch=controls["pitch"], volume=controls["volume"])
    buf = bytearray()
    async for ch in com.stream():
        if ch["type"] == "audio":
            buf.extend(ch["data"])
    return bytes(buf)


async def synthesize(text: str, lang: str, emotion: str | None, prosody: dict | None,
                     gender: str | None = None) -> tuple[bytes, str, dict]:
    """Edge TTS in the listener's language. We do not clone the voice (too heavy for this project);
    we carry over *how* it was said: speaking rate, pitch movement, loudness and the detected emotion."""
    controls = pros.tts_controls(prosody, emotion)
    gender = gender or (prosody or {}).get("gender") or "female"
    meta = {"engine": "edge-tts", "voicePreserved": False, "kept": controls["kept"],
            "params": {k: controls[k] for k in ("rate", "pitch", "volume")}}
    return await edge_tts(text, lang, gender, controls), "audio/mpeg", meta


def _save(data: bytes, ext: str) -> str:
    name = f"{uuid.uuid4().hex[:16]}.{ext}"
    (OUT / name).write_bytes(data)
    return name


# ---------------------------------------------------------------- routes ---------
@app.get("/health")
async def health():
    return {"ok": True, "device": DEVICE, "asr": "SenseVoiceSmall+faster-whisper", "llm": llm.configured(),
            "tts": ["edge-tts"], "dualAsr": DUAL_ASR,
            "loaded": list(_models.keys())}


@app.post("/asr")
async def asr(request: Request, langs: str = "", vocab: str = "", save: int = 0):
    """Raw audio body. ?langs=zh,ko  ?vocab=comma-separated glossary terms and names  ?save=1 keeps the recording."""
    data = await request.body()
    if not data:
        raise HTTPException(400, "empty body")
    y = decode_audio(data, request.headers.get("content-type", ""))
    if len(y) < SR * 0.3:
        return {"text": "", "langs": [], "emotion": None, "events": [], "prosody": None, "durationMs": int(len(y) / SR * 1000)}
    hint = [x for x in langs.split(",") if x]
    res = await asyncio.to_thread(transcribe, y, hint, [v for v in vocab.split(",") if v])
    if save:
        fid = _save(wav_bytes(y), "wav")
        res.update(audioId=fid, audioUrl=f"/files/{fid}")
    return res


@app.post("/polish")
async def polish_route(body: dict):
    raw = (body.get("raw") or "").strip()
    if not raw:
        return {"text": "", "removed": [], "style": "", "notes": "", "level": body.get("level", "smooth")}
    if (body.get("level") == "raw") or not llm.configured():
        return {"text": raw, "removed": [], "style": "", "notes": "" if llm.configured() else "未配置 LLM，显示原话",
                "level": "raw"}
    return await llm.polish(raw, body.get("level", "smooth"), body.get("context") or {}, body.get("emotion"),
                            body.get("prosody"), body.get("hypotheses") or [], body.get("events") or [])


@app.post("/translate")
async def translate_route(body: dict):
    return await llm.translate_speech(body["text"], body["targetLang"], body.get("context") or {},
                                      body.get("emotion"), body.get("style"), body.get("prosody"))


@app.post("/tts")
async def tts_route(body: dict):
    if isinstance(body.get("style"), str) and body["style"].strip().startswith("{"):
        try:  # chat server passes {emotion, prosody, instruct} as a JSON string
            for k, v in json.loads(body["style"]).items():
                body.setdefault(k, v)
        except json.JSONDecodeError:
            pass
    audio, mime, meta = await synthesize(body["text"], body.get("lang", "en"), body.get("emotion"),
                                         body.get("prosody"), body.get("gender"))
    return Response(audio, media_type=mime, headers={
        "X-Voice-Engine": meta["engine"], "X-Voice-Preserved": "1" if meta["voicePreserved"] else "0",
        "X-Voice-Kept": urllib.parse.quote(json.dumps(meta["kept"], ensure_ascii=False)),
        "X-Voice-Params": urllib.parse.quote(json.dumps(meta.get("params"), ensure_ascii=False))})


def context_vocab(ctx: dict) -> list[str]:
    """Words the recogniser should expect: group glossary terms and everyone's names."""
    names = [p.get("name") for p in [ctx.get("speaker") or {}] + list(ctx.get("listeners") or []) if p.get("name")]
    terms = [g.get("term") for g in ctx.get("glossary") or [] if g.get("term")]
    return names + terms


async def _dictate(data: bytes, mime: str, meta: dict) -> dict:
    t0 = time.time()
    y = decode_audio(data, mime)
    src_id = _save(wav_bytes(y), "wav")
    ctx = meta.get("context") or {}
    asr_res = await asyncio.to_thread(transcribe, y, meta.get("langs") or [], meta.get("vocab") or context_vocab(ctx))
    t1 = time.time()
    pol = await polish_route({"raw": asr_res["text"], "level": meta.get("level", "smooth"), "context": ctx,
                              "emotion": asr_res.get("emotion"), "prosody": asr_res.get("prosody"),
                              "hypotheses": asr_res.get("hypotheses"), "events": asr_res.get("events")})
    return {"audioUrl": f"/files/{src_id}", "audioId": src_id, "asr": asr_res, "polish": pol,
            "timings": {"asr": asr_res["asrMs"], "polish": int((time.time() - t1) * 1000),
                        "total": int((time.time() - t0) * 1000)}}


@app.post("/dictate")
async def dictate(request: Request):
    """Hold-to-talk: multipart audio + meta JSON {level, langs, context} -> ASR + polish (+ saved audioId)."""
    form = await request.form()
    up = form.get("audio")
    return await _dictate(await up.read(), getattr(up, "content_type", ""), json.loads(form.get("meta") or "{}"))


@app.post("/speak")
async def speak(body: dict):
    """Voice-to-voice for a sent voice message:
    {text, srcLang, audioId, refText, emotion, prosody, style, context:{speaker, listeners, ...}, ttsMode}
    -> one rendition per listener (translated text + synthesized speech)."""
    t0 = time.time()
    ctx = body.get("context") or {}
    text, src_lang = body.get("text", ""), body.get("srcLang", "zh")
    emotion, prosody = body.get("emotion"), body.get("prosody")
    foreign = [l for l in ctx.get("listeners") or [] if l.get("nativeLang", "en") != src_lang]
    trs = await llm.translate_speech_multi(text, dict(ctx, listeners=foreign), emotion, body.get("style"),
                                           prosody, body.get("events") or []) if foreign else {}
    t_tr = int((time.time() - t0) * 1000)

    async def one(listener):
        lang = listener.get("nativeLang", "en")
        tr = trs.get(str(listener.get("id"))) or {"text": text, "toneNote": "", "instruct": ""}
        if not tr["text"]:
            tr["text"] = text
        t = time.time()
        audio, mime, m = await synthesize(tr["text"], lang, emotion, prosody)
        fid = _save(audio, "wav" if mime == "audio/wav" else "mp3")
        return {"userId": listener.get("id"), "lang": lang, "text": tr["text"], "toneNote": tr.get("toneNote", ""),
                "localized": tr.get("localized") or [], "emotionTag": tr.get("emotionTag") or "",
                "sameLang": lang == src_lang, "audioUrl": f"/files/{fid}", "voicePreserved": m["voicePreserved"],
                "engine": m["engine"], "kept": m["kept"], "params": m.get("params"),
                "timings": {"translate": t_tr, "tts": int((time.time() - t) * 1000)}}

    rend = await asyncio.gather(*[one(l) for l in ctx.get("listeners") or []])
    return {"renditions": rend, "timings": {"translate": t_tr, "total": int((time.time() - t0) * 1000)}}


@app.post("/pipeline")
async def pipeline(request: Request):
    """One shot (dictate + speak), for scripts and tests."""
    form = await request.form()
    up = form.get("audio")
    meta = json.loads(form.get("meta") or "{}")
    d = await _dictate(await up.read(), getattr(up, "content_type", ""), meta)
    d["renditions"] = []
    if meta.get("speak", True) and d["polish"]["text"]:
        s = await speak({"text": d["polish"]["text"], "srcLang": d["asr"].get("lang", "zh"), "audioId": d["audioId"],
                         "refText": d["asr"]["text"], "emotion": d["asr"].get("emotion"),
                         "prosody": d["asr"].get("prosody"), "style": d["polish"].get("style"), "events": d["asr"].get("events"),
                         "context": meta.get("context") or {}, "ttsMode": meta.get("ttsMode", "auto")})
        d["renditions"] = s["renditions"]
        d["timings"].update(translate=s["timings"]["translate"], speak=s["timings"]["total"])
    return d


# ---------------------------------------------------------------- F17 face-to-face ---------
def face_asr(y: np.ndarray, src: str) -> dict:
    """Speed path: the button already tells us the language, so one recogniser, language forced.
    SenseVoice for zh/en/ja/ko/yue (~0.1-0.3 s on GPU); Whisper only for languages SenseVoice lacks."""
    if src in SENSEVOICE_LANGS:
        r = run_sensevoice(y, src)
        return {"text": r["text"], "emotion": r.get("emotion"), "events": r.get("events") or [], "ms": r["ms"],
                "engine": "SenseVoice"}
    r = run_whisper(y, [], [src], language=src)
    return {"text": r["text"], "emotion": None, "events": [], "ms": r["ms"], "engine": r["engine"]}


def _line(obj: dict) -> bytes:
    return (json.dumps(obj, ensure_ascii=False) + "\n").encode("utf-8")


@app.post("/face")
async def face(request: Request, save: int = 0):
    """F17 face-to-face mode. multipart: `audio` (any format) + `meta` JSON
    {srcLang, tgtLang, relation?, speakerName?, listenerName?, speakerLang? (speaker's native language for `warn`,
     default srcLang), mode: "full"|"lite", tts: bool, save?: bool,
     text?: str (re-submit with a known transcript: skips ASR), gender?: "female"|"male"}.
    Streams NDJSON: asr -> delta* -> check (full mode) -> done.  Raw audio is NOT kept unless save is set."""
    t0 = time.perf_counter()
    ms = lambda: int((time.perf_counter() - t0) * 1000)  # noqa: E731  (time since the request arrived ~ release)
    form = await request.form()
    try:
        meta = json.loads(form.get("meta") or "{}")
    except json.JSONDecodeError:
        raise HTTPException(400, "meta must be JSON")
    src, tgt = (meta.get("srcLang") or "").strip(), (meta.get("tgtLang") or "").strip()
    if not src or not tgt:
        raise HTTPException(400, "meta.srcLang and meta.tgtLang are required")
    mode = meta.get("mode") if meta.get("mode") in ("full", "lite") else "full"
    lite = mode == "lite"
    want_tts = bool(meta.get("tts", True)) and not lite
    keep = bool(save or meta.get("save"))
    known = (meta.get("text") or "").strip()
    up = form.get("audio")
    data = await up.read() if up is not None and hasattr(up, "read") else b""
    if not data and not known:
        raise HTTPException(400, "audio is required (or meta.text for a re-submit)")
    mime = getattr(up, "content_type", "") if up is not None else ""
    y = decode_audio(data, mime) if data else None  # 415 here, before the stream starts

    async def gen():
        timings: dict = {}
        recording = None
        if keep and y is not None:  # consent-gated: only when the client explicitly asks
            fid = _save(wav_bytes(y), "wav")
            recording = f"/files/{fid}"
        # 1. ASR -------------------------------------------------------------------------
        if known:
            a = {"text": known, "emotion": meta.get("emotion"), "events": [], "ms": 0, "engine": "client"}
        elif y is None or len(y) < SR * 0.3:
            a = {"text": "", "emotion": None, "events": [], "ms": 0, "engine": "SenseVoice"}
        else:
            try:
                a = await asyncio.to_thread(face_asr, y, src)
            except Exception as e:
                yield _line({"stage": "error", "error": f"asr: {e}"[:300]})
                yield _line({"stage": "done", "source": "", "translation": "", "warn": "", "pending": True,
                             "timings": {"total": ms()}})
                return
        timings["asr"] = a["ms"]
        yield _line({"stage": "asr", "text": a["text"], "lang": src, "emotion": a.get("emotion"),
                     "events": a.get("events") or [], "engine": a["engine"], "ms": ms()})
        if not a["text"].strip():
            timings["total"] = ms()
            yield _line({"stage": "done", "source": "", "translation": "", "warn": "", "empty": True,
                         **({"recordingUrl": recording} if recording else {}), "timings": timings})
            return
        if not llm.configured():
            yield _line({"stage": "error", "error": "LLM_API_KEY is not set"})
            yield _line({"stage": "done", "source": a["text"], "translation": "", "warn": "", "pending": True,
                         "timings": {**timings, "total": ms()}})
            return
        # prosody only feeds TTS; compute it in parallel with the LLM call
        pros_task = (asyncio.create_task(asyncio.to_thread(lambda: pros.analyze(y, a["text"], src).dict()))
                     if want_tts and y is not None else None)
        tts_task = None

        async def tts(text: str):
            t = time.perf_counter()
            p = None
            if pros_task:
                try:
                    p = await pros_task
                except Exception:
                    p = None
            audio, mime_, m = await synthesize(text, tgt, a.get("emotion"), p, meta.get("gender"))
            fid = _save(audio, "wav" if mime_ == "audio/wav" else "mp3")
            return {"audioUrl": f"/files/{fid}", "kept": m["kept"], "ms": int((time.perf_counter() - t) * 1000)}

        # 2. one streamed LLM call: translation first, then {source, warn} ------------------
        t_llm = time.perf_counter()
        res = None
        try:
            async for kind, val in llm.face_stream(a["text"], src, tgt, meta.get("relation"), meta.get("speakerName"),
                                                   meta.get("listenerName"), a.get("emotion"), lite=lite,
                                                   speaker_lang=meta.get("speakerLang")):
                if kind == "delta":
                    if "firstDelta" not in timings:
                        timings["firstDelta"] = ms()
                    yield _line({"stage": "delta", "text": val})
                elif kind == "translation":
                    timings["translation"] = ms()
                    if want_tts and val:
                        tts_task = asyncio.create_task(tts(val))  # start speaking while the JSON tail arrives
                elif kind == "meta":
                    res = val
        except Exception as e:
            if tts_task:
                tts_task.cancel()
            yield _line({"stage": "error", "error": f"llm: {e}"[:300]})
            yield _line({"stage": "done", "source": a["text"], "translation": "", "warn": "", "pending": True,
                         "timings": {**timings, "total": ms()}})
            return
        timings["llm"] = int((time.perf_counter() - t_llm) * 1000)
        timings.setdefault("translation", ms())
        if not lite:  # the speaker's quick check: show it before TTS finishes
            yield _line({"stage": "check", "source": res["source"], "warn": res["warn"], "ms": ms()})
        # 3. optional TTS for the listener --------------------------------------------------
        out = {"stage": "done", "source": res["source"], "translation": res["translation"], "warn": res["warn"],
               "srcLang": src, "tgtLang": tgt, "mode": mode}
        if want_tts and res["translation"]:
            try:
                tr = await (tts_task or tts(res["translation"]))
                out.update(audioUrl=tr["audioUrl"], kept=tr["kept"])
                timings["tts"] = tr["ms"]
            except Exception as e:
                out["ttsError"] = str(e)[:200]
        if lite:
            out["pending"] = True  # client re-submits later (mode=full, meta.text) to backfill polish/warn/TTS
        if recording:
            out["recordingUrl"] = recording
        timings["total"] = ms()
        out["timings"] = timings
        yield _line(out)

    return StreamingResponse(gen(), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.get("/files/{name}")
async def files(name: str):
    p = OUT / Path(name).name
    if not p.exists():
        raise HTTPException(404)
    return FileResponse(p, media_type="audio/wav" if p.suffix == ".wav" else "audio/mpeg")


DEMO = HERE / "demo"
if DEMO.exists():
    app.mount("/demo", StaticFiles(directory=DEMO, html=True), name="demo")


@app.get("/")
async def root():
    return RedirectResponse("/demo/")


@app.on_event("startup")
async def warm():
    if os.getenv("VOICE_PRELOAD", "1") == "1":
        def _preload():
            llm.warm()  # TLS context for the face-mode LLM client (~1.8 s on Windows, would block the event loop)
            sensevoice()
            try:  # one dummy pass so the first real utterance (face mode especially) does not pay CUDA warm-up
                run_sensevoice(np.zeros(SR, dtype=np.float32), "zh")
                librosa.resample(np.zeros(4410, dtype=np.float32), orig_sr=44100, target_sr=SR)
                import edge_tts  # noqa: F401
            except Exception:
                pass
            if DUAL_ASR:
                whisper()
        threading.Thread(target=_preload, daemon=True).start()


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host=os.getenv("VOICE_HOST", "127.0.0.1"), port=int(os.getenv("VOICE_PORT", "8790")))
