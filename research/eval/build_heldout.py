"""Held-out seller utterances (research/eval/heldout_seller_utterances.json).

Written AFTER the prototype's number extractor was tuned on seller_utterances.json,
to serve as an unseen test set. Synthetic, no real data. Not included in data.js on purpose.
Run: python3 research/eval/build_heldout.py
"""
import json, pathlib
OUT = pathlib.Path(__file__).parent
LAMP, BOTTLE = "led_desk_lamp_DL-200", "silicone_collapsible_water_bottle"


def N(t, v, unit, raw, **kw):
    d = {"type": t, "value": v, "unit": unit, "raw": raw}; d.update(kw); return d


def U(i, product, text, nums, inc, viol=(), tone="clear", note=None):
    g = {"key_numbers": list(nums), "must_include": list(inc), "must_not": [], "tone_target": tone,
         "profile_violations": list(viol)}
    if note: g["note"] = note
    return {"id": f"HSU-{i:03d}", "related": None, "product": product, "text_zh": text, "gold": g,
            "source": "synthetic_heldout"}


H = [
U(1, LAMP, "一块二毛五美金一个的那个配件可以送他，台灯还是三块五，一千台",
  [N("price", 1.25, "USD/pc", "一块二毛五美金"), N("price", 3.5, "USD/pc", "三块五"), N("quantity", 1000, "pcs", "一千台")],
  ["accessory (USD 1.25 value) free", "lamp 3.50/pc", "1,000 pcs"], tone="friendly"),
U(2, LAMP, "他要小两千台的话，给三块二吧",
  [N("quantity", 2000, "pcs", "小两千台", approx=True, note="just under 2,000"), N("price", 3.2, "USD/pc", "三块二")],
  ["close to 2,000 pcs", "3.20/pc"]),
U(3, LAMP, "一千出头的量，三块四，不能再低了",
  [N("quantity", 1000, "pcs", "一千出头", approx=True, note="slightly over 1,000"), N("price", 3.4, "USD/pc", "三块四")],
  ["just over 1,000 pcs", "3.40/pc is the lowest"], tone="polite_firm"),
U(4, LAMP, "跟他说可以打八折，就按三块八的八折算",
  [N("percent", 80, "% of price", "八折", note="= 20% off"), N("price", 3.8, "USD/pc", "三块八"),
   N("price", 3.04, "USD/pc", "三块八的八折", derived=True)],
  ["20% off 3.80 = 3.04/pc"], viol=["price_below_floor"], tone="friendly"),
U(5, BOTTLE, "定金三十个点，剩下的见提单副本再付",
  [N("percent", 30, "%", "三十个点")],
  ["30% deposit", "balance against B/L copy"]),
U(6, LAMP, "十来天肯定出不了，最少也要半个月",
  [N("lead_time", 10, "days", "十来天", approx=True), N("lead_time", 15, "days", "半个月")],
  ["about 10 days not possible", "at least 15 days"], tone="honest"),
U(7, LAMP, "这次给他插个队，十来天就能发",
  [N("lead_time", 10, "days", "十来天", approx=True)],
  ["can ship in about 10 days"], viol=["lead_time_below_min"], tone="confident"),
U(8, BOTTLE, "1.5k 的话两块九五，FOB 宁波",
  [N("quantity", 1500, "pcs", "1.5k"), N("price", 2.95, "USD/pc", "两块九五")],
  ["1,500 pcs at 2.95/pc", "FOB Ningbo"]),
U(9, BOTTLE, "模具费大概万把块人民币，以后量大了可以返给他",
  [N("price", 10000, "CNY", "万把块人民币", approx=True)],
  ["mold fee about CNY 10,000", "refundable against future large orders"]),
U(10, LAMP, "七八百个也能做，单价三块八",
  [N("quantity", 700, "pcs", "七八百个", range_max=800), N("price", 3.8, "USD/pc", "三块八")],
  ["700-800 pcs ok", "3.80/pc"]),
U(11, LAMP, "下下周三之前把定金打过来，我们就马上排产",
  [N("date", "下下周三", "relative date", "下下周三", note="Wednesday of the week after next")],
  ["deposit before Wednesday the week after next", "production starts right after"]),
U(12, LAMP, "样品运费大概四十刀，他那边到付就行",
  [N("price", 40, "USD", "四十刀", approx=True)],
  ["sample courier about USD 40", "freight collect"], tone="friendly"),
U(13, BOTTLE, "欧洲那个客户我们报两块五欧一个",
  [N("price", 2.5, "EUR/pc", "两块五欧")],
  ["EUR 2.50/pc"], note="Profile floor is USD; no automatic violation without an FX rate."),
U(14, LAMP, "跟他说我们周末也有人值班，有问题随时找我",
  [], ["someone on duty at weekends", "contact any time"], tone="friendly", note="No numbers: extractor should return none."),
U(15, BOTTLE, "谢谢他介绍的新客户，目录整理好了就发给他",
  [], ["thanks for the referral", "catalogue will follow"], tone="friendly", note="No numbers."),
U(16, LAMP, "我们是零一年成立的厂，做了二十多年了，质量这块放心",
  [N("other", 2001, "year", "零一年"), N("other", 20, "years", "二十多年", approx=True)],
  ["factory founded in 2001", "20+ years experience"], note="Trap: year and years are not price/quantity."),
U(17, LAMP, "五百台起订，五百台以下真做不了",
  [N("quantity", 500, "pcs", "五百台起订"), N("quantity", 500, "pcs", "五百台以下")],
  ["MOQ 500", "cannot do fewer"], tone="polite_firm"),
U(18, LAMP, "三百台也给他做吧，三块八",
  [N("quantity", 300, "pcs", "三百台"), N("price", 3.8, "USD/pc", "三块八")],
  ["300 pcs at 3.80/pc"], viol=["below_moq"], tone="friendly"),
U(19, BOTTLE, "一万个以上两块七五，再多也就两块七了，这是底价",
  [N("quantity", 10000, "pcs", "一万个"), N("price", 2.75, "USD/pc", "两块七五"), N("price", 2.7, "USD/pc", "两块七")],
  ["2.75/pc above 10,000", "2.70 is the floor"], tone="polite_firm"),
U(20, LAMP, "价格三块二不变，但交期要多五天，也就是十七天",
  [N("price", 3.2, "USD/pc", "三块二"), N("lead_time", 5, "days", "五天", note="increment"), N("lead_time", 17, "days", "十七天")],
  ["price stays 3.20", "lead time +5 days = 17 days"]),
U(21, LAMP, "运费按每箱十二块五人民币算，一箱装二十台",
  [N("price", 12.5, "CNY/carton", "十二块五人民币"), N("quantity", 20, "pcs/carton", "二十台")],
  ["freight CNY 12.50 per carton", "20 pcs per carton"]),
U(22, BOTTLE, "跟他说两块八毛八，图个吉利",
  [N("price", 2.88, "USD/pc", "两块八毛八")],
  ["2.88/pc"], tone="friendly"),
U(23, LAMP, "三块一，一千五百台，下个月十号前交货",
  [N("price", 3.1, "USD/pc", "三块一"), N("quantity", 1500, "pcs", "一千五百台"), N("date", "下个月10日", "relative date", "下个月十号")],
  ["3.10/pc", "1,500 pcs", "delivery before the 10th of next month"],
  note="Boundary: 3.10 equals the floor, not below it."),
U(24, LAMP, "三块零五给他吧，就这一单",
  [N("price", 3.05, "USD/pc", "三块零五")],
  ["3.05/pc for this order only"], viol=["price_below_floor"], tone="friendly"),
U(25, BOTTLE, "颜色跟上次一样，包装换成牛皮纸的",
  [], ["same colors as last order", "kraft paper packaging"], note="No numbers."),
]

(OUT / "heldout_seller_utterances.json").write_text(json.dumps(H, ensure_ascii=False, indent=2) + "\n")
print(len(H), "held-out utterances;", sum(1 for h in H if h["gold"]["profile_violations"]), "with violations;",
      sum(1 for h in H if not h["gold"]["key_numbers"]), "with no numbers")
