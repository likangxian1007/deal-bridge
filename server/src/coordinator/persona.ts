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

/** True when `text` restates an existing fact (any status, rejected included) or a deleted suggestion. */
/** Terms a fact is about: quoted words such as 「编码」 / "PR". */
export const quotedTerms = (s: string) => [...s.matchAll(/[「『“"]([^」』”"]{1,24})[」』”"]/g)].map((m) => normText(m[1])).filter(Boolean);

export function isDuplicateFact(text: string, existing: Pick<PersonaFact, 'text'>[], tombstones: string[] = []): boolean {
  const t = normText(text);
  if (!t) return true;
  const terms = quotedTerms(text);
  return [...existing.map((f) => f.text), ...tombstones].some((o) => {
    const n = normText(o);
    if (!n) return false;
    if (n === t) return true;
    // two facts about the same quoted term (「编码」 / 「编码本」) are the same suggestion
    const ot = quotedTerms(o);
    if (terms.some((a) => ot.some((b) => a.includes(b) || b.includes(a)))) return true;
    if (Math.min(n.length, t.length) >= 4 && (n.includes(t) || t.includes(n))) return true;
    return similarity(n, t) >= 0.7;
  });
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
      `## What 言外 already knows or was told is wrong (do NOT repeat, rephrase or contradict-suggest these)`,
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
      if (isDuplicateFact(text, [...existing, ...added], tomb)) continue;
      added.push(makeFact({ kind, text, source: 'inferred', status: 'pending', visibleTo: 'self', fromConvId: convId, evidenceMsgIds: evidence }));
    }
    if (!added.length) return [];
    const fresh = store.user(userId)!;
    fresh.persona = [...(fresh.persona ?? []), ...added];
    store.putUser(fresh);
    // a suggestion about you is shown to you only
    sendTo(userId, { type: 'user', user: publicUser(fresh, userId) });
    for (const f of added)
      logEvent({ name: 'persona.fact_suggested', userId, convId, data: { factId: f.id, kind: f.kind, text: f.text, evidence: f.evidenceMsgIds } });
    return added;
  } finally {
    running.delete(key);
  }
}
