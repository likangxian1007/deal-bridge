// Key-fact checks (design §7.6, F14): prices, currencies, quantities, dates and trade terms must survive
// translation and rewriting unchanged. The model extracts and aligns them; the checks here are deterministic.
import type { KeyFact, KeyFactKind, RenderedKeyFact } from '../../../shared/types.js';

export const KEYFACT_KINDS: KeyFactKind[] = ['price', 'currency', 'quantity', 'date', 'term'];

/** Full-width ASCII (０-９, ．, ，, ￥ ...) → half-width; ideographic space → space. */
export function toHalfWidth(s: string): string {
  return s.replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0)).replace(/\u3000/g, ' ');
}

const MULT: Record<string, number> = { 万: 1e4, 萬: 1e4, 만: 1e4, 千: 1e3, 천: 1e3, 亿: 1e8, 億: 1e8, 억: 1e8, k: 1e3, K: 1e3 };

/** Canonical number string: no separators, no trailing zeros, multipliers (万/만/천/千/k) applied. */
function canon(n: number): string {
  return String(Number(n.toFixed(6)));
}

/**
 * All numbers in a text as canonical strings, in order of appearance (duplicates kept once).
 * "¥12.50" → "12.5", "1,000" / "１０００" → "1000", "1.2万" / "1만 2천"(→ "10000","2000") → "12000" / …, "15k" → "15000".
 */
