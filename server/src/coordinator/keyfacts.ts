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

/**
 * Merge the model's new commitments with deterministic number changes:
 * any number added by the rewrite that no listed commitment mentions becomes a commitment (its clause);
 * any number of the draft missing from the rewrite becomes a changed key fact (its draft clause).
 */
export function commitmentCheck(
  draft: string,
  rewrite: string,
  modelCommitments: string[] = [],
  /** numbers the sender already stated earlier in the conversation: restating them is not a new commitment */
  alreadyStated: string[] = [],
): { newCommitments: string[]; keyFactsChanged: string[] } {
  const newCommitments = modelCommitments.map((s) => String(s).trim()).filter(Boolean);
  const { added, missing } = numberDiff(draft, rewrite);
  for (const n of added) {
    if (alreadyStated.includes(n)) continue;
    if (newCommitments.some((c) => extractNumbers(c).includes(n))) continue;
    const clause = clauseWith(rewrite, n);
    if (!newCommitments.includes(clause)) newCommitments.push(clause);
  }
  const keyFactsChanged: string[] = [];
  for (const n of missing) {
    const clause = clauseWith(draft, n);
    if (!keyFactsChanged.includes(clause)) keyFactsChanged.push(clause);
  }
  return { newCommitments, keyFactsChanged };
}
