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
    if (/¥|rmb|cny|人民币|元/i.test(ctx)) return "CNY";   // “块”在外贸口语里常指美元，视为币种不明
    if (/€|eur|欧元/i.test(ctx)) return "EUR";
    if (/%|percent|个点|折/i.test(ctx)) return "%";
    return "";
  }

  function extractZh(text) {
    const out = [];
    let t = String(text);
    // 口语价格：“三块二” → 3.2，“3块5” → 3.5，“三块二毛” → 3.2
    t = t.replace(/([\d零一二两三四五六七八九十]+)块([\d一二两三四五六七八九])毛?/g, (m, a, b) => `${/\d/.test(a) ? a : cn2num(a)}.${/\d/.test(b) ? b : cn2num(b)}块`);
    // 折扣：“九五折” → 优惠 5%，“九折” → 优惠 10%（与英文 “5% off” 对应）
    t = t.replace(/([一二三四五六七八九\d])([一二三四五六七八九\d])?折/g, (m, a, b) => {
      const d = x => /\d/.test(x) ? +x : CN_DIGIT[x];
      const pct = b ? d(a) * 10 + d(b) : d(a) * 10;
      return `${100 - pct}%`;
    });
    // 阿拉伯数字（可带 万/千/k/w 后缀）
    t.replace(/(\d[\d,，]*(?:\.\d+)?)\s*(万|千|百|[kKwW])?/g, (m, n, suf, off) => {
      let v = parseFloat(n.replace(/[,，]/g, ""));
      if (suf === "万" || suf === "w" || suf === "W") v *= 10000;
      else if (suf === "千" || suf === "k" || suf === "K") v *= 1000;
      else if (suf === "百") v *= 100;
      out.push({ raw: m.trim(), value: +v.toFixed(4), cur: curOf(t.slice(Math.max(0, off - 2), off + m.length + 3)) });
      return m;
    });
    // 中文数字：长度≥2，或后面紧跟量词/单位，避免误抓“一起”“一下”
    t.replace(/[零〇一二两三四五六七八九十百千万亿]+(?=\s*(个|件|套|箱|包|天|周|星期|个月|月|号|日|年|块|元|美金|美元|刀|点|成|%|台|只|双|条|米|吨|公斤|千克|小时|分钟|款|色|批|柜|托|万|千|百))|[零〇一二两三四五六七八九十百千万亿]{2,}/g, (m, _u, off) => {
      if (/^[一]$/.test(m) && !/[个件套箱天周月号日年块元刀点台只双条米吨柜]/.test(t[off + 1] || "")) return m;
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
      const i = pool.findIndex(b => Math.abs(b.value - a.value) < 1e-6);
      if (i >= 0) {
        const b = pool.splice(i, 1)[0];
        matched.push([a, b]);
        if (a.cur && b.cur && a.cur !== b.cur) curMismatch.push([a, b]);
      } else if (!a.weak) missing.push(a);
    });
    return { zh: A, en: B, matched, missing, extra: pool, curMismatch, ok: !missing.length && !pool.length && !curMismatch.length };
  }

  const api = { cn2num, extractZh, extractEn, compare };
  if (typeof module !== "undefined") module.exports = api;
  root.DB = root.DB || {};
  root.DB.Num = api;
})(typeof window !== "undefined" ? window : globalThis);
