"""LLM steps for voice: polish (Typeless-style cleanup + occasion-aware tone) and
speech translation that keeps the speaker's tone. Any OpenAI-compatible endpoint."""
from __future__ import annotations

import json
import os
import re

import httpx

LANG_ZH = {"zh": "中文", "yue": "粤语", "en": "英语", "ja": "日语", "ko": "韩语", "fr": "法语",
           "de": "德语", "es": "西班牙语", "ru": "俄语", "vi": "越南语", "th": "泰语", "ar": "阿拉伯语"}
LEVEL_ZH = {"none": "不会", "beginner": "入门", "daily": "日常", "fluent": "流利", "native": "母语"}
REL_ZH = {"senior": "前辈", "junior": "后辈", "peer": "同辈", "colleague": "同事", "friend": "朋友", "stranger": "陌生人"}


def _cfg():
    return (os.getenv("LLM_BASE_URL", "https://api.deepseek.com").rstrip("/"),
            os.getenv("LLM_API_KEY", ""), os.getenv("LLM_MODEL", "deepseek-chat"))


def configured() -> bool:
    return bool(_cfg()[1])


async def chat_json(system: str, user: str, temperature: float = 0.3) -> dict:
    base, key, model = _cfg()
    if not key:
        raise RuntimeError("LLM_API_KEY is not set")
    body = {"model": model, "temperature": temperature, "response_format": {"type": "json_object"},
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
    if "deepseek" in base and os.getenv("LLM_THINKING", "off") == "off":
        body["thinking"] = {"type": "disabled"}  # voice is latency-bound; these are short rewriting tasks
    async with httpx.AsyncClient(timeout=60) as c:
        r = await c.post(f"{base}/chat/completions", headers={"Authorization": f"Bearer {key}"}, json=body)
        r.raise_for_status()
        txt = r.json()["choices"][0]["message"]["content"]
    try:
        return json.loads(txt)
    except json.JSONDecodeError:
        m = re.search(r"\{.*\}", txt, re.S)
        return json.loads(m.group(0)) if m else {}


def _person(u: dict | None) -> str:
    if not u:
        return "（未知）"
    skills = "、".join(f"{LANG_ZH.get(s.get('lang'), s.get('lang'))}{LEVEL_ZH.get(s.get('level'), s.get('level'))}"
                      for s in u.get("skills", []) if s.get("level") not in (None, "none", "native"))
    return (f"{u.get('name')}（母语{LANG_ZH.get(u.get('nativeLang'), u.get('nativeLang'))}，{u.get('region', '')}"
            + (f"，外语：{skills}" if skills else "") + "）")


def _context_block(ctx: dict) -> str:
    speaker = ctx.get("speaker") or {}
    listeners = ctx.get("listeners") or []
    rels = speaker.get("relations") or {}
    lines = [f"说话人：{_person(speaker)}"]
    conv = ctx.get("conversation") or {}
    lines.append(f"场合：{'群聊' if conv.get('type') == 'group' else '一对一私聊'}" + (f"「{conv.get('title')}」" if conv.get("title") else ""))
    for l in listeners:
        rel = rels.get(l.get("id"))
        lines.append(f"听者：{_person(l)}" + (f"；说话人是对方的{REL_ZH.get(rel, rel)}" if rel else ""))
    recent = ctx.get("recent") or []
    if recent:
        lines.append("最近对话：")
        for m in recent[-8:]:
            lines.append(f"  {m.get('name', m.get('senderId'))}: {m.get('text')}")
    gl = ctx.get("glossary") or []
    if gl:
        lines.append("群词典（人名/术语按这里写）：" + "；".join(g.get("term", "") for g in gl[:40]))
    return "\n".join(lines)


POLISH_SYSTEM = """你是语音输入整理器（类似 Typeless / MosMos），也是一个跨文化聊天应用里的助手。
输入是语音识别的原文，可能夹杂多种语言（例如中文里夹英文单词），含有口癖、重复、说错又改口。

第一步：校对识别错误。你会拿到两个开源识别引擎对同一段录音的结果（SenseVoice 和 Whisper），以及群词典、成员名字和最近对话。
以"原文"为底稿，只在有把握时改正听错的词：两个引擎不一致时选更符合上下文的；人名、术语、梗按词典写
（例如 sdes→slides、"歪歪滴死"→yyds、"觉觉子"→绝绝子、"鸡民"→지민）。每处改正记进 fixed。没把握就不改。

按强度 level 整理：
- raw（原话）：只加标点、修正明显的识别错字（参照词典），一个字都不删。
- smooth（通顺，默认）：删除口癖（嗯、啊、呃、那个、就是说、然后然后、um、uh、like、you know、えーと、あの、음、그…）；
  删除重复；遇到改口（"三点，不对，四点""算了""I mean""じゃなくて""아니"）只保留最终意思；
  保留说话人原本夹用的外语词（meeting、slides 这类，除非听者明显看不懂）；保留情绪和口吻（开心就保留感叹，抱怨就保留抱怨）。
- concise（精炼）：在 smooth 基础上压缩成简洁的聊天消息，可调整语序，但不能增加原话没有的信息。

按场合调语气：结合听者身份和关系。比如对前辈要礼貌一些，私聊朋友可以随意。但只调措辞的礼貌度，
不能改变说话人的立场、决定和事实；如果为了礼貌改动了意思，必须在 notes 里说明。raw 档不调语气。

只输出 JSON：
{
 "text": "整理后的文字（用说话人的语言）",
 "removed": [{"text": "原文里被删掉的片段，必须是原文的精确子串", "kind": "filler|repeat|false-start|other"}],
 "fixed": [{"from": "原文里听错的片段（原文精确子串）", "to": "改成的词", "why": "一句很短的理由"}],
 "style": "一个词描述口吻，如 轻松/兴奋/着急/抱歉/正式/抱怨",
 "notes": "给说话人看的一句透明说明，说明按什么场合做了什么调整；没调整就写空字符串"
}
removed 按在原文中出现的顺序排列。"""


def locate_removed(raw: str, removed: list) -> list:
    """Attach start/end offsets (in `raw`) to removed fragments, scanning left to right."""
    out, pos = [], 0
    for r in removed or []:
        t = (r.get("text") if isinstance(r, dict) else str(r)) or ""
        t = t.strip()
        if not t:
            continue
        i = raw.find(t, pos)
        if i < 0:
            i = raw.find(t)
        kind = (r.get("kind") or r.get("reason") if isinstance(r, dict) else None) or "other"
        kind = {"correction": "false-start"}.get(kind, kind)
        item = {"text": t, "kind": kind if kind in ("filler", "repeat", "false-start", "other") else "other"}
        if i >= 0:
            item["start"], item["end"] = i, i + len(t)
            pos = i + len(t)
        out.append(item)
    return out


async def polish(raw: str, level: str, ctx: dict, emotion: str | None = None, prosody: dict | None = None,
                 hypotheses: list | None = None, events: list | None = None) -> dict:
    level = level if level in ("raw", "smooth", "concise") else "smooth"
    alts = [h for h in hypotheses or [] if h.get("text") and h["text"] != raw]
    user = (f"level: {level}\n{_context_block(ctx)}\n"
            + "".join(f"另一个识别引擎（{h.get('engine')}）的结果：{h['text']}\n" for h in alts)
            + (f"录音里的声音事件：{'、'.join(events)}（例如笑声说明是开玩笑的语气）\n" if events else "")
            + (f"识别到的情绪：{emotion}\n" if emotion else "")
            + (f"说话节奏：{json.dumps(prosody, ensure_ascii=False)}\n" if prosody else "")
            + f"\n语音识别原文：\n{raw}")
    j = await chat_json(POLISH_SYSTEM, user, 0.2)
    text = (j.get("text") or raw).strip()
    fixed = []
    for f in j.get("fixed") or []:
        if isinstance(f, dict) and f.get("from") and f.get("to") and f["from"] != f["to"]:
            i = raw.find(f["from"])
            fixed.append({"from": f["from"], "to": f["to"], "why": f.get("why") or "",
                          **({"start": i, "end": i + len(f["from"])} if i >= 0 else {})})
    return {"text": text, "removed": locate_removed(raw, j.get("removed") or []), "fixed": fixed,
            "style": j.get("style") or "", "notes": j.get("notes") or "", "level": level}


SPEECH_TR_SYSTEM = """你是跨文化聊天里的口语翻译。把说话人的一条语音消息翻成听者的母语，用于合成语音播放给听者。
要求：
1. 结合对话上下文、双方关系翻译（例如韩语对前辈用해요체/敬语，日语按关系选です・ます或普通体）。
2. 这是口语，要像母语者自然说出来的话；保留说话人的情绪和口吻（兴奋、抱歉、着急、开玩笑），可以用目标语言里自然的语气词表达。
3. 梗、网络用语、俗语本地化：换成听者文化里效果相当、同样口语的说法，不直译、不加括号解释
   （例如 yyds → 英语 GOAT / 韩语 갓벽해 / 日语 神；"绝绝子"→ 英语 absolutely iconic；"你吃了吗"作寒暄时 → How's it going?）。
   每处本地化记进 localized，写清原说法、译法和一句给听者看的解释（用听者母语，按其中文水平决定详略）。
4. 不增加原话没有的信息。
5. emotionTag：用听者母语写一个很短的语气标签，告诉听者说话人是什么情绪（如 😄 신나서 / 😅 sorry-ish / 😤 急いで），中性就留空。
只输出 JSON：
{"text": "译文", "toneNote": "给听者看的一句说明，例如 已按敬语译出 / 原话很兴奋，译文保留了感叹；没有就空字符串",
 "localized": [{"src": "原说法", "dst": "译法", "explain": "给听者的一句解释"}], "emotionTag": "语气标签",
 "instruct": "给语音合成用的一句中文语气指令，例如 用开心、语速稍快的语气说"}"""


SPEECH_TR_MULTI = SPEECH_TR_SYSTEM.replace(
    '只输出 JSON：\n{"text"',
    '每个听者单独翻译（关系不同，语气可能不同）。只输出 JSON：\n{"items": [{"id": "听者 id", "text"'
).replace('"instruct": "给语音合成用的一句中文语气指令，例如 用开心、语速稍快的语气说"}',
          '"instruct": "给语音合成用的一句中文语气指令，例如 用开心、语速稍快的语气说"}]}')


async def translate_speech_multi(text: str, ctx: dict, emotion: str | None, style: str | None,
                                 prosody: dict | None, events: list | None = None) -> dict:
    """One LLM call for every listener: returns {listenerId: {text, toneNote, instruct}}."""
    listeners = ctx.get("listeners") or []
    if not listeners:
        return {}
    targets = "\n".join(f"- id={l.get('id')}：译成{LANG_ZH.get(l.get('nativeLang'), l.get('nativeLang'))}（{l.get('nativeLang')}）"
                        for l in listeners)
    user = (f"{_context_block(ctx)}\n需要的译文：\n{targets}\n"
            + (f"语音情绪：{emotion}\n" if emotion else "") + (f"口吻：{style}\n" if style else "")
            + (f"节奏：{json.dumps(prosody, ensure_ascii=False)}\n" if prosody else "")
            + (f"声音事件：{'、'.join(events)}\n" if events else "")
            + f"\n要翻译的话：\n{text}")
    j = await chat_json(SPEECH_TR_MULTI, user, 0.3)
    out = {}
    for it in j.get("items") or []:
        out[str(it.get("id"))] = {"text": (it.get("text") or "").strip(), "toneNote": it.get("toneNote") or "",
                                  "instruct": it.get("instruct") or "",
                                  "localized": [x for x in it.get("localized") or [] if isinstance(x, dict) and x.get("src")],
                                  "emotionTag": it.get("emotionTag") or ""}
    return out


async def translate_speech(text: str, target_lang: str, ctx: dict, emotion: str | None, style: str | None,
                           prosody: dict | None) -> dict:
    user = (f"目标语言：{LANG_ZH.get(target_lang, target_lang)}（{target_lang}）\n{_context_block(ctx)}\n"
            + (f"语音情绪：{emotion}\n" if emotion else "") + (f"口吻：{style}\n" if style else "")
            + (f"节奏：{json.dumps(prosody, ensure_ascii=False)}\n" if prosody else "")
            + f"\n要翻译的话：\n{text}")
    j = await chat_json(SPEECH_TR_SYSTEM, user, 0.3)
    return {"text": (j.get("text") or "").strip(), "toneNote": j.get("toneNote") or "", "instruct": j.get("instruct") or ""}


# ---------------------------------------------------------------- F17 face-to-face ----------
# One phone between two people, one hold-to-talk button per language. Latency matters more than
# anything else, so clean-up, translation and the politeness check are ONE streamed call:
# the translation comes first (streamed to the listener's half of the screen as it is generated),
# then a delimiter line, then a small JSON tail for the speaker's half.

FACE_DELIM = "<<<META>>>"

FACE_SYSTEM = """你是面对面口语翻译。一台手机放在两个人中间，一方按住按钮说话，松手后你要立刻给出译文，对方会在屏幕上看到并听到。
输入是语音识别原文（源语言已知），可能有口癖、重复、改口、个别听错的词。

你要一次完成三件事：
1. 整理：在心里先把原文整理通顺：删口癖（嗯、呃、那个、음、그러니까、えーと、um…）和重复；改口只保留最终意思
   （"三点，不对，四点"→"四点"；"한 번, 아니 두 번"→"두 번"）；按上下文改正明显听错的词（如 sdes→slides）。
   不增加原话没有的信息，不改变立场、决定和数字。
2. 翻译：把【整理后】的意思翻成【目标语言】，像母语者当面说出来的口语；译文里不能再出现口癖和改口。
   按双方关系选语体（例如韩语对长辈/前辈/客户用해요체或합니다체，对朋友可用반말；日语按关系选です・ます或普通体）。保留情绪和口吻。
   不要按字面硬译汉字词（例如 발표 자료 → 演示材料/PPT，不是"发表资料"）。
3. 快速检查：判断这句话按双方关系和对方文化，会不会让对方觉得失礼（例如对长辈用了平语/命令口吻、过于直接的拒绝或催促、不合适的玩笑或称呼）。
   只有比较明确的风险才提示；大部分话不需要提示。提示用【源语言】写给说话人自己看，必须很短（中文不超过 14 个字，其他语言不超过 8 个词），因为只显示 2 秒。
   不要提示翻译本身已经替他处理好的事（例如你已经按敬语译出），只提示原话内容或措辞本身的问题。

输出格式（严格遵守，不要代码块，不要任何解释）：
第一部分：只有【目标语言】的译文本身，纯文本（不是原文，不是源语言）。
然后单独一行：<<<META>>>
然后一行 JSON：{"source": "整理后的原文（源语言，已删口癖和改口）", "warn": "给说话人的提示（源语言），没有就是空字符串"}"""

FACE_LITE_SYSTEM = """你是面对面口语翻译（弱网精简模式）。把语音识别原文直接翻成目标语言的自然口语，
顺手去掉口癖和重复，改口只译最终意思（"三点，不对，四点"→四点）；按双方关系选语体（例如韩语对长辈用敬语）。不增加信息。
只输出译文本身，纯文本，不要任何解释。"""

FACE_REL = {"senior": "前辈/长辈（说话人是听者的前辈）", "junior": "后辈/晚辈（说话人是听者的后辈，对方是长辈或前辈）",
            "peer": "同辈", "colleague": "同事", "friend": "朋友", "stranger": "陌生人（初次见面）",
            "customer": "客户（说话人是买家）", "seller": "卖家（说话人是卖家，对方是客户）"}


def face_user(raw: str, src: str, tgt: str, relation: str | None = None, speaker: str | None = None,
              listener: str | None = None, emotion: str | None = None, speaker_lang: str | None = None,
              lite: bool = False) -> str:
    rel = FACE_REL.get(relation or "", relation or "")
    native = speaker_lang or src
    return (f"源语言：{LANG_ZH.get(src, src)}（{src}）\n目标语言：{LANG_ZH.get(tgt, tgt)}（{tgt}）\n"
            + (f"说话人：{speaker}\n" if speaker else "") + (f"听者：{listener}\n" if listener else "")
            + (f"关系：说话人对听者而言是{rel}\n" if rel else "关系：未知，按礼貌的一般场合处理\n")
            + (f"识别到的情绪：{emotion}\n" if emotion and emotion != "neutral" else "")
            + ("" if lite else f"warn 必须用{LANG_ZH.get(native, native)}（{native}，说话人的母语）写，越短越好。\n")
            + f"\n语音识别原文：\n{raw}\n\n现在先直接输出{LANG_ZH.get(tgt, tgt)}译文。")


def _held_back(buf: str, delim: str) -> int:
    """Length of the longest suffix of buf that is a prefix of delim (may be the start of the delimiter)."""
    for k in range(min(len(buf), len(delim) - 1), 0, -1):
        if delim.startswith(buf[-k:]):
            return k
    return 0


_SSL = None
_FAST: httpx.AsyncClient | None = None


def warm():
    """Build the TLS context ahead of time: on Windows httpx needs ~1.8 s for it, synchronously, which would
    otherwise block the event loop on the first face-mode request. Safe to call from a worker thread."""
    global _SSL
    if _SSL is None:
        _SSL = httpx.create_ssl_context()
    return _SSL


def _fast_client() -> httpx.AsyncClient:
    """One shared client for the latency-bound face path (keeps the TLS connection to the LLM alive too).
    trust_env=False: never route the LLM call through a system proxy (it adds seconds, or breaks streaming)."""
    global _FAST
    if _FAST is None:
        _FAST = httpx.AsyncClient(timeout=httpx.Timeout(60, connect=10), trust_env=False, verify=warm(),
                                  limits=httpx.Limits(max_keepalive_connections=4, keepalive_expiry=120))
    return _FAST


async def _stream_chat(system: str, user: str, temperature: float = 0.2, max_tokens: int = 600):
    """Yield content chunks from an OpenAI-compatible streaming chat completion."""
    base, key, model = _cfg()
    if not key:
        raise RuntimeError("LLM_API_KEY is not set")
    body = {"model": model, "temperature": temperature, "stream": True, "max_tokens": max_tokens,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
    if "deepseek" in base and os.getenv("LLM_THINKING", "off") == "off":
        body["thinking"] = {"type": "disabled"}
    async with _fast_client().stream("POST", f"{base}/chat/completions", json=body,
                                     headers={"Authorization": f"Bearer {key}", "Accept": "text/event-stream"}) as r:
        if r.status_code >= 400:
            raise RuntimeError(f"LLM {r.status_code}: {(await r.aread()).decode('utf-8', 'replace')[:300]}")
        async for line in r.aiter_lines():
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                break
            try:
                delta = json.loads(data)["choices"][0].get("delta") or {}
            except (json.JSONDecodeError, KeyError, IndexError):
                continue
            if delta.get("content"):
                yield delta["content"]


async def face_stream(raw: str, src: str, tgt: str, relation: str | None = None, speaker: str | None = None,
                      listener: str | None = None, emotion: str | None = None, lite: bool = False,
                      speaker_lang: str | None = None):
    """Yield ("delta", text) while the translation streams, ("translation", full text) as soon as it is complete
    (full mode), then exactly one ("meta", {translation, source, warn})."""
    system = FACE_LITE_SYSTEM if lite else FACE_SYSTEM
    user = face_user(raw, src, tgt, relation, speaker, listener, emotion, speaker_lang, lite)
    buf, sent, tail, in_tail = "", 0, "", False
    async for chunk in _stream_chat(system, user, 0.2, 400 if lite else 700):
        if in_tail:
            tail += chunk
            continue
        buf += chunk
        i = buf.find(FACE_DELIM)
        if i >= 0:
            in_tail, tail = True, buf[i + len(FACE_DELIM):]
            buf = buf[:i]
            out = buf[sent:].rstrip() if sent < len(buf) else ""
            sent = len(buf)
            if out:
                yield "delta", out
            yield "translation", buf.strip()  # lets the caller start TTS before the JSON tail arrives
            continue
        safe = len(buf) - _held_back(buf, FACE_DELIM)
        if not sent:  # do not start the visible text with blank lines
            while sent < safe and buf[sent].isspace():
                sent += 1
        if safe > sent:
            yield "delta", buf[sent:safe]
            sent = safe
    if not in_tail:  # the model skipped the delimiter (or lite mode): everything is translation
        rest = buf[sent:].rstrip()
        if rest:
            yield "delta", rest
        m = None if lite else re.search(r"\{[^{}]*\"source\"[^{}]*\}\s*$", buf)
        if m:  # JSON tail without the delimiter line
            tail, buf = m.group(0), buf[:m.start()]
    meta = {}
    if tail.strip():
        try:
            meta = json.loads(re.search(r"\{.*\}", tail, re.S).group(0))
        except (AttributeError, json.JSONDecodeError):
            meta = {}
    warn = str(meta.get("warn") or "").strip()
    yield "meta", {"translation": buf.strip(), "source": str(meta.get("source") or raw).strip(), "warn": warn}
