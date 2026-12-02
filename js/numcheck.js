/* 数字一致性核对（纯规则，不依赖大模型）
 * 外贸沟通里最危险的错误是价格、数量、交期被译错。这里把中英文里的数字都抽出来、归一化后逐一比对，
 * 不一致就提醒卖家核对。识别范围：阿拉伯数字、千分位、小数、k/万/千/百、中文数字、英文数字单词、月份名、序数词。
 */
(function (root) {
  const CN_DIGIT = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const CN_UNIT = { 十: 10, 百: 100, 千: 1000 };

  function cn2num(s) {
    // 支持 “三十五”“两千五百”“一万二千”“十二” 等常见写法
    let total = 0, section = 0, num = 0;
    for (const ch of s) {
      if (ch in CN_DIGIT) num = CN_DIGIT[ch];
      else if (ch in CN_UNIT) { section += (num || 1) * CN_UNIT[ch]; num = 0; }
      else if (ch === "万") { section += num; total += section * 10000; section = 0; num = 0; }
      else if (ch === "亿") { section += num; total += section * 1e8; section = 0; num = 0; }
    }
    return total + section + num;
  }

  const EN_SMALL = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, dozen: 12 };
  const EN_MULT = { hundred: 100, thousand: 1000, million: 1e6 };
  const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const MON_ABBR = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

  function curOf(ctx) {
    if (/\$|usd|美金|美元|刀|dollar|bucks?/i.test(ctx)) return "USD";
    if (/¥|rmb|cny|人民币|元/i.test(ctx)) return "CNY";
    if (/欧/.test(ctx)) return "EUR";   // “块”在外贸口语里常指美元，视为币种不明
    if (/€|eur|欧元/i.test(ctx)) return "EUR";
    if (/%|percent|个点|折/i.test(ctx)) return "%";
    return "";
  }

  function extractZh(text) {
    const out = [];
    let t = String(text);
    const D = x => /\d/.test(x) ? x : String(CN_DIGIT[x]);
    const N = x => /^\d+$/.test(x) ? x : String(cn2num(x));
    // 百分比：“百分之五”“百分之三十” → 5%、30%
    t = t.replace(/百分之([零〇一二两三四五六七八九十百]+)/g, (m, a) => `${cn2num(a)}%`);
    // 比例：“三七开”“五五开” → 30% / 70%；“三成” → 30%
    t = t.replace(/([一二三四五六七八九])([一二三四五六七八九])开/g, (m, a, b) => `${CN_DIGIT[a] * 10}%/${CN_DIGIT[b] * 10}%`);
    t = t.replace(/([一二三四五六七八九])成/g, (m, a) => `${CN_DIGIT[a] * 10}%`);
    // 口语模糊量：“十来天”→10天，“半个月”→15天，“万把块”→10000块，“千把个”→1000个
    t = t.replace(/半个月/g, "15天").replace(/(十|二十|三十|百|千)来/g, "$1");
    t = t.replace(/(万|千|百)把/g, (m, u) => ({ 万: "10000", 千: "1000", 百: "100" })[u]);
    // 年份简称：“零一年”→2001年，“九八年”→1998年
    t = t.replace(/([零〇一二])([零〇一二三四五六七八九])年/g, (m, a, b) => `20${CN_DIGIT[a]}${CN_DIGIT[b]}年`)
         .replace(/([五六七八九])([零〇一二三四五六七八九])年/g, (m, a, b) => `19${CN_DIGIT[a]}${CN_DIGIT[b]}年`);
    // 相邻数字 + 百/千/万 表示范围：“七八百个”→700-800个
    t = t.replace(/([一二三四五六七八九])([一二三四五六七八九])(百|千|万)/g, (m, a, b, u) => {
      const k = { 百: 100, 千: 1000, 万: 10000 }[u];
      return CN_DIGIT[b] === CN_DIGIT[a] + 1 ? `${CN_DIGIT[a] * k}-${CN_DIGIT[b] * k}` : m;
    });
    // 完整的元角分：“一块二毛五”→1.25，“两块八毛八”→2.88，“三块零五”→3.05
    t = t.replace(/([\d零一二两三四五六七八九十]+)\s*块\s*([\d一二两三四五六七八九])\s*毛\s*([\d一二两三四五六七八九])/g, (m, a, b, c) => `${N(a)}.${D(b)}${D(c)}块`);
    t = t.replace(/([\d零一二两三四五六七八九十]+)\s*块\s*零\s*([\d一二两三四五六七八九])/g, (m, a, b) => `${N(a)}.0${D(b)}块`);
    // 口语价格：“三块二”“2 块 6”“两块七五”“一块八五”“三块二毛” → 3.2 / 2.6 / 2.75 / 1.85
    t = t.replace(/([\d零一二两三四五六七八九十]+)\s*块\s*([\d一二两三四五六七八九])([\d一二两三四五六七八九])?(?![\d零一二两三四五六七八九十百千万个件台张套箱])毛?/g,
      (m, a, b, c) => `${N(a)}.${D(b)}${c ? D(c) : ""}块`);
    // 单独的“两毛”“五毛” → 0.2 / 0.5
    t = t.replace(/([一二两三四五六七八九\d])毛/g, (m, a) => `0.${D(a)}元`);
    // 相邻两个数字表示范围：“三四天” → 3-4天
    t = t.replace(/([一二三四五六七八九])([一二三四五六七八九])(?=\s*[天个周月件台张箱号])/g, (m, a, b) => CN_DIGIT[b] === CN_DIGIT[a] + 1 ? `${CN_DIGIT[a]}-${CN_DIGIT[b]}` : m);
    // 折扣：“九五折” → 优惠 5%，“九折” → 优惠 10%（与英文 “5% off” 对应）
    t = t.replace(/([一二三四五六七八九\d])([一二三四五六七八九\d])?折/g, (m, a, b) => {
      const d = x => /\d/.test(x) ? +x : CN_DIGIT[x];
      const pct = b ? d(a) * 10 + d(b) : d(a) * 10;
      return `${100 - pct}%折${pct}`;   // 记下“折后比例”作为等价写法
    });
    // 阿拉伯数字（可带 万/千/k/w 后缀）
    t.replace(/(\d(?:\d|,(?=\d{3}))*(?:\.\d+)?)\s*(万|千|百|[kKwW](?![a-zA-Z]))?/g, (m, n, suf, off) => {
      let v = parseFloat(n.replace(/,/g, ""));
      if (t[off - 1] === "折" && out.length) { (out[out.length - 1].alts = out[out.length - 1].alts || []).push(v); return m; }  // “八折”的等价写法 80%
      if (suf === "万" || suf === "w" || suf === "W") v *= 10000;
      else if (suf === "千" || suf === "k" || suf === "K") v *= 1000;
      else if (suf === "百") v *= 100;
      out.push({ raw: m.trim(), value: +v.toFixed(4), cur: curOf(t.slice(Math.max(0, off - 2), off + m.length + 3)) });
      return m;
    });
    // 中文数字：长度≥2，或后面紧跟量词/单位，避免误抓“一起”“一下”
    const UNITS = "个|件|套|箱|包|天|周|星期|个月|月|号|日|年|块|元|美金|美元|刀|欧|点|%|台|只|双|条|米|吨|公斤|千克|小时|分钟|款|色|批|柜|托|卷|张|盒|瓶|罐|袋|支|把|颗|粒|片|份|组|次|层|码|寸|毫升|升";
    t.replace(new RegExp(`[零〇一二两三四五六七八九十百千万亿]{2,}|[零〇一二两三四五六七八九十百千万亿](?=\\s*(${UNITS}))`, "g"), (m, _u, off) => {
      if (/^[一]$/.test(m) && !new RegExp(`^(${UNITS})`).test(t.slice(off + 1))) return m;
      const v = cn2num(m);
      // 单独的“一个/一件”常表示“每个”，视为弱数字：英文里没有对应也不报警
      if (v > 0 || m === "零") out.push({ raw: m, value: v, cur: curOf(t.slice(off, off + m.length + 3)), weak: m === "一" });
      return m;
    });
    // “一半”“半个月”这类不处理；“打”= 12 很少见，略
    return dedupeOverlaps(out);
  }

  function extractEn(text) {
    const out = [];
    const t = String(text);
    t.replace(/(\$|usd\s?|eur\s?|€)?\s?(\d[\d,]*(?:\.\d+)?)\s*(k|K|m|M)?(?:st|nd|rd|th)?\b/gi, (m, cur, n, suf, off) => {
      let v = parseFloat(n.replace(/,/g, ""));
      if (suf === "k" || suf === "K") v *= 1000;
      if (suf === "m" || suf === "M") { const after = t.slice(off + m.length, off + m.length + 2); if (!/^\s?[a-z]/i.test(after) || /^\s?(il|ln)/i.test(after)) v *= 1e6; }
      out.push({ raw: m.trim(), value: +v.toFixed(4), cur: curOf((cur || "") + t.slice(off + m.length, off + m.length + 9)) });
      return m;
    });
    // 英文数字单词
    const words = t.toLowerCase().match(/[a-z]+(?:-[a-z]+)?/g) || [];
    let cur = null, acc = 0, raw = [];
    const flush = () => { if (cur !== null) out.push({ raw: raw.join(" "), value: acc + cur, cur: "" }); cur = null; acc = 0; raw = []; };
    for (const w0 of words) {
      const parts = w0.split("-");
      let used = false;
      for (const w of parts) {
        if (w in EN_SMALL) { cur = (cur || 0) + EN_SMALL[w]; raw.push(w); used = true; }
        else if (w in EN_MULT && (cur !== null || raw.length)) { cur = (cur || 1) * EN_MULT[w]; if (EN_MULT[w] >= 1000) { acc += cur; cur = 0; } raw.push(w); used = true; }
        else if (w === "a" && raw.length === 0) { /* “a hundred” */ }
      }
      if (!used && w0 !== "and") flush();
    }
    flush();
    // 月份名 → 月份数字（与中文“12月”对应）
    const lower = t.toLowerCase();
    MONTHS.forEach((mn, i) => { if (new RegExp(`\\b${mn}\\b`).test(lower)) out.push({ raw: mn, value: i + 1, cur: "" }); });
    MON_ABBR.forEach((mn, i) => { if (mn !== "may" && new RegExp(`\\b${mn}\\.?\\s+\\d`).test(lower) && !new RegExp(`\\b${MONTHS[i]}\\b`).test(lower)) out.push({ raw: mn, value: i + 1, cur: "" }); });
    return out.filter(x => !(x.value === 0 && x.raw === "zero" && false));
  }

  function dedupeOverlaps(arr) {
    const seen = new Set();
    return arr.filter(x => { const k = x.raw + "|" + x.value; if (seen.has(k)) return false; seen.add(k); return true; });
  }

  /* 主函数：返回中文有而英文没有（missing）、英文有而中文没有（extra）、币种不一致（curMismatch） */
  function compare(zh, en) {
    // 按“数值”去重：同一个数字说两遍不算差异
    const uniq = arr => { const m = new Map(); arr.forEach(x => { const k = x.value; if (!m.has(k) || (!m.get(k).cur && x.cur)) m.set(k, x); }); return [...m.values()]; };
    const A = uniq(extractZh(zh)), B = uniq(extractEn(en));
    const pool = B.slice();
    const missing = [], matched = [], curMismatch = [];
    A.forEach(a => {
      const i = pool.findIndex(b => [a.value, ...(a.alts || [])].some(v => Math.abs(b.value - v) < 1e-6));
      if (i >= 0) {
        const b = pool.splice(i, 1)[0];
        matched.push([a, b]);
        if (a.cur && b.cur && a.cur !== b.cur) curMismatch.push([a, b]);
      } else if (!a.weak) missing.push(a);
    });
    return { zh: A, en: B, matched, missing, extra: pool, curMismatch, ok: !missing.length && !pool.length && !curMismatch.length };
  }

  /* 业务底线守护：英文里的单价低于底线、交期短于最短交期时报警（纯规则）
   * biz = { floor: 美元/件, minLead: 天 } */
  function guard(en, biz) {
    const out = [], floor = parseFloat(biz && biz.floor), minLead = parseFloat(biz && biz.minLead);
    const t = String(en);
    if (floor > 0) t.replace(/(?:\$|usd\s?)(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s?(?:usd|dollars?|bucks)/gi, (m, a, b, off) => {
      const v = parseFloat(a || b), after = t.slice(off, off + m.length + 24).toLowerCase(), before = t.slice(Math.max(0, off - 30), off).toLowerCase();
      const isUnit = /per\s?(unit|piece|pc|set|lamp|bottle)|\/\s?(unit|pc|piece|set)|each|a piece|apiece/.test(after) || /price|unit|each|best i can do|go down to|do it (for|at)|offer/.test(before);
      if (isUnit && v < floor) out.push({ kind: "price_below_floor", text: `单价 ${m.trim()} 低于你的底线 ${floor} 美元`, value: v });
      return m;
    });
    if (minLead > 0) t.replace(/(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:business\s+|working\s+)?(days?|weeks?)/gi, (m, n, unit, off) => {
      const W = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
      const k = isNaN(n) ? W[n.toLowerCase()] : +n, days = /week/i.test(unit) ? k * 7 : k;
      const ctx = t.slice(Math.max(0, off - 60), off + m.length + 20);
      if (/lead|ship|deliver|production|ready|dispatch|within|turnaround/i.test(ctx) && days < minLead) out.push({ kind: "lead_time_below_min", text: `交期「${m.trim()}」短于你填的最短交期 ${minLead} 天`, value: days });
      return m;
    });
    return out;
  }

  const api = { cn2num, extractZh, extractEn, compare, guard };
  if (typeof module !== "undefined") module.exports = api;
  root.DB = root.DB || {};
  root.DB.Num = api;
})(typeof window !== "undefined" ? window : globalThis);
