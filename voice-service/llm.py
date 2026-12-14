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
