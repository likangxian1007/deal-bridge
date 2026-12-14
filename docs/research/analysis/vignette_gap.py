#!/usr/bin/env python3
"""情境题“意图-理解”差距分析 + 问卷描述统计。

用法：
    python vignette_gap.py speaker.csv receiver.csv [--out 输出目录]

输入是两份问卷导出的 CSV，列名按 ../templates/survey_codebook.csv 命名
（UTF-8 或 UTF-8 BOM 均可）。只依赖 Python 3.8+ 标准库。

输出：
    - 终端打印一份 Markdown 报告，可以直接贴进 results-template.md 第 4、5 节；
    - 指定 --out 时另存 report.md、vignette_gap.csv、pair_gap.csv、items.csv。

指标定义（与 results-template.md 一致）：
    说话方意图   说话方回答中出现最多的 A–D 选项（并列时都算）。
    一致率       接收方选中说话方意图的比例（分母含选 E 和 X 的人）。
    不确定率     接收方选 E（不确定）或 X（看不懂）的比例。
    自信误读率   接收方选了意图以外的 A–D 选项，且把握 >= 4 的比例。这是最危险的情况：理解错了而且不自知。
    语气落差     接收方感受到的语气均值 − 说话方想要的语气均值；负数表示接收方觉得更冷、更不客气。
"""
import argparse
import csv
import os
import statistics
import sys
from collections import Counter, defaultdict

# 情境题登记：编号 -> (说话方优先使用的母语, 接收方基线母语)。None 表示不限。
# 新增题目时在这里登记，见 ../vignettes.md 末尾。
VIGNETTES = {
    "V1": ("zh", "zh"),
    "V2": ("zh", "zh"),
    "V3": ("zh", "zh"),
    "V4": (None, "ko"),
    "V5": ("zh", "zh"),
    "V6": ("zh", "zh"),
    "V7": (None, None),
    "V8": ("en", "en"),
    "V9": ("en", "en"),
    "V10": ("zh", "zh"),
    "V11": ("zh", "zh"),
}
MEANINGS = ["A", "B", "C", "D"]
MIN_NATIVE_SPEAKERS = 3

HERE = os.path.dirname(os.path.abspath(__file__))
CODEBOOK = os.path.join(HERE, "..", "templates", "survey_codebook.csv")


