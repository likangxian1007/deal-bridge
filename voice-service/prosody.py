"""Prosody features from a short utterance, and their mapping to TTS controls.

We keep this deliberately simple and explainable: speaking rate, pitch level,
pitch movement and loudness. These are what listeners actually perceive as
"how it was said", and they survive translation (words do not).
"""
from __future__ import annotations

import re
from dataclasses import dataclass, asdict

import numpy as np
import librosa

SR = 16000

# Typical conversational syllable rates (syllables / second of speech).
BASE_RATE = {
    "zh": 5.0, "yue": 5.2, "ko": 6.2, "ja": 7.0, "en": 4.2,
    "fr": 5.5, "es": 6.5, "de": 4.8, "ru": 5.0, "vi": 5.0, "th": 5.0, "ar": 4.8,
}

_CJK = re.compile(r"[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]")
_LATIN_WORD = re.compile(r"[A-Za-zÀ-ÿ']+")
_VOWEL_GROUP = re.compile(r"[aeiouyàâäéèêëîïôöùûüAEIOUY]+")


def count_syllables(text: str) -> int:
    n = len(_CJK.findall(text))
    for w in _LATIN_WORD.findall(text):
        n += max(1, len(_VOWEL_GROUP.findall(w)))
    return n


@dataclass
class Prosody:
    durationMs: int
    speechMs: int
    syllables: int
    rate: float          # syllables per second of speech
    rateRel: float       # rate / typical rate of the source language (1.0 = normal)
    pitchHz: float       # median F0
    pitchVar: float      # F0 movement in semitones (std); ~2 flat, ~4+ lively
    energy: float        # loudness in dBFS of voiced frames
    gender: str          # "female" | "male" (guess from F0, only used to pick a voice)

    def dict(self):
        d = asdict(self)
        for k in ("rate", "rateRel", "pitchHz", "pitchVar", "energy"):
            d[k] = round(float(d[k]), 2)
        return d


def analyze(y: np.ndarray, text: str, lang: str) -> Prosody:
    y = y.astype(np.float32)
    dur = len(y) / SR
    intervals = librosa.effects.split(y, top_db=32, frame_length=1024, hop_length=256)
    speech = sum((e - s) for s, e in intervals) / SR if len(intervals) else dur
    speech = max(speech, 0.3)
    syl = count_syllables(text)
    rate = syl / speech if syl else 0.0
    rel = rate / BASE_RATE.get(lang, 5.0) if rate else 1.0

    voiced = np.concatenate([y[s:e] for s, e in intervals]) if len(intervals) else y
    f0 = librosa.yin(voiced, fmin=70, fmax=420, sr=SR, frame_length=1024, hop_length=256) if len(voiced) > 2048 else np.array([])
    rms = librosa.feature.rms(y=voiced, frame_length=1024, hop_length=256)[0] if len(voiced) > 1024 else np.array([1e-4])
    # keep frames with energy (yin returns a value for every frame)
    if len(f0):
        m = min(len(f0), len(rms))
        f0, r = f0[:m], rms[:m]
        keep = (r > np.percentile(r, 40)) & (f0 > 75) & (f0 < 400)
        f0 = f0[keep]
    pitch = float(np.median(f0)) if len(f0) > 5 else 0.0
    pvar = float(np.std(12 * np.log2(f0 / pitch))) if pitch else 0.0
    energy = float(20 * np.log10(np.sqrt(np.mean(voiced ** 2)) + 1e-6))
    gender = "female" if pitch >= 165 else "male"
    return Prosody(int(dur * 1000), int(speech * 1000), syl, rate, rel, pitch, pvar, energy, gender)


# --- mapping to Edge TTS controls -------------------------------------------------

EMOTION_SHIFT = {
    # emotion: (rate %, pitch Hz, volume %)
    "happy": (6, 12, 6),
    "surprised": (8, 18, 8),
    "angry": (8, 4, 14),
    "sad": (-10, -10, -8),
    "fearful": (6, 8, -4),
    "disgusted": (-4, -6, 0),
    "neutral": (0, 0, 0),
}


def tts_controls(p: dict | None, emotion: str | None) -> dict:
    """Return Edge TTS rate/pitch/volume strings plus a human-readable summary."""
    rate_pct, pitch_hz, vol_pct = EMOTION_SHIFT.get((emotion or "neutral").lower(), (0, 0, 0))
    notes = []
    if p:
        rel = float(p.get("rateRel") or 1.0)
        rate_pct += int(round((rel - 1.0) * 100 * 0.8))
        if rel > 1.15:
            notes.append("语速偏快")
        elif rel < 0.85:
            notes.append("语速偏慢")
        pv = float(p.get("pitchVar") or 0)
        if pv > 3.5:
            pitch_hz += 4
            notes.append("抑扬起伏大")
        elif 0 < pv < 1.8:
            pitch_hz -= 3
            notes.append("语调平稳")
        en = float(p.get("energy") or -30)
        if en > -16:
            vol_pct += 10
            notes.append("音量大")
        elif en < -34:
            vol_pct -= 10
            notes.append("声音轻")
    emo_zh = {"happy": "开心", "surprised": "惊讶", "angry": "生气", "sad": "低落",
              "fearful": "紧张", "disgusted": "不耐烦"}.get((emotion or "").lower())
    if emo_zh:
        notes.insert(0, emo_zh)
    rate_pct = max(-35, min(40, rate_pct))
    pitch_hz = max(-25, min(30, pitch_hz))
    vol_pct = max(-30, min(30, vol_pct))
    return {
        "rate": f"{rate_pct:+d}%",
        "pitch": f"{pitch_hz:+d}Hz",
        "volume": f"{vol_pct:+d}%",
        "kept": notes,
    }


def instruct_text(emotion: str | None, p: dict | None, lang: str) -> str:
    """Natural-language style instruction for instruct-capable TTS (CosyVoice)."""
    c = tts_controls(p, emotion)
    parts = c["kept"] or ["自然"]
    return "请用" + "、".join(parts) + "的语气说这句话。"
