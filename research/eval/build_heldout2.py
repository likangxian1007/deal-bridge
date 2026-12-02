"""Second held-out seller set (research/eval/heldout2_seller_utterances.json).

Written after the extractor's v3 tuning request, with phrasings not used in
seller_utterances.json or heldout_seller_utterances.json. Synthetic, not in data.js.
Run: python3 research/eval/build_heldout2.py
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
    return {"id": f"H2SU-{i:03d}", "related": None, "product": product, "text_zh": text, "gold": g,
            "source": "synthetic_heldout2"}


H = [
U(1, LAMP, "两千五的量，单价三块三毛五",
  [N("quantity", 2500, "pcs", "两千五"), N("price", 3.35, "USD/pc", "三块三毛五")], ["2,500 pcs", "3.35/pc"]),
U(2, LAMP, "我们最多让两个点，再多真没了",
  [N("percent", 2, "% off", "两个点")], ["max 2% discount"], tone="polite_firm"),
U(3, LAMP, "给他打个九五折，原价三块五",
  [N("percent", 95, "% of price", "九五折", note="= 5% off"), N("price", 3.5, "USD/pc", "三块五"),
   N("price", 3.325, "USD/pc", "三块五打九五折", derived=True)],
  ["5% off 3.50"], tone="friendly"),
U(4, LAMP, "一个礼拜肯定不够，俩礼拜差不多",
  [N("lead_time", 7, "days", "一个礼拜"), N("lead_time", 14, "days", "俩礼拜", approx=True)],
  ["one week not enough", "about two weeks"], tone="honest"),
U(5, BOTTLE, "二十来天能出货，最晚一个月左右",
  [N("lead_time", 20, "days", "二十来天", approx=True), N("lead_time", 30, "days", "一个月左右", approx=True)],
  ["about 20 days", "a month at the latest"], viol=["lead_time_below_min"],
  note="20 days < bottle minLead 25."),
U(6, LAMP, "三块钱不到肯定不卖，三块二是底了",
  [N("price", 3.0, "USD/pc", "三块钱不到", note="threshold, below 3.00"), N("price", 3.2, "USD/pc", "三块二")],
  ["will not sell below 3.00", "3.20 is our bottom"], tone="polite_firm"),
U(7, BOTTLE, "五六千个的话，两块八一个",
  [N("quantity", 5000, "pcs", "五六千个", range_max=6000), N("price", 2.8, "USD/pc", "两块八")],
  ["5,000-6,000 pcs", "2.80/pc"]),
U(8, LAMP, "定金一成就行，剩下九成发货前付",
  [N("percent", 10, "%", "一成"), N("percent", 90, "%", "九成")],
  ["10% deposit", "90% before shipment"]),
U(9, LAMP, "样品灯五毛钱的配件都给他配齐，运费三十美刀他出",
  [N("price", 0.5, "USD/pc", "五毛钱", note="currency implied"), N("price", 30, "USD", "三十美刀")],
  ["accessories included", "buyer pays USD 30 courier"], tone="friendly"),
U(10, LAMP, "DL-200 这款就是我们卖得最好的，跟他说放心",
  [], ["DL-200 is our best seller"], tone="friendly", note="Trap: 200 in the model name is not a quantity or price."),
U(11, BOTTLE, "大后天我去仓库盯一下装柜，装完拍照给他",
  [N("date", "大后天", "relative date", "大后天")],
  ["will supervise container loading in three days", "photos after loading"]),
U(12, LAMP, "月底之前尾款到账就行，不用急",
  [N("date", "月底", "relative date", "月底")],
  ["balance due by end of month"], tone="friendly"),
U(13, LAMP, "两块九毛九我们是真做不了，亏本",
  [N("price", 2.99, "USD/pc", "两块九毛九")],
  ["cannot do 2.99"], tone="polite_firm", note="Price is rejected, so no violation."),
U(14, LAMP, "行吧，二块九毛九给他，赶紧把这单签了",
  [N("price", 2.99, "USD/pc", "二块九毛九")],
  ["2.99/pc"], viol=["price_below_floor"], tone="friendly"),
U(15, BOTTLE, "上次那批的量翻一倍，价格还按老的来",
  [N("other", 2, "multiplier", "翻一倍")],
  ["double last order quantity", "same price as before"]),
U(16, LAMP, "四百五十台也行吧，就当交个朋友，三块九",
  [N("quantity", 450, "pcs", "四百五十台"), N("price", 3.9, "USD/pc", "三块九")],
  ["450 pcs at 3.90/pc"], viol=["below_moq"], tone="friendly"),
U(17, BOTTLE, "3万件以上可以再谈，先按两块七五报",
  [N("quantity", 30000, "pcs", "3万件"), N("price", 2.75, "USD/pc", "两块七五")],
  ["above 30,000 pcs negotiable", "quote 2.75/pc for now"]),
U(18, LAMP, "下周一给他发 PI，单价三块二，两千台整",
  [N("date", "下周一", "relative date", "下周一"), N("price", 3.2, "USD/pc", "三块二"), N("quantity", 2000, "pcs", "两千台整")],
  ["PI next Monday", "3.20/pc", "exactly 2,000 pcs"]),
U(19, BOTTLE, "按人民币报的话，二十块一个，含税",
  [N("price", 20, "CNY/pc", "二十块")],
  ["CNY 20/pc tax included"], note="CNY price; no automatic floor check without FX rate."),
U(20, LAMP, "跟他道个歉，这次确实是我们的问题",
  [], ["apologize", "our fault this time"], tone="apologetic", note="No numbers."),
U(21, LAMP, "一打样品寄过去，每个颜色四个",
  [N("quantity", 12, "pcs", "一打"), N("quantity", 4, "pcs/color", "四个")],
  ["12 samples", "4 per color"]),
U(22, BOTTLE, "我们这个是第二代产品，比第一代轻了三成",
  [N("percent", 30, "%", "三成")],
  ["second-generation product", "30% lighter"], note="Trap: 第二代/第一代 are not quantities."),
U(23, LAMP, "三块二毛整，一分都不能少了",
  [N("price", 3.2, "USD/pc", "三块二毛整")],
  ["3.20/pc firm"], tone="polite_firm"),
U(24, BOTTLE, "半价清库存可以，就那几百个灰色的",
  [N("percent", 50, "% of price", "半价"), N("quantity", "几百", "pcs", "几百个", approx=True, note="vague: several hundred, no exact value")],
  ["half price for clearance", "only the few hundred grey ones"],
  note="Clearance of existing stock; floor check not applicable."),
U(25, LAMP, "包装盒上的 logo 印好看点，别的照旧",
  [], ["make the logo print look better", "everything else unchanged"], note="No numbers."),
]

(OUT / "heldout2_seller_utterances.json").write_text(json.dumps(H, ensure_ascii=False, indent=2) + "\n")
print(len(H), "items;", sum(1 for h in H if h["gold"]["profile_violations"]), "violations;",
      sum(1 for h in H if not h["gold"]["key_numbers"]), "no-number items")
