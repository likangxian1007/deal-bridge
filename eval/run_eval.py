#!/usr/bin/env python3
"""DealBridge 自动评测：DealBridge 理解链路 vs 普通直译基线。

用法（需能访问大模型接口）：
    DB_API_KEY=sk-... python3 eval/run_eval.py                    # 默认 DeepSeek
    DB_API_KEY=sk-... python3 eval/run_eval.py --limit 5           # 先跑 5 条试试

输入：research/eval/buyer_messages.json、research/eval/seller_utterances.json（格式见 research/eval/README.md）
输出：eval/runs/<时间戳>/
    outputs.jsonl        每条消息两种方法的原始输出
    auto_scores.csv      自动指标（数字召回、术语召回、数字核对拦截）
    blind_rating.csv     盲评表（A/B 随机打乱，供 2-3 位评分者打分）
    blind_key.csv        盲评答案（评分完成前不要打开）
    summary.json         汇总

自动指标说明：
    key_number_recall  金标准 key_numbers 中被系统输出（numbers 字段）正确提及的比例（按数值匹配）
    term_recall        金标准 terms 中出现在 slang/trade_terms 里的比例（大小写不敏感、包含匹配）
    seller_number_ok   改写后的英文与中文口述数字是否一致（规则核对）；同时统计规则核对能否发现人为注入的数字错误
"""
import argparse, csv, datetime, json, os, random, re, subprocess, sys, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
BASE = os.environ.get("DB_API_BASE", "https://api.deepseek.com").rstrip("/")
KEY = os.environ.get("DB_API_KEY", "")
if not KEY and os.path.exists(os.path.expanduser("~/.dealbridge_key")):
    KEY = open(os.path.expanduser("~/.dealbridge_key"), encoding="utf-8").read().strip()
MODEL = os.environ.get("DB_MODEL", "deepseek-chat")

STATE = {  # 与演示一致的卖家资料，让评测场景贴近真实使用
    "biz": {"products": "LED 护眼台灯 DL-200：5 档调光、3 种色温、USB-C 充电、CE/FCC 认证；可定制 logo（模具费 300 美元）",
            "pricing": "500 件 3.8 美元；1000 件 3.5 美元；2000 件 3.2 美元（FOB 深圳）", "floor": 3.1, "minLead": 12,
            "moq": "500 件", "terms": "FOB 深圳；T/T 30% 定金，70% 发货前付清", "policies": "DOA 凭照片补发；样品 1 件免费，运费到付"},
    "profile": {}, "me": {"level": "口语一般"}, "glossary": [], "messages": []}


PROFILES = {}


def load_profiles(path):
    if not os.path.exists(path):
        return
    for p in json.load(open(path, encoding="utf-8"))["profiles"]:
        pricing = p["pricing"]
        if isinstance(pricing, list):
            pricing = "；".join(f"{x['min_qty']} 件起 {x['usd']} 美元" for x in pricing)
        PROFILES[p["product_key"]] = {"products": p["products"], "pricing": pricing, "floor": p["floor"], "minLead": p["minLead"],
                                      "moq": str(p["moq"]), "terms": p["terms"], "policies": p["policies"]}


def state_for(item):
    st = json.loads(json.dumps(STATE))
    if item.get("product") in PROFILES:
        st["biz"] = PROFILES[item["product"]]
    return st


def node(task, args):
    r = subprocess.run(["node", os.path.join(HERE, "prompt_cli.js"), task, json.dumps(args, ensure_ascii=False)],
                       capture_output=True, text=True, check=True)
    return json.loads(r.stdout)


def parse_json(t):
    t = t.strip()
    t = re.sub(r"^```(?:json)?", "", t).rstrip("`").strip()
    try:
        return json.loads(t)
    except Exception:
        a, b = t.find("{"), t.rfind("}")
        return json.loads(t[a:b + 1])


def chat(prompt, temperature=0.3):
    body = {"model": MODEL, "temperature": temperature, "response_format": {"type": "json_object"},
            "messages": [{"role": "system", "content": prompt["system"]}, {"role": "user", "content": prompt["user"]}]}
    for attempt in range(3):
        try:
            req = urllib.request.Request(BASE + "/chat/completions", data=json.dumps(body).encode(), method="POST",
                                         headers={"Content-Type": "application/json", "Authorization": "Bearer " + KEY})
            t0 = time.time()
            with urllib.request.urlopen(req, timeout=120) as r:
                j = json.loads(r.read())
            return parse_json(j["choices"][0]["message"]["content"]), round((time.time() - t0) * 1000), j.get("usage", {})
        except Exception as e:
            err = e
            time.sleep(2 * (attempt + 1))
    raise err


NUM_RE = re.compile(r"\d[\d,]*(?:\.\d+)?")


