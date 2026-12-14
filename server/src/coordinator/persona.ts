// 「言外眼中的你」 (design §7.0): what 言外 understands about each person, across conversations.
// Facts are model context only. Inferred facts are proposals: pending until the owner confirms them.
import { config, llmConfigured } from '../config.js';
import { chatJSON } from '../llm.js';
import { logEvent, newId, store } from '../store.js';
import { publicUser, sendTo } from '../hub.js';
import { PERSONA_SYSTEM } from './prompts.js';
import { langName } from './context.js';
import type { GlossaryEntry, Message, PersonaFact, PersonaFactKind, User } from '../../../shared/types.js';

export const PERSONA_KINDS: PersonaFactKind[] = ['role', 'domain', 'project', 'term', 'style'];

export const confirmedFacts = (u: User | undefined) => (u?.persona ?? []).filter((f) => f.status === 'confirmed');

export function makeFact(p: Pick<PersonaFact, 'kind' | 'text'> & Partial<PersonaFact>): PersonaFact {
  const now = Date.now();
  return {
    id: p.id ?? 'pf_' + newId(),
    kind: p.kind,
    text: p.text.trim(),
    source: p.source ?? 'self',
    fromConvId: p.fromConvId,
    evidenceMsgIds: p.evidenceMsgIds,
    status: p.status ?? 'confirmed',
    visibleTo: p.visibleTo ?? 'self',
    createdAt: p.createdAt ?? now,
    updatedAt: p.updatedAt ?? now,
    ...(p.supersedes ? { supersedes: p.supersedes } : {}),
    ...(p.replacedBy ? { replacedBy: p.replacedBy } : {}),
  };
}

// ---------------------------------------------------------------- dedupe

const normText = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\s\p{P}\p{S}]+/gu, '');