export function extractNumbers(text: string): string[] {
  let s = toHalfWidth(text || '');
  // thousands separators: 1,000,000 / 1'000 / 1 000 (thin / no-break spaces only)
  s = s.replace(/(\d)[,'’\u2009\u202F\u00A0](?=\d{3}(?!\d))/g, '$1');
  const out: string[] = [];
  const re = /(\d+(?:\.\d+)?)\s*(万|萬|만|千|천|亿|億|억|[kK](?![a-zA-Z]))?/g;
  for (const m of s.matchAll(re)) {
    const v = canon(Number(m[1]) * (m[2] ? MULT[m[2]] : 1));
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Month numbers written as English month names ("December 20" → "12"). Only used for date facts. */
function monthNumbers(text: string): string[] {
  const out: string[] = [];
  const re = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b/g;
  for (const m of text.matchAll(re)) out.push(String(MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1));
  return out;
}

interface CurrencyGroup {
  code: string;
  /** does the text state this currency (next to a number or as a code)? */
  detect: RegExp;
  /** any of these in a translation counts as the same currency */
  aliases: string[];
}

const CURRENCIES: CurrencyGroup[] = [
  { code: 'CNY', detect: /[¥￥]\s*\d|\d\s*[万萬만千천亿億억]?\s*(元|块|人民币|위안|위엔|yuan|RMB|CNY)|\b(RMB|CNY)\b|人民币|위안/i, aliases: ['¥', '￥', '元', '块', '人民币', '人民元', 'RMB', 'CNY', 'yuan', '위안', '위엔'] },
  { code: 'JPY', detect: /[¥￥]\s*\d|\d\s*[万萬만千천亿億억]?\s*(円|日元|엔)|\bJPY\b/i, aliases: ['¥', '￥', '円', '日元', '엔', 'JPY', 'yen'] },
  { code: 'USD', detect: /\$\s*\d|\d\s*[万萬만千천亿億억]?\s*(美元|美金|달러|ドル|dollars?|USD)|\bUSD\b|美元|달러/i, aliases: ['$', 'USD', '美元', '美金', '달러', 'ドル', 'dollar'] },
  { code: 'KRW', detect: /₩\s*\d|\d\s*[万萬만千천亿億억]?\s*(원|韩元|韓元|ウォン|won|KRW)|\bKRW\b|韩元/i, aliases: ['₩', '원', '韩元', '韓元', 'ウォン', 'won', 'KRW'] },
  { code: 'EUR', detect: /€|\d\s*[万萬만千천亿億억]?\s*(欧元|유로|ユーロ|euros?|EUR)|\bEUR\b|欧元|유로/i, aliases: ['€', '欧元', '유로', 'ユーロ', 'euro', 'EUR'] },
];

export function currenciesIn(text: string): string[] {
  const s = toHalfWidth(text || '');
  return CURRENCIES.filter((g) => g.detect.test(s)).map((g) => g.code);
}

const includesCI = (hay: string, needle: string) => Boolean(needle) && toHalfWidth(hay).toLowerCase().includes(toHalfWidth(needle).toLowerCase().trim());

function currencyOk(sourceText: string, rendering: string): boolean {
  const codes = currenciesIn(sourceText);
  if (!codes.length) return true;
  const s = toHalfWidth(rendering).toLowerCase();
  return CURRENCIES.filter((g) => codes.includes(g.code)).some((g) => g.aliases.some((a) => s.includes(a.toLowerCase())));
}

/**
 * Is this key fact preserved in the rendering text?
 * - numeric facts: every number of the original (normalised) must appear in the translation; prices also keep their currency;
 * - terms (FOB / EXW / MOQ…): the term itself or the model's stated equivalent must appear;
 * - anything else without digits: the stated equivalent must appear (or nothing to check).
 */
export function verifyKeyFact(fact: KeyFact, rendering: string, target = ''): boolean {
  const text = rendering || '';
  if (fact.kind === 'term') {
    return [fact.value, fact.source, target].some((c) => c && includesCI(text, c));
  }
  let nums = extractNumbers(fact.source);
  if (!nums.length) nums = extractNumbers(fact.value);
  if (nums.length) {
    const have = new Set(extractNumbers(text));
    if (fact.kind === 'date') for (const mn of monthNumbers(text)) have.add(mn);
    if (!nums.every((n) => have.has(n))) return false;
    if (fact.kind === 'price' || fact.kind === 'currency') return currencyOk(`${fact.source} ${fact.value}`, text);
    return true;
  }
  if (fact.kind === 'currency' && currenciesIn(`${fact.source} ${fact.value}`).length) return currencyOk(`${fact.source} ${fact.value}`, text);
  return target ? includesCI(text, target) : true;
}

/** Normalise model output into KeyFacts. */
export function cleanKeyFacts(raw: unknown): KeyFact[] {
  if (!Array.isArray(raw)) return [];
  const out: KeyFact[] = [];
  for (const f of raw.slice(0, 12)) {
    const kind = KEYFACT_KINDS.includes(f?.kind) ? (f.kind as KeyFactKind) : null;
    const value = String(f?.value ?? '').trim();
    const source = String(f?.source ?? '').trim() || value;
    if (!kind || !value) continue;
    out.push({ kind, value: value.slice(0, 80), source: source.slice(0, 120) });
  }
  return out;
}

/** Align the message's key facts with one rendering and verify each. */
export function alignKeyFacts(facts: KeyFact[], renderingText: string, modelTargets: { source?: string; value?: string; target?: string }[] = []): RenderedKeyFact[] {
  return facts.map((f, i) => {
    const hit =
      modelTargets.find((t) => t?.source && t.source.trim() === f.source) ??
      modelTargets.find((t) => t?.value && t.value.trim() === f.value) ??
      modelTargets[i];
    const target = String(hit?.target ?? '').trim();
    return { kind: f.kind, value: f.value, source: f.source, target, ok: verifyKeyFact(f, renderingText, target) };
  });
}

// ---------------------------------------------------------------- pre-send number diff

/** Split into clauses on sentence/comma punctuation, keeping decimal points and thousands separators intact. */
export function clauses(text: string): string[] {
  return text
    // "." / "," split unless they sit between two digits (12.5, 1,000)
    .split(/[，。！？；、!?;\n]|(?<!\d)[.,]|[.,](?!\d)/)
    .map((c) => c.trim())
    .filter(Boolean);
}

/** The clause of `text` that contains the number `n` (canonical), or `n` itself. */
export function clauseWith(text: string, n: string): string {
  return clauses(text).find((c) => extractNumbers(c).includes(n)) ?? n;
}

/** Numbers that the rewrite adds / drops compared with the draft (canonical strings). */
export function numberDiff(draft: string, rewrite: string): { added: string[]; missing: string[] } {
  const a = extractNumbers(draft);
  const b = extractNumbers(rewrite);
  return { added: b.filter((n) => !a.includes(n)), missing: a.filter((n) => !b.includes(n)) };
}

// ---------------------------------------------------------------- unit-aware facts + commitment terms

/** A number with its normalised unit ('' = no unit seen, matches any unit). */
export interface NumFact {
  n: string;
  unit: string;
  /** the matched text, for messages */
  text: string;
}

/** Unit aliases → canonical unit. Order matters: longer / more specific first. */
const UNITS: [RegExp, string][] = [
  [/^(?:个月|개월|months?\b)/i, 'month'],
  [/^(?:个|件|只|枚|pcs\b|pc\b|pieces?\b|개|個)/i, 'pcs'],
  [/^(?:箱|cartons?\b|ctns?\b|박스|상자)/i, 'ctn'],
  [/^(?:套|sets?\b|세트)/i, 'set'],
  [/^(?:元|块|人民币|RMB\b|CNY\b|위안|위엔|yuan\b)/i, 'CNY'],
  [/^(?:美元|美金|USD\b|달러|dollars?\b)/i, 'USD'],
  [/^(?:원|韩元|韓元|KRW\b|won\b)/i, 'KRW'],
  [/^(?:円|日元|엔|JPY\b|yen\b)/i, 'JPY'],
  [/^(?:%|％|percent\b|퍼센트|프로)/i, 'pct'],
  [/^折/, 'zhe'],
  [/^(?:天|days?\b|일(?!본))/i, 'day'],
  [/^(?:周|星期|weeks?\b|주(?!문))/i, 'week'],
  [/^(?:号|號)/, 'dom'],
  [/^月/, 'mon'],
];
const PREFIX_CUR: [RegExp, string][] = [
  [/[¥￥]\s*$/, 'CNY'],
  [/\$\s*$/, 'USD'],
  [/₩\s*$/, 'KRW'],
  [/€\s*$/, 'EUR'],
];

function unitAt(rest: string): string {
  const r = rest.replace(/^\s*(?:\/\s*)?/, '');
  for (const [re, u] of UNITS) if (re.test(r)) return u;
  return '';
}

const CN_DIGIT: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const CN_UNIT: Record<string, number> = { 十: 10, 百: 100, 千: 1000, 万: 1e4, 萬: 1e4 };

/** 五百 → 500, 三百五十 → 350, 一千二 → 1200, 十五 → 15, 两万 → 20000, 九 → 9. NaN when not a numeral. */
export function cnNumber(s: string): number {
  let total = 0,
    section = 0,
    digit = -1,
    lastUnit = 1,
    zero = false;
  for (const ch of s) {
    if (ch in CN_DIGIT) {
      if (CN_DIGIT[ch] === 0) zero = true;
      // 九五(折) = 95: digits in a row read positionally
      digit = digit > 0 ? digit * 10 + CN_DIGIT[ch] : CN_DIGIT[ch];
    } else if (ch in CN_UNIT) {
      const u = CN_UNIT[ch];
      if (u === 1e4) {
        total += (section + (digit < 0 ? 0 : digit)) * u;
        section = 0;
      } else section += (digit < 0 ? 1 : digit) * u;
      digit = -1;
      lastUnit = u;
      zero = false;
    } else return NaN;
  }
  // 一千二 = 1200: a trailing bare digit right after a unit is one order below it (一百零五 = 105 is not)
  if (digit >= 0) section += lastUnit >= 100 && !zero ? digit * (lastUnit / 10) : digit;
  return total + section;
}

/**
 * Numbers with units, in order (deduped on number + unit).
 * "¥12.5/个" → 12.5 CNY · "500 个" → 500 pcs · "五百件" → 500 pcs · "九折" → 9 zhe · "10%" → 10 pct · "15 天" → 15 day.
 * Chinese numerals are only read when a unit follows (so 一起 / 一下 / 万一 stay words), and 一 / 两 + 个 is skipped (「一个答复」 is not a quantity).
 */
export function factsIn(text: string): NumFact[] {
  const s0 = toHalfWidth(text || '');
  const s = s0.replace(/(\d)[,'’\u2009\u202F\u00A0](?=\d{3}(?!\d))/g, '$1');
  const out: NumFact[] = [];
  const push = (n: string, unit: string, t: string) => {
    if (!out.some((f) => f.n === n && f.unit === unit)) out.push({ n, unit, text: t.trim() });
  };
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*(万|萬|만|千|천|亿|億|억|[kK](?![a-zA-Z]))?/g)) {
    const n = canon(Number(m[1]) * (m[2] ? MULT[m[2]] : 1));
    const before = s.slice(0, m.index);
    const rest = s.slice(m.index! + m[0].length);
    let unit = PREFIX_CUR.find(([re]) => re.test(before))?.[1] ?? '';
    if (!unit) unit = unitAt(rest);
    push(n, unit, m[0] + rest.slice(0, 3));
  }
  for (const m of s.matchAll(/([零〇一二两兩三四五六七八九十百千万萬]+)(?=\s*(?:个月|个|件|只|箱|套|元|块|天|周|星期|折|号|月|%|美元|韩元))/g)) {
    const v = cnNumber(m[1]);
    if (!Number.isFinite(v) || v <= 0) continue;
    const unit = unitAt(s.slice(m.index! + m[0].length));
    if (v <= 2 && /^[一两兩二]$/.test(m[1]) && (unit === 'pcs' || unit === 'mon')) continue;
    push(canon(v), unit, m[0] + s.slice(m.index! + m[0].length, m.index! + m[0].length + 2));
  }
  return out;
}

/** f is matched by any of `pool` (same number; units equal, or either side has no unit). */
const factIn = (f: NumFact, pool: NumFact[]) => pool.some((g) => g.n === f.n && (g.unit === f.unit || !g.unit || !f.unit));

/**
 * Commitment-bearing terms. A group the rewrite mentions but the draft does not is a new commitment
 * (unless the sender used it earlier); synonyms within a group count as the same term.
 */
export const COMMITMENT_TERMS: { id: string; re: RegExp }[] = [
  { id: 'moq', re: /\bMOQ\b|起订|最低订量|최소\s*주문|minimum\s+order/i },
  { id: 'fob', re: /\bFOB\b/i },
  { id: 'cif', re: /\bCIF\b/i },
  { id: 'exw', re: /\bEXW\b|出厂价/i },
  { id: 'ddp', re: /\bDDP\b|包税|双清/i },
  { id: 'free_shipping', re: /包邮|免运费|运费(?:我们|由我们|我方)[出承担付]|무료\s*배송|배송비\s*무료|free\s+shipping/i },
  { id: 'tax_included', re: /含税|부가세\s*포함|VAT\s+included|tax\s+included/i },
  { id: 'deposit', re: /定金|订金|预付|선금|계약금|deposit|prepay/i },
  { id: 'payment_terms', re: /账期|月结|후불|\bnet\s*\d+\b/i },
  { id: 'exclusive', re: /独家|독점|exclusive/i },
  { id: 'guarantee', re: /保证|保障|包退|包换|退换|退款|보장|환불|교환|guarantee|refund/i },
  { id: 'free', re: /免费|赠送|送您|(?<!배송비\s*)무료(?!\s*배송)|free\s+of\s+charge|complimentary/i },
  { id: 'discount', re: /优惠|折扣|让利|返点|降价|할인|discount|rebate/i },
];
export const termsIn = (text: string) => COMMITMENT_TERMS.filter((t) => t.re.test(toHalfWidth(text || ''))).map((t) => t.id);

/** Fact-level diff: facts the rewrite adds / the draft loses (unit changes count both ways), and commitment terms added / dropped. */
export function factDiff(draft: string, rewrite: string) {
  const a = factsIn(draft);
  const b = factsIn(rewrite);
  const ta = termsIn(draft);
  const tb = termsIn(rewrite);
  return {
    added: b.filter((f) => !factIn(f, a)),
    missing: a.filter((f) => !factIn(f, b)),
    termsAdded: tb.filter((t) => !ta.includes(t)),
    termsDropped: ta.filter((t) => !tb.includes(t)),
  };
}

const clauseWhere = (text: string, pred: (c: string) => boolean, fallback: string) => clauses(text).find(pred) ?? fallback;

/**
 * Merge the model's new commitments with deterministic checks (§7.6):
 * - a number (with its unit) or a commitment term the rewrite adds becomes a new commitment (its clause),
 *   unless the model already listed it or the sender stated it earlier in the conversation (a restatement);
 * - a number of the draft the rewrite drops or changes (e.g. 300 个 → 300 箱), or a commitment term it drops,
 *   becomes a changed key fact (its draft clause).
 * `alreadyStated` takes the sender's earlier message texts (bare canonical numbers also work).
 */
export function commitmentCheck(
  draft: string,
  rewrite: string,
  modelCommitments: string[] = [],
  alreadyStated: string[] = [],
): { newCommitments: string[]; keyFactsChanged: string[] } {
  const newCommitments: string[] = [];
  for (const c of modelCommitments.map((s) => String(s).trim()).filter(Boolean)) if (!newCommitments.includes(c)) newCommitments.push(c);
  const stated = alreadyStated.flatMap((t) => factsIn(String(t)));
  const statedTerms = new Set(alreadyStated.flatMap((t) => termsIn(String(t))));
  const modelFacts = newCommitments.flatMap((c) => factsIn(c));
  const modelTerms = new Set(newCommitments.flatMap((c) => termsIn(c)));
  const add = (list: string[], clause: string) => {
    if (clause && !list.includes(clause)) list.push(clause);
  };

  const { added, missing, termsAdded, termsDropped } = factDiff(draft, rewrite);
  for (const f of added) {
    if (factIn(f, stated)) continue;
    if (modelFacts.some((g) => g.n === f.n)) continue;
    add(newCommitments, clauseWhere(rewrite, (c) => factIn(f, factsIn(c)), f.text));
  }
  for (const t of termsAdded) {
    if (statedTerms.has(t) || modelTerms.has(t)) continue;
    const re = COMMITMENT_TERMS.find((x) => x.id === t)!.re;
    const clause = clauseWhere(rewrite, (c) => re.test(toHalfWidth(c)), '');
    // the same clause may already be listed because of a number in it
    if (clause) add(newCommitments, clause);
  }

  const keyFactsChanged: string[] = [];
  for (const f of missing) add(keyFactsChanged, clauseWhere(draft, (c) => factIn(f, factsIn(c)), f.text));
  for (const t of termsDropped) {
    const re = COMMITMENT_TERMS.find((x) => x.id === t)!.re;
    add(keyFactsChanged, clauseWhere(draft, (c) => re.test(toHalfWidth(c)), ''));
  }
  return { newCommitments, keyFactsChanged };
}