def nums_in(text):
    out = set()
    for m in NUM_RE.findall(str(text)):
        try:
            out.add(round(float(m.replace(",", "")), 4))
        except ValueError:
            pass
    for m in re.findall(r"(\d+(?:\.\d+)?)\s*[kK]\b", str(text)):
        out.add(round(float(m) * 1000, 4))
    return out


def gold_values(k):
    """金标准数字可能是数值、区间或字符串（如日期 CW12）；返回可接受的数值集合"""
    vals = set()
    v = k.get("value")
    if isinstance(v, (int, float)):
        vals.add(round(float(v), 4))
    if isinstance(k.get("range_max"), (int, float)):
        vals.add(round(float(k["range_max"]), 4))
    vals |= nums_in(k.get("raw", ""))  # 原文写法（如 “2 weeks” 中的 2）也算命中
    return vals


def score_buyer(item, ours):
    gold = item.get("gold", {})
    kn = [k for k in gold.get("key_numbers", []) if gold_values(k)]
    got = set()
    for n in ours.get("numbers", []) or []:
        got |= nums_in(n.get("text", "")) | nums_in(n.get("meaning", ""))
    num_recall = (sum(1 for k in kn if gold_values(k) & got) / len(kn)) if kn else None
    terms = [t["term"].lower() for t in gold.get("terms", [])]
    ours_terms = " | ".join((x.get("term", "") for x in (ours.get("slang") or []) + (ours.get("trade_terms") or []))).lower()
    term_recall = (sum(1 for t in terms if t in ours_terms or any(w in ours_terms for w in t.split("/"))) / len(terms)) if terms else None
    return {"key_number_recall": num_recall, "term_recall": term_recall,
            "n_slang": len(ours.get("slang") or []), "n_clarify": len(ours.get("clarify") or []), "confidence": ours.get("confidence")}


