#!/usr/bin/env python3
"""不调用大模型的规则评测：中文口述里的数字能否被 numcheck 正确抽取。
用法：python3 eval/offline_rules.py [seller_utterances.json]
输出每条的金标准数字、抽取结果与召回/精确率，便于在报告中说明规则的覆盖范围与盲点。"""
import json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
STRICT = "--strict" in sys.argv
sys.argv = [a for a in sys.argv if a != "--strict"]
path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(HERE), "research/eval/seller_utterances.json")
items = json.load(open(path, encoding="utf-8"))
tp = fp = fn = 0
rows = []
for it in items:
    zh = it.get("text_zh") or it.get("text")
    got = json.loads(subprocess.run(["node", os.path.join(HERE, "prompt_cli.js"), "extract_zh", json.dumps({"zh": zh}, ensure_ascii=False)], capture_output=True, text=True, check=True).stdout)
    got_v = {round(float(x["value"]), 4) for x in got}
    weak_v = {round(float(x["value"]), 4) for x in got if x.get("weak")}
    alt_v = {round(float(a), 4) for x in got for a in x.get("alts", [])}
    gold_v = set()
    flat_extra = set()
    for k in it["gold"]["key_numbers"]:
        if k.get("derived"):
            continue  # 由折扣等推算出的数字，口述里并未出现，规则抽取不计分
        if isinstance(k["value"], (int, float)):
            v = float(k["value"])
            # 金标准把“周”归一为天；口述里说“两周”时规则抽到的是 2，二者都算对
            alt = {round(v, 4)}
            if isinstance(k.get("range_max"), (int, float)):
                flat_extra.add(round(float(k["range_max"]), 4))
            if k.get("unit") == "days" and v % 7 == 0:
                alt.add(round(v / 7, 4))
            gold_v.add(frozenset(alt))
    hit = sum(1 for g in gold_v if g & (got_v | alt_v))
    flat = (set().union(*gold_v) if gold_v else set()) | flat_extra
    # 约定：N% of price 与 (100-N)% off 等价
    flat |= {round(100 - v, 4) for v in flat if 0 < v < 100}
    # 金标准里以字符串记录的日期（如 “CW12”“一月十号”）不计分，其中的数字不算误报
    import re as _re
    for k in it["gold"]["key_numbers"]:
        if not isinstance(k["value"], (int, float)):
            flat |= {float(x) for x in _re.findall(r"\d+(?:\.\d+)?", str(k.get("value")) + " " + str(k.get("raw", "")))}
            flat |= {float(json.loads(subprocess.run(["node", os.path.join(HERE, "prompt_cli.js"), "extract_zh", json.dumps({"zh": k.get("raw", "")}, ensure_ascii=False)], capture_output=True, text=True).stdout or "[]")[i]["value"]) for i in range(len(json.loads(subprocess.run(["node", os.path.join(HERE, "prompt_cli.js"), "extract_zh", json.dumps({"zh": k.get("raw", "")}, ensure_ascii=False)], capture_output=True, text=True).stdout or "[]")))}
    # “一个/一件”这类弱数字按设计是可选的：命中金标准算对，未命中不算误报（--strict 时计入误报）
    extra = {v for v in got_v if v not in flat and (STRICT or v not in weak_v)}
    tp += hit; fn += len(gold_v) - hit; fp += len(extra)
    rows.append((it["id"], zh, sorted(flat), sorted(got_v), hit == len(gold_v) and not extra))
for r in rows:
    print(("✓" if r[4] else "✗"), r[0], r[1], "| gold", r[2], "| got", r[3])
P = tp / (tp + fp) if tp + fp else 0
R = tp / (tp + fn) if tp + fn else 0
print(f"\n数字抽取：精确率 {P:.3f}，召回率 {R:.3f}，F1 {2 * P * R / (P + R) if P + R else 0:.3f}（共 {len(items)} 条口述，{tp + fn} 个金标准数字）")
print(f"整条完全正确：{sum(r[4] for r in rows)}/{len(rows)}")