function bigrams(s: string): string[] {
  if (s.length < 2) return [s];
  const out: string[] = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

/** Dice coefficient over character bigrams of the normalised texts (works for CJK and Latin alike). */
export function similarity(a: string, b: string): number {
  const x = normText(a);
  const y = normText(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const bx = bigrams(x);
  const by = bigrams(y);
  const pool = new Map<string, number>();
  for (const g of by) pool.set(g, (pool.get(g) ?? 0) + 1);
  let hits = 0;
  for (const g of bx) {
    const n = pool.get(g) ?? 0;
    if (n > 0) {
      hits++;
      pool.set(g, n - 1);
    }
  }
  return (2 * hits) / (bx.length + by.length);
}

/** Terms a fact is about: quoted words such as 「编码」 / "PR". */
export const quotedTerms = (s: string) => [...s.matchAll(/[「『“"]([^」』”"]{1,24})[」』”"]/g)].map((m) => normText(m[1])).filter(Boolean);

/** Near-identical texts only: a lower bar would swallow real updates such as 硕士生 → 博士生 (Dice ≈ 0.71). */
export const DUPLICATE_SIMILARITY = 0.9;

/** Same statement (any status, rejected included) — never suggest it again. */
function sameStatement(text: string, other: string): boolean {
  const t = normText(text);
  const n = normText(other);
  if (!t || !n) return false;
  if (n === t) return true;
  // two facts about the same quoted term (「编码」 / 「编码本」) are the same suggestion
  const terms = quotedTerms(text);
  const ot = quotedTerms(other);
  if (terms.some((a) => ot.some((b) => a.includes(b) || b.includes(a)))) return true;
  // one contains the other after normalisation ("复旦研究生" ⊂ "复旦研究生，做跨文化沟通")
  if (Math.min(n.length, t.length) >= 4 && (n.includes(t) || t.includes(n))) return true;
  return similarity(n, t) >= DUPLICATE_SIMILARITY;
}

/** True when `text` restates an existing fact (any status, rejected included) or a deleted suggestion. */
export function isDuplicateFact(text: string, existing: Pick<PersonaFact, 'text'>[], tombstones: string[] = []): boolean {
  if (!normText(text)) return true;
  return [...existing.map((f) => f.text), ...tombstones].some((o) => sameStatement(text, o));
}

// ---- updates: same kind, same frame, a key token changed (role / degree word, number, org name)

const KEY_WORDS = [
  // zh
  '本科生', '本科', '硕士生', '硕士', '博士生', '博士后', '博士', '研究生', '大学生', '学生', '教授', '副教授', '讲师', '助教', '博导',
  '采购', '销售', '买手', '运营', '客服', '设计师', '工程师', '程序员', '产品经理', '经理', '总监', '主管', '实习生', '店主', '老板', '创始人', '研究员', '分析师', '老师', '记者',
  '大一', '大二', '大三', '大四', '研一', '研二', '研三', '博一', '博二', '博三',
  // ko
  '학부생', '학사', '석사과정', '석사', '박사과정', '박사', '교수', '구매', '판매', '영업', '바이어', '디자이너', '엔지니어', '인턴', '대표',
  // ja
  '学部生', '修士', '院生', '営業', '購買', 'エンジニア', 'デザイナー', 'インターン',
  // en (normalised: lower case, no spaces)
  'bachelor', 'undergrad', 'undergraduate', 'master', 'masters', 'phd', 'doctoral', 'postdoc', 'student', 'professor', 'lecturer',
  'buyer', 'seller', 'sales', 'purchasing', 'procurement', 'manager', 'director', 'engineer', 'designer', 'developer', 'intern', 'founder', 'analyst',
].map((w) => normText(w));
const ORG_MARK = /(大学|大學|学院|公司|集团|研究所|银行|医院|대학교|대학|회사|会社|株式会社|university|college|institute|inc|corp|ltd|labs?)/u;

/** Spans [start, end) in `s` of key tokens: role / degree words, numbers, org names (word before an org suffix). */
function keySpans(s: string): [number, number][] {
  const out: [number, number][] = [];
  for (const w of KEY_WORDS) {
    let i = s.indexOf(w);
    while (i >= 0) {
      out.push([i, i + w.length]);
      i = s.indexOf(w, i + 1);
    }
  }
  for (const m of s.matchAll(/\d+(?:\.\d+)?/g)) out.push([m.index!, m.index! + m[0].length]);
  for (const m of s.matchAll(new RegExp(ORG_MARK.source, 'gu'))) out.push([Math.max(0, m.index! - 6), m.index! + m[0].length]);
  return out;
}

/**
 * Does `b` look like `a` with a key token changed? Both normalised. The shared prefix + suffix must cover most
 * of the shorter text, the differing middles must be short, and at least one of them must touch a key token
 * (硕士生 → 博士生, 采购 → 销售, 3 年 → 5 年, 复旦大学 → 同济大学).
 */
export function keyTokenChanged(a: string, b: string): boolean {
  if (!a || !b || a === b) return false;
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  const da: [number, number] = [p, a.length - s];
  const db: [number, number] = [p, b.length - s];
  const lenA = da[1] - da[0];
  const lenB = db[1] - db[0];
  if (lenA <= 0 || lenB <= 0) return false; // pure insertion / deletion: containment, handled as a duplicate
  if (p + s < 0.5 * Math.min(a.length, b.length) || Math.max(lenA, lenB) > 12) return false;
  const touches = (str: string, [x, y]: [number, number]) => keySpans(str).some(([k0, k1]) => k0 < y && k1 > x);
  return touches(a, da) || touches(b, db);
}

export type FactVerdict = { action: 'duplicate'; of?: string } | { action: 'update'; supersedes: string } | { action: 'new' };

/**
 * How to treat a newly inferred fact:
 * - duplicate: restates any existing fact (rejected ones included) or a tombstone → never suggest it;
 * - update: same kind as a confirmed / pending fact and differs from it on a key token → pending, supersedes it;
 * - new: otherwise.
 */
export function classifyFact(
  f: Pick<PersonaFact, 'kind' | 'text'>,
  existing: Pick<PersonaFact, 'id' | 'kind' | 'text' | 'status'>[],
  tombstones: string[] = [],
): FactVerdict {
  const t = normText(f.text);
  if (!t) return { action: 'duplicate' };
  for (const o of existing) if (sameStatement(f.text, o.text)) return { action: 'duplicate', of: o.id };
  if (tombstones.some((o) => sameStatement(f.text, o))) return { action: 'duplicate' };
  let best: { id: string; sim: number } | undefined;
  for (const o of existing) {
    if (o.kind !== f.kind || o.status === 'rejected') continue;
    const n = normText(o.text);
    if (!keyTokenChanged(n, t)) continue;
    const sim = similarity(n, t);
    if (!best || sim > best.sim) best = { id: o.id, sim };
  }
  return best ? { action: 'update', supersedes: best.id } : { action: 'new' };
}

/**
 * The owner sets a fact's status. Confirming an update (`supersedes`) retires the fact it replaces: that one
 * becomes rejected with `replacedBy`, so it stops feeding the model and is never suggested again.
 * Returns the facts that changed besides `f`.
 */
export function setFactStatus(u: User, f: PersonaFact, status: PersonaFact['status'], now = Date.now()): PersonaFact[] {
  f.status = status;
  f.updatedAt = now;
  const changed: PersonaFact[] = [];
  if (status === 'confirmed' && f.supersedes) {
    const old = (u.persona ?? []).find((x) => x.id === f.supersedes && x.id !== f.id);
    if (old && old.status !== 'rejected') {
      old.status = 'rejected';
      old.replacedBy = f.id;
      old.updatedAt = now;
      changed.push(old);
    }
  }
  return changed;
}

/**
 * Does `output` quote one of `privateFacts`? True when it shares a run of ≥ n normalised characters with a
 * private fact that is not also in `allowed` (the material the reader already sees, e.g. the original
 * message). Same-language check only: a defence in depth behind the prompt rules and the structural filter.
 */
export function quotesPrivate(output: string, privateFacts: string[], allowed = '', n = 8): boolean {
  const o = normText(output);
  if (!o || !privateFacts.length) return false;
  const a = normText(allowed);
  for (const f of privateFacts) {
    const t = normText(f);
    if (t.length < n) {
      if (t.length >= 5 && o.includes(t) && !a.includes(t)) return true;
      continue;
    }
    for (let i = 0; i + n <= t.length; i++) {
      const g = t.slice(i, i + n);
      if (o.includes(g) && !a.includes(g)) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- voice hotwords

/**
 * ASR hotwords for a speaker (design §7.5): terms from their confirmed `term` / `domain` facts plus the
 * conversation glossary. "常用词：SNA（社会网络分析）、信效度" → SNA, 信效度; "说「编码」时指 coding" → 编码.
 */
export function hotwordsFrom(facts: PersonaFact[], glossary: GlossaryEntry[] = [], max = 50): string[] {
  const out: string[] = [];
  const add = (w: string) => {
    const s = w.trim().replace(/^["'“”‘’「」『』]+|["'“”‘’「」『』]+$/g, '');
    if (s && s.length <= 24 && !out.some((o) => o.toLowerCase() === s.toLowerCase())) out.push(s);
  };
  for (const f of facts) {
    if (f.status !== 'confirmed' || (f.kind !== 'term' && f.kind !== 'domain')) continue;
    // drop a short leading label such as "常用词：" / "Terms:"
    const body = f.text.replace(/^[^:：]{1,8}[:：]\s*/, '');
    for (const piece of body.split(/[、，,;；/|]/)) {
      const quoted = [...piece.matchAll(/[「『“"]([^」』”"]{1,16})[」』”"]/g)].map((m) => m[1]);
      if (quoted.length) {
        quoted.forEach(add);
        continue;
      }
      const head = piece.replace(/[（(][^）)]*[）)]/g, '').split(/[=＝:：]/)[0];
      add(head);
    }
  }
  for (const g of glossary) if (!g.removed) add(g.term);
  return out.slice(0, max);
}

// ---------------------------------------------------------------- inference

const EVERY = 5;
const DEBOUNCE_MS = 8_000;
const counters = new Map<string, number>(); // convId|userId -> messages since the last inference
const timers = new Map<string, NodeJS.Timeout>();
const running = new Set<string>();

/** Called for every new message: every ~5 messages per author per conversation, infer (debounced). */
export function notePersonaActivity(m: Message) {
  if (!llmConfigured() || m.authorId === 'system') return;
  const conv = store.conversation(m.convId);
  if (!conv || (conv.settings.condition ?? 'B') !== 'B') return;
  const key = `${m.convId}|${m.authorId}`;
  const n = (counters.get(key) ?? 0) + 1;
  counters.set(key, n);
  if (n < EVERY) return;
  clearTimeout(timers.get(key));
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key);
      counters.set(key, 0);
      inferPersona(m.convId, m.authorId).catch((e) => console.error('[persona]', e?.message || e));
    }, DEBOUNCE_MS),
  );
}

interface PersonaOut {
  facts?: { kind?: string; text?: string; evidence?: string[]; evidence_ids?: string[] }[];
}

/** Ask the model for at most 3 new facts about `userId`, from their own recent messages in `convId` only. */
export async function inferPersona(convId: string, userId: string): Promise<PersonaFact[]> {
  const key = `${convId}|${userId}`;
  if (running.has(key)) return [];
  const conv = store.conversation(convId);
  const u = store.user(userId);
  if (!conv || !u) return [];
  const mine = store
    .messages(convId)
    .filter((m) => m.authorId === userId)
    .slice(-20);
  if (!mine.length) return [];
  running.add(key);
  try {
    const existing = u.persona ?? [];
    const user = [
      `## Person`,
      `${u.name}, native ${langName(u.nativeLang)}. Write every fact "text" in ${langName(u.nativeLang)}.`,
      '',
      `## What 言外 already knows or was told is wrong (do NOT repeat or rephrase these; never re-propose a [rejected] one. If the messages clearly show a [confirmed] fact is now OUTDATED — e.g. a new degree, role or employer — you may propose the updated fact in the same kind)`,
      existing.length ? existing.map((f) => `- [${f.kind}] [${f.status}] ${f.text}`).join('\n') : '(nothing yet)',
      '',
      `## ${u.name}'s own recent messages in one conversation (the ONLY evidence you may use)`,
      mine.map((m) => `[${m.id}] ${m.original.text}`).join('\n'),
    ].join('\n');
    const out = await chatJSON<PersonaOut>({ system: PERSONA_SYSTEM, user, model: config.llm.fastModel, effort: 'off', maxTokens: 800 });
    const validIds = new Set(mine.map((m) => m.id));
    const tomb = store.personaTombstones(userId);
    const added: PersonaFact[] = [];
    for (const f of (out?.facts ?? []).slice(0, 3)) {
      const kind = PERSONA_KINDS.includes(f?.kind as PersonaFactKind) ? (f!.kind as PersonaFactKind) : null;
      const text = String(f?.text ?? '').trim();
      const evidence = (f?.evidence ?? f?.evidence_ids ?? []).map(String).filter((id) => validIds.has(id));
      if (!kind || !text || text.length > 120 || !evidence.length) continue;
      const verdict = classifyFact({ kind, text }, [...existing, ...added], tomb);
      if (verdict.action === 'duplicate') continue;
      // an update of an existing fact (硕士生 → 博士生) is a pending suggestion that names what it replaces
      const supersedes = verdict.action === 'update' ? verdict.supersedes : undefined;
      if (supersedes && added.some((a) => a.supersedes === supersedes)) continue;
      added.push(makeFact({ kind, text, source: 'inferred', status: 'pending', visibleTo: 'self', fromConvId: convId, evidenceMsgIds: evidence, supersedes }));
    }
    if (!added.length) return [];
    const fresh = store.user(userId)!;
    fresh.persona = [...(fresh.persona ?? []), ...added];
    store.putUser(fresh);
    // a suggestion about you is shown to you only
    sendTo(userId, { type: 'user', user: publicUser(fresh, userId) });
    for (const f of added)
      logEvent({ name: 'persona.fact_suggested', userId, convId, data: { factId: f.id, kind: f.kind, text: f.text, evidence: f.evidenceMsgIds, supersedes: f.supersedes } });
    return added;
  } finally {
    running.delete(key);
  }
}