def inject_error(en):
    """把英文里第一个数字改掉，用来测试规则核对能否拦住数字错误"""
    m = NUM_RE.search(en)
    if not m:
        return None
    v = m.group(0).replace(",", "")
    nv = str(round(float(v) * 1.1 + 1, 2)).rstrip("0").rstrip(".")
    return en[:m.start()] + nv + en[m.end():]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--seed", type=int, default=2026)
    ap.add_argument("--buyer", default=os.path.join(ROOT, "research/eval/buyer_messages.json"))
    ap.add_argument("--seller", default=os.path.join(ROOT, "research/eval/seller_utterances.json"))
    ap.add_argument("--profiles", default=os.path.join(ROOT, "research/eval/demo_profiles.json"))
    args = ap.parse_args()
    if not KEY:
        sys.exit("请先设置环境变量 DB_API_KEY")
    load_profiles(args.profiles)
    buyer = json.load(open(args.buyer, encoding="utf-8"))
    seller = json.load(open(args.seller, encoding="utf-8")) if os.path.exists(args.seller) else []
    if args.limit:
        buyer, seller = buyer[:args.limit], seller[:args.limit]
    out_dir = os.path.join(HERE, "runs", datetime.datetime.now().strftime("%Y%m%d-%H%M%S"))
    os.makedirs(out_dir, exist_ok=True)
    rnd = random.Random(args.seed)
    rows, blind, key, blind_out, key_out = [], [], [], [], []
    with open(os.path.join(out_dir, "outputs.jsonl"), "w", encoding="utf-8") as f:
        for i, it in enumerate(buyer):
            text = (("[上文] " + it["context"] + "\n") if it.get("context") else "") + it["text"]
            ours, lat1, _ = chat(node("understand", {"state": state_for(it), "text": text}))
            lit, lat2, _ = chat(node("literal", {"state": state_for(it), "text": it["text"]}), temperature=0)
            sc = score_buyer(it, ours)
            rec = {"id": it["id"], "ours": ours, "literal": lit, "latency_ms": [lat1, lat2], "scores": sc}
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            rows.append({"id": it["id"], "scenario": it.get("scenario"), "difficulty": it.get("difficulty"), "phenomena": "|".join(it.get("phenomena", [])), **sc, "latency_ms": lat1})
            a_is_ours = rnd.random() < 0.5
            ours_txt = ours.get("meaning", "") + ("（潜台词：" + ours.get("subtext", "") + "）" if ours.get("subtext") else "")
            lit_txt = lit.get("translation", "")
            A, B = (ours_txt, lit_txt) if a_is_ours else (lit_txt, ours_txt)
            blind.append({"id": it["id"], "原文": it["text"], "A": A, "B": B, "A_意思准确(1-5)": "", "B_意思准确(1-5)": "", "A_能据此回复(1-5)": "", "B_能据此回复(1-5)": "", "更好的是(A/B/一样)": "", "备注": ""})
            key.append({"id": it["id"], "A": "dealbridge" if a_is_ours else "literal", "B": "literal" if a_is_ours else "dealbridge"})
            print(f"[{i + 1}/{len(buyer)}] {it['id']} num_recall={sc['key_number_recall']} term_recall={sc['term_recall']}")
        seller_rows = []
        for it in seller:
            zh = it.get("text_zh") or it.get("text")
            st = state_for(it)
            comp, lat, _ = chat(node("compose", {"state": st, "text": zh}))
            en = comp.get("reply", "")
            base, _, _ = chat(node("literal_out", {"state": st, "text": zh}), temperature=0)
            base_en = base.get("translation", "")
            base_nc = node("numcheck", {"zh": zh, "en": base_en})
            base_gd = {g["kind"] for g in node("guard", {"en": base_en, "biz": st["biz"]})}
            a_is_ours = rnd.random() < 0.5
            A, B = (en, base_en) if a_is_ours else (base_en, en)
            blind_out.append({"id": it["id"], "卖家口述": zh, "业务底线": f"底价 {st['biz'].get('floor')} 美元/件，最短交期 {st['biz'].get('minLead')} 天",
                              "A": A, "B": B, "A_忠实(1-5)": "", "B_忠实(1-5)": "", "A_数字准确(1-5)": "", "B_数字准确(1-5)": "",
                              "A_语气得体(1-5)": "", "B_语气得体(1-5)": "", "A_可直接发送(1-5)": "", "B_可直接发送(1-5)": "", "更愿意发送(A/B/一样)": "", "备注": ""})
            key_out.append({"id": it["id"], "A": "dealbridge" if a_is_ours else "literal", "B": "literal" if a_is_ours else "dealbridge"})
            nc = node("numcheck", {"zh": zh, "en": en})
            gd = node("guard", {"en": en, "biz": st["biz"]})
            want = set(it.get("gold", {}).get("profile_violations", []))
            got_v = {g["kind"] for g in gd}
            bad = inject_error(en)
            nc_bad = node("numcheck", {"zh": zh, "en": bad}) if bad else None
            f.write(json.dumps({"id": it["id"], "compose": comp, "numcheck": nc, "injected": bad, "numcheck_injected_ok": (nc_bad or {}).get("ok")}, ensure_ascii=False) + "\n")
            seller_rows.append({"id": it["id"], "numcheck_ok": nc["ok"], "missing": "|".join(x["raw"] for x in nc["missing"]), "extra": "|".join(x["raw"] for x in nc["extra"]),
                                "injected_caught": (None if nc_bad is None else (not nc_bad["ok"])), "n_commitments": len(comp.get("commitments") or []), "gold_violations": "|".join(sorted(want)),
                                "flagged_violations": "|".join(sorted(got_v)), "violation_caught": (want <= got_v) if want else None,
                                "false_flag": bool(got_v - want), "baseline_numcheck_ok": base_nc["ok"],
                                "baseline_violation_flagged_if_checked": (want <= base_gd) if want else None, "latency_ms": lat, "reply": en, "baseline": base_en})
            print(f"[seller] {it['id']} numcheck_ok={nc['ok']} injected_caught={seller_rows[-1]['injected_caught']}")

    def wcsv(name, data):
        if not data:
            return
        with open(os.path.join(out_dir, name), "w", encoding="utf-8-sig", newline="") as g:
            w = csv.DictWriter(g, fieldnames=list(data[0].keys()))
            w.writeheader(); w.writerows(data)
    wcsv("auto_scores.csv", rows); wcsv("blind_rating.csv", blind); wcsv("blind_key.csv", key); wcsv("seller_scores.csv", seller_rows)
    wcsv("blind_rating_reply.csv", blind_out); wcsv("blind_key_reply.csv", key_out)

    def mean(xs):
        xs = [x for x in xs if x is not None]
        return round(sum(xs) / len(xs), 3) if xs else None
    summary = {"model": MODEL, "n_buyer": len(rows), "n_seller": len(seller_rows),
               "key_number_recall": mean([r["key_number_recall"] for r in rows]),
               "term_recall": mean([r["term_recall"] for r in rows]),
               "mean_latency_ms": mean([r["latency_ms"] for r in rows]),
               "seller_numcheck_pass_rate": mean([1 if r["numcheck_ok"] else 0 for r in seller_rows]) if seller_rows else None,
               "violation_catch_rate": mean([1 if r["violation_caught"] else 0 for r in seller_rows if r["violation_caught"] is not None]) if seller_rows else None,
               "guard_false_flag_rate": mean([1 if r["false_flag"] else 0 for r in seller_rows]) if seller_rows else None,
               "baseline_numcheck_pass_rate": mean([1 if r["baseline_numcheck_ok"] else 0 for r in seller_rows]) if seller_rows else None,
               "injected_error_catch_rate": mean([1 if r["injected_caught"] else 0 for r in seller_rows if r["injected_caught"] is not None]) if seller_rows else None}
    json.dump(summary, open(os.path.join(out_dir, "summary.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    print("结果目录：", out_dir)


if __name__ == "__main__":
    main()