def read_csv(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return [{k.strip(): (v or "").strip() for k, v in row.items() if k} for row in csv.DictReader(f)]


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def mean(xs):
    xs = [x for x in xs if x is not None]
    return statistics.mean(xs) if xs else None


def fmt(x, pct=False, signed=False):
    if x is None:
        return "—"
    if pct:
        return f"{x * 100:.0f}%"
    return f"{x:+.2f}" if signed else f"{x:.2f}"


def consented(rows):
    return [r for r in rows if r.get("consent", "1") not in ("0", "不同意")]


def pair_parts(code):
    """'P03-A' -> ('P03', 'A')；没有字母时返回 (code, '')。"""
    code = code.strip().upper()
    if not code:
        return None, None
    if "-" in code:
        key, who = code.rsplit("-", 1)
        return key, who
    return code, ""


def analyse_vignette(v, speakers, receivers):
    sp_lang, base_lang = VIGNETTES[v]
    col_m, col_t = f"{v}_mean", f"{v}_tone"
    sp = [r for r in speakers if r.get(col_m, "").upper() in MEANINGS + ["E"]]
    if not sp and not any(r.get(col_m) for r in receivers):
        return None
    speaker_basis = "全部说话方"
    if sp_lang:
        natives = [r for r in sp if r.get("bg_native_lang") == sp_lang]
        if len(natives) >= MIN_NATIVE_SPEAKERS:
            sp, speaker_basis = natives, f"{sp_lang} 母语说话方"
        else:
            speaker_basis = f"全部说话方（{sp_lang} 母语者不足 {MIN_NATIVE_SPEAKERS} 人）"
    dist = Counter(r[col_m].upper() for r in sp)
    top = max((dist[m] for m in MEANINGS), default=0)
    intent = [m for m in MEANINGS if top and dist[m] == top]
    sp_tone = mean(num(r.get(col_t)) for r in sp)

    groups = defaultdict(list)
    for r in receivers:
        if not r.get(col_m):
            continue
        lang = r.get("bg_native_lang") or "unknown"
        if base_lang:
            groups[f"{base_lang} 母语（基线）" if lang == base_lang else f"非 {base_lang} 母语"].append(r)
        else:
            groups[f"{lang} 母语"].append(r)

    out = []
    for g in sorted(groups):
        rs = groups[g]
        ans = [r[col_m].upper() for r in rs]
        n = len(rs)
        match = sum(a in intent for a in ans) / n if intent else None
        unsure = sum(a in ("E", "X") for a in ans) / n
        conf_mis = sum(
            1 for r in rs
            if r[col_m].upper() in MEANINGS and r[col_m].upper() not in intent and (num(r.get(f"{v}_conf")) or 0) >= 4
        ) / n if intent else None
        rt = mean(num(r.get(col_t)) for r in rs)
        via_mt = [r for r in rs if r.get(f"{v}_via") in ("2", "3")]
        out.append({
            "vignette": v,
            "speaker_basis": speaker_basis,
            "speaker_n": len(sp),
            "speaker_intent": "/".join(intent) or "—",
            "speaker_dist": " ".join(f"{k}:{dist[k]}" for k in MEANINGS + ["E"] if dist[k]),
            "speaker_tone": sp_tone,
            "receiver_group": g,
            "receiver_n": n,
            "receiver_dist": " ".join(f"{k}:{c}" for k, c in sorted(Counter(ans).items())),
            "match_rate": match,
            "unsure_rate": unsure,
            "confident_misread_rate": conf_mis,
            "receiver_tone": rt,
            "tone_gap": (rt - sp_tone) if rt is not None and sp_tone is not None else None,
            "receiver_conf": mean(num(r.get(f"{v}_conf")) for r in rs),
            "via_translation_rate": len(via_mt) / n,
        })
    return out


def pair_gaps(speakers, receivers):
    """同一配对码下，A 作为说话方、B 作为接收方（及反过来）逐题比较。"""
    rows = []
    by_pair_sp, by_pair_rc = defaultdict(list), defaultdict(list)
    for r in speakers:
        k, who = pair_parts(r.get("pair_code", ""))
        if k:
            by_pair_sp[k].append((who, r))
    for r in receivers:
        k, who = pair_parts(r.get("pair_code", ""))
        if k:
            by_pair_rc[k].append((who, r))
    for k in sorted(set(by_pair_sp) & set(by_pair_rc)):
        for sw, s in by_pair_sp[k]:
            for rw, rc in by_pair_rc[k]:
                if sw and rw and sw == rw:
                    continue  # 同一个人，不比较
                for v in VIGNETTES:
                    a, b = s.get(f"{v}_mean", "").upper(), rc.get(f"{v}_mean", "").upper()
                    if a in MEANINGS + ["E"] and b:
                        st, rt = num(s.get(f"{v}_tone")), num(rc.get(f"{v}_tone"))
                        rows.append({
                            "pair": k, "speaker": sw or "?", "receiver": rw or "?", "vignette": v,
                            "speaker_meaning": a, "receiver_meaning": b, "same": int(a == b),
                            "tone_gap": (rt - st) if st is not None and rt is not None else None,
                        })
    return rows


def describe_items(speakers, receivers):
    if not os.path.exists(CODEBOOK):
        return []
    out = []
    for c in read_csv(CODEBOOK):
        var, survey, typ = c["variable"], c["survey"], c["type"]
        if var.startswith("V") or typ in ("id", "text"):
            continue
        sources = {"SP": [("说话方", speakers)], "RC": [("接收方", receivers)],
                   "both": [("说话方", speakers), ("接收方", receivers)]}.get(survey, [])
        for label, rows in sources:
            vals = [r.get(var, "") for r in rows if r.get(var, "") != ""]
            if not vals:
                continue
            row = {"variable": var, "item": c["item"], "question": c["question"], "requirement": c["requirement"],
                   "respondents": label, "n": len(vals), "mean": None, "sd": None, "top2": None, "distribution": ""}
            nums = [num(x) for x in vals]
            if typ == "1–5" and all(x is not None for x in nums):
                row["mean"] = statistics.mean(nums)
                row["sd"] = statistics.stdev(nums) if len(nums) > 1 else 0.0
                row["top2"] = sum(x >= 4 for x in nums) / len(nums)
            elif typ == "multi":
                row["mean"] = sum(x == 1 for x in nums) / len(nums)  # 选择率
            cnt = Counter(vals)
            row["distribution"] = " ".join(f"{k}:{cnt[k]}" for k in sorted(cnt))
            out.append(row)
    return out


def md_table(headers, rows):
    lines = ["| " + " | ".join(headers) + " |", "| " + " | ".join("---" for _ in headers) + " |"]
    lines += ["| " + " | ".join(str(x) for x in r) + " |" for r in rows]
    return "\n".join(lines)


def write_csv(path, rows):
    if not rows:
        return
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("speaker_csv")
    ap.add_argument("receiver_csv")
    ap.add_argument("--out", help="输出目录")
    a = ap.parse_args()

    speakers = consented(read_csv(a.speaker_csv))
    receivers = consented(read_csv(a.receiver_csv))

    gap = []
    for v in VIGNETTES:
        r = analyse_vignette(v, speakers, receivers)
        if r:
            gap += r
    pairs = pair_gaps(speakers, receivers)
    items = describe_items(speakers, receivers)

    rep = [f"# 情境题差距与问卷描述统计\n\n说话方答卷 {len(speakers)} 份，接收方答卷 {len(receivers)} 份（已排除不同意者）。\n"]
    rep.append("## 情境题：说话方意图 vs 接收方理解\n")
    rep.append(md_table(
        ["题", "说话方依据", "说话方 n", "意图", "接收方组", "接收方 n", "一致率", "不确定率", "自信误读率",
         "语气落差", "靠翻译比例"],
        [[g["vignette"], g["speaker_basis"], g["speaker_n"], g["speaker_intent"], g["receiver_group"], g["receiver_n"],
          fmt(g["match_rate"], pct=True), fmt(g["unsure_rate"], pct=True), fmt(g["confident_misread_rate"], pct=True),
          fmt(g["tone_gap"], signed=True), fmt(g["via_translation_rate"], pct=True)] for g in gap]))
    rep.append("\n选项分布：\n")
    rep.append(md_table(["题", "接收方组", "说话方分布", "接收方分布"],
                        [[g["vignette"], g["receiver_group"], g["speaker_dist"], g["receiver_dist"]] for g in gap]))
    if pairs:
        rep.append("\n## 配对样本（同一配对码）\n")
        by_v = defaultdict(list)
        for p in pairs:
            by_v[p["vignette"]].append(p)
        rep.append(md_table(["题", "比较次数", "意思一致率", "平均语气落差"], [
            [v, len(ps), fmt(sum(p["same"] for p in ps) / len(ps), pct=True),
             fmt(mean(p["tone_gap"] for p in ps), signed=True)] for v, ps in ((v, by_v[v]) for v in VIGNETTES if v in by_v)]))
    if items:
        rep.append("\n## 各题描述统计\n\n量表题给均值、标准差和 4–5 分占比；多选题的“均值”是选择率；其余给频数分布。\n")
        rep.append(md_table(["题号", "变量", "需求", "回答者", "n", "均值", "标准差", "4–5 分占比", "分布"], [
            [i["item"], i["variable"], i["requirement"] or "", i["respondents"], i["n"], fmt(i["mean"]), fmt(i["sd"]),
             fmt(i["top2"], pct=True), i["distribution"]] for i in items]))
    report = "\n".join(rep) + "\n"
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # Windows 控制台默认 GBK；中文仍乱码时请看 --out 里的 report.md
    sys.stdout.write(report)

    if a.out:
        os.makedirs(a.out, exist_ok=True)
        with open(os.path.join(a.out, "report.md"), "w", encoding="utf-8") as f:
            f.write(report)
        write_csv(os.path.join(a.out, "vignette_gap.csv"), gap)
        write_csv(os.path.join(a.out, "pair_gap.csv"), pairs)
        write_csv(os.path.join(a.out, "items.csv"), items)


if __name__ == "__main__":
    main()
