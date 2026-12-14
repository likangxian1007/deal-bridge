// 言外: the invisible per-conversation coordinator.
// Event-driven capabilities sharing one conversation memory (design §7):
//   pre-send check · personalised rendering · misunderstanding detection · private Q&A · (voice, see ../voice)
import { config } from '../config.js';
import { chat, chatJSON } from '../llm.js';
import { logEvent, newId, store } from '../store.js';
import { broadcastConversation, broadcastMessage, sendInsight } from '../hub.js';
import { ASK_SYSTEM, MISUNDERSTANDING_SYSTEM, PRECHECK_SYSTEM, RENDER_SYSTEM, SUMMARY_SYSTEM } from './prompts.js';
import { explainPolicy, langName, memoryBlock, membersOf, messageLine, recentBlock, relationLine } from './context.js';
import { guessLang } from './lang.js';
import { alignKeyFacts, cleanKeyFacts, commitmentCheck, extractNumbers } from './keyfacts.js';
import { confirmedFacts, notePersonaActivity } from './persona.js';
import {
  type Annotation,
  type AnnotationKind,
  type Confidence,
  type Conversation,
  type GlossaryEntry,
  type Insight,
  type Message,
  type PrecheckResult,
  type Rendering,
  type User,
} from '../../../shared/types.js';

const KINDS: AnnotationKind[] = ['slang', 'term', 'culture', 'tone', 'honorific', 'subtext'];
const CONF: Confidence[] = ['high', 'medium', 'low'];
export const asKind = (k: any): AnnotationKind => (KINDS.includes(k) ? k : k === 'idiom' ? 'culture' : k === 'implied' ? 'subtext' : 'culture');
export const asConf = (c: any): Confidence => (CONF.includes(c) ? c : 'medium');

type Hook = (m: Message) => void | Promise<void>;
const afterRenderHooks: Hook[] = [];
/** Voice module registers TTS synthesis here. */
export function onRendered(h: Hook) {
  afterRenderHooks.push(h);
}

// ---------------------------------------------------------------- rendering

interface RenderOut {
  source_lang?: string;
  langs?: string[];
  key_facts?: { kind: string; value: string; source?: string }[];
  renderings?: {
    recipient_id: string;
    text: string;
    register?: string;
    register_note?: string | null;
    persona_note?: string | null;
    key_facts?: { source?: string; value?: string; target?: string }[];
    annotations?: {
      kind: string;
      anchor: string;
      source?: string;
      title?: string;
      short?: string;
      detail?: string | null;
      example?: string | null;
      pronunciation?: string | null;
      readings?: { meaning: string; confidence: string }[];
      glossary_term?: string | null;
    }[];
  }[];
  glossary_candidates?: {
    term: string;
    lang?: string;
    kind?: string;
    meanings?: Record<string, string>;
    note?: string | null;
  }[];
}

export function locate(text: string, anchor: string): [number, number] {
  if (!anchor) return [-1, -1];
  let i = text.indexOf(anchor);
  if (i < 0) i = text.toLowerCase().indexOf(anchor.toLowerCase());
  return i < 0 ? [-1, -1] : [i, i + anchor.length];
}

function targetsFor(conv: Conversation, m: Message, srcLang: string): User[] {
  return membersOf(conv).filter((u) => u.id !== m.authorId && u.nativeLang !== srcLang);
}

export async function renderMessage(m: Message): Promise<void> {
  const conv = store.conversation(m.convId);
  if (!conv) return;
  const author = store.user(m.authorId);
  if (!author) return;
  const guess = guessLang(m.original.text);
  m.original.lang ??= guess;

  // mark recipients
  for (const u of membersOf(conv)) {
    if (u.id === m.authorId) continue;
    m.renderings[u.id] =
      u.nativeLang === guess
        ? { recipientId: u.id, lang: u.nativeLang, status: 'same-lang', annotations: [] }
        : { recipientId: u.id, lang: u.nativeLang, status: 'pending', annotations: [] };
  }
  broadcastMessage(m);

  const targets = targetsFor(conv, m, guess);
  if (!targets.length) {
    afterRender(m);
    return;
  }

  const condition = conv.settings.condition ?? 'B';
  if (condition !== 'B') {
    await baselineRender(m, targets, condition);
    broadcastMessage(m);
    afterRender(m);
    return;
  }

  const recipientsBlock = targets
    .map(
      (u) =>
        `- recipient_id=${u.id} (${u.name}): translate into ${langName(u.nativeLang)}. ${relationLine(author, u)}.\n  Annotation policy: ${explainPolicy(u, guess)}`,
    )
    .join('\n');
  const memberLangs = [...new Set(membersOf(conv).map((u) => u.nativeLang))].join(', ');
  const user = [
    memoryBlock(conv, { upToId: m.id }),
    '',
    `## NEW message to render`,
    messageLine(m),
    m.sentVia === 'voice' ? '(This was spoken and auto-cleaned from voice; keep it natural and spoken in tone.)' : '',
    m.senderNote ? `(Sender's note to everyone: ${m.senderNote})` : '',
    '',
    `## Sender`,
    `${author.name}, native ${author.nativeLang} (write register_note in ${langName(author.nativeLang)})`,
    '',
    `## Recipients`,
    recipientsBlock,
    '',
    `Member languages for glossary meanings: ${memberLangs}`,
  ]
    .filter((l) => l !== '')
    .join('\n');

  // quick pass: a short contextual translation arrives in ~1-2 s, the annotated rendering follows
  const full = chatJSON<RenderOut>({ system: RENDER_SYSTEM, user, effort: config.renderEffort, maxTokens: 6000 });
  let fullDone = false;
  quickRender(conv, m, author, targets)
    .then((quick) => {
      if (fullDone || !quick) return;
      for (const u of targets) {
        const t = quick[u.id];
        if (t && m.renderings[u.id]?.status === 'pending')
          m.renderings[u.id] = { recipientId: u.id, lang: u.nativeLang, status: 'done', text: t, annotations: [], refining: true };
      }
      broadcastMessage(m);
    })
    .catch(() => {});
  try {
    const out = await full;
    fullDone = true;
    applyRender(conv, m, out, targets);
  } catch (e: any) {
    fullDone = true;
    console.error('[render] failed', e?.message);
    const quickOnes = targets.filter((u) => m.renderings[u.id]?.refining);
    for (const u of quickOnes) m.renderings[u.id] = { ...m.renderings[u.id], refining: false, fallback: true };
    await fallbackRender(m, targets.filter((u) => !quickOnes.includes(u)), e?.message || String(e));
  }
  broadcastMessage(m);
  afterRender(m);
}

function applyRender(conv: Conversation, m: Message, out: RenderOut, targets: User[]) {
  const src = (out.source_lang || m.original.lang || '').toLowerCase().slice(0, 2);
  if (src) m.original.lang = src;
  if (out.langs?.length) m.original.langs = out.langs;

  // glossary first so annotations can link to entries
  const collected = conv.settings.autoCollectGlossary ? collectGlossary(conv, m, out.glossary_candidates ?? []) : [];
  if (collected.length) m.collected = collected;

  // key facts of the original (§7.6); each rendering's alignment is verified deterministically below
  const keyFacts = cleanKeyFacts(out.key_facts);
  m.keyFacts = keyFacts.length ? keyFacts : undefined;

  const byId = new Map((out.renderings ?? []).map((r) => [r.recipient_id, r]));
  for (const u of targets) {
    const r = byId.get(u.id);
    const slot = m.renderings[u.id];
    if (u.nativeLang === src) {
      m.renderings[u.id] = { recipientId: u.id, lang: u.nativeLang, status: 'same-lang', annotations: [] };
      continue;
    }
    if (!r?.text) {
      m.renderings[u.id] = { ...slot, status: 'error', error: 'model returned no rendering' };
      continue;
    }
    const annotations: Annotation[] = (r.annotations ?? [])
      .filter((a) => a && a.anchor)
      .map((a) => {
        const [start, end] = locate(r.text, a.anchor);
        const g = a.glossary_term
          ? conv.glossary.find((x) => !x.removed && x.term.toLowerCase() === a.glossary_term!.toLowerCase())
          : undefined;
        return {
          id: newId(),
          kind: asKind(a.kind),
          anchor: start >= 0 ? r.text.slice(start, end) : a.anchor,
          start,
          end,
          source: a.source || '',
          title: a.title || '',
          explanation: {
            short: a.short || '',
            detail: a.detail || undefined,
            example: a.example || undefined,
            pronunciation: a.pronunciation || undefined,
          },
          readings: (a.readings ?? []).filter((x) => x?.meaning).map((x) => ({ meaning: x.meaning, confidence: asConf(x.confidence) })),
          glossaryId: g?.id,
          visibility: 'self',
        } satisfies Annotation;
      });
    const aligned = keyFacts.length ? alignKeyFacts(keyFacts, r.text, Array.isArray(r.key_facts) ? r.key_facts : []) : undefined;
    m.renderings[u.id] = {
      recipientId: u.id,
      lang: u.nativeLang,
      status: 'done',
      text: r.text,
      register: r.register || undefined,
      registerNote: r.register_note || undefined,
      personaNote: r.persona_note?.trim() || undefined,
      keyFacts: aligned,
      annotations,
      modelVersion: config.llm.model,
    };
    const bad = aligned?.filter((k) => !k.ok) ?? [];
    if (bad.length)
      logEvent({
        name: 'keyfacts.mismatch_flagged',
        userId: m.authorId,
        convId: m.convId,
        messageId: m.id,
        data: { recipientId: u.id, text: r.text, facts: bad.map((k) => ({ kind: k.kind, source: k.source, target: k.target })) },
      });
    logEvent({
      name: 'render.shown',
      userId: u.id,
      convId: m.convId,
      messageId: m.id,
      data: {
        original: m.original.text,
        text: r.text,
        register: r.register,
        annotations: annotations.length,
        kinds: annotations.map((a) => a.kind),
        personaNote: r.persona_note || undefined,
        keyFacts: aligned?.length,
        keyFactsOk: aligned ? aligned.every((k) => k.ok) : undefined,
        sentVia: m.sentVia,
        aiAssisted: Boolean(m.aiAssisted),
      },
    });
  }
  store.touch();
}

function collectGlossary(conv: Conversation, m: Message, cands: NonNullable<RenderOut['glossary_candidates']>): string[] {
  const added: string[] = [];
  for (const c of cands.slice(0, 4)) {
    const term = (c.term || '').trim();
    if (!term || term.length > 40) continue;
    const existing = conv.glossary.find((g) => g.term.toLowerCase() === term.toLowerCase());
    const meanings = c.meanings ?? {};
    if (existing) {
      if (existing.removed) continue; // a member deleted it: don't resurrect
      if (existing.lockedBy && !existing.suggestion) {
        existing.suggestion = { meanings, note: c.note || undefined, at: Date.now() };
      }
      continue;
    }
    const now = Date.now();
    const entry: GlossaryEntry = {
      id: newId(),
      term,
      lang: c.lang || m.original.lang || 'zh',
      kind: asKind(c.kind),
      meanings,
      note: c.note || undefined,
      source: 'ai',
      version: 1,
      history: [{ version: 1, term, meanings, note: c.note || undefined, editedBy: 'ai', at: now }],
      createdBy: 'ai',
      createdAt: now,
      updatedAt: now,
      fromMessageId: m.id,
    };
    conv.glossary.push(entry);
    added.push(term);
    logEvent({ name: 'glossary.auto_added', userId: 'ai', convId: conv.id, messageId: m.id, data: { term } });
  }
  if (added.length) {
    store.putConversation(conv);
    broadcastConversation(conv);
  }
  return added;
}

/** Confirmed role / domain facts as a short parenthetical for the quick pass (model context only). */
function roleLine(u: User): string {
  const facts = confirmedFacts(u).filter((f) => f.kind === 'role' || f.kind === 'domain');
  return facts.length ? ` (${facts.map((f) => f.text).join('; ')})` : '';
}

async function quickRender(conv: Conversation, m: Message, author: User, targets: User[]): Promise<Record<string, string> | null> {
  const ctx = recentBlock(conv, m.id, 6);
  const out = await chatJSON<Record<string, string>>({
    system:
      'Translate the NEW chat message for each recipient, using the recent messages only as context. Keep the speaker\'s tone, emoji and register appropriate to the relation. Translate slang by meaning, not letters. Return ONLY JSON mapping recipient_id to translation.',
    user: [
      `Recent messages:\n${ctx}`,
      `NEW message from ${author.name}${roleLine(author)}: ${m.original.text}`,
      `Recipients:\n${targets.map((u) => `- ${u.id}: ${langName(u.nativeLang)}; ${relationLine(author, u)}`).join('\n')}`,
    ].join('\n\n'),
    model: config.llm.fastModel,
    effort: 'off',
    maxTokens: 1200,
  });
  return out && typeof out === 'object' ? out : null;
}

/** Control conditions (docs/evaluation.md §2.1): A = plain MT, B' = same LLM without context/profiles. */
async function baselineRender(m: Message, targets: User[], condition: 'A' | "B'") {
  await Promise.all(
    targets.map(async (u) => {
      try {
        const text =
          condition === 'A' && config.deeplKey
            ? await deepl(m.original.text, u.nativeLang)
            : await chat({
                system:
                  condition === 'A'
                    ? `You are a plain machine translation engine. Translate the text into ${langName(u.nativeLang)} sentence by sentence, literally, without explanations. Output only the translation.`
                    : `Translate this chat message into ${langName(u.nativeLang)} naturally and accurately. Output only the translation.`,
                user: m.original.text,
                model: config.llm.fastModel,
                effort: 'off',
                maxTokens: 800,
              });
        m.renderings[u.id] = { recipientId: u.id, lang: u.nativeLang, status: 'done', text: text.trim(), annotations: [], modelVersion: condition === 'A' && config.deeplKey ? 'deepl' : config.llm.fastModel };
        logEvent({
          name: 'render.shown',
          userId: u.id,
          convId: m.convId,
          messageId: m.id,
          data: { original: m.original.text, text: text.trim(), annotations: 0, sentVia: m.sentVia, aiAssisted: Boolean(m.aiAssisted) },
        });
      } catch (e: any) {
        m.renderings[u.id] = { recipientId: u.id, lang: u.nativeLang, status: 'error', annotations: [], error: e?.message || String(e) };
      }
    }),
  );
  store.touch();
}

async function deepl(text: string, lang: string): Promise<string> {
  const target = ({ en: 'EN-US', zh: 'ZH', pt: 'PT-BR' } as Record<string, string>)[lang] ?? lang.toUpperCase();
  const host = config.deeplKey.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com';
  const res = await fetch(`${host}/v2/translate`, {
    method: 'POST',
    headers: { Authorization: `DeepL-Auth-Key ${config.deeplKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: [text], target_lang: target }),
  });
  if (!res.ok) throw new Error(`DeepL HTTP ${res.status}`);
  const data = (await res.json()) as any;
  return data.translations?.[0]?.text ?? '';
}

async function fallbackRender(m: Message, targets: User[], err: string) {
  // Design §11: show a plain translation marked as "context translation unavailable", retry later.
  await Promise.all(
    targets.map(async (u) => {
      try {
        const text = await chat({
          system: `Translate the chat message into ${langName(u.nativeLang)}. Output only the translation.`,
          user: m.original.text,
          model: config.llm.fastModel,
          effort: 'off',
          maxTokens: 800,
        });
        m.renderings[u.id] = { recipientId: u.id, lang: u.nativeLang, status: 'done', text: text.trim(), annotations: [], fallback: true };
      } catch {
        m.renderings[u.id] = { recipientId: u.id, lang: u.nativeLang, status: 'error', annotations: [], error: err };
      }
    }),
  );
  store.touch();
}

function afterRender(m: Message) {
  for (const h of afterRenderHooks) {
    Promise.resolve(h(m)).catch((e) => console.error('[hook]', e));
  }
}

// ---------------------------------------------------------------- misunderstanding

interface MisOut {
  suspected: boolean;
  confidence?: string;
  about_message_id?: string | null;
  topic?: string | null;
  misreader_id?: string | null;
  speaker_id?: string | null;
  to_misreader?: { text: string; suggestion?: string; suggestion_preview?: string } | null;
  to_speaker?: { text: string; suggestion?: string; suggestion_preview?: string } | null;
}

export async function detectMisunderstanding(m: Message) {
  const conv = store.conversation(m.convId);
  if (!conv || (conv.settings.condition ?? 'B') !== 'B') return;
  const recent = store.messages(conv.id);
  const idx = recent.findIndex((x) => x.id === m.id);
  const window = recent.slice(Math.max(0, idx - 6), idx);
  if (!window.some((x) => x.authorId !== m.authorId)) return; // nothing to misread

  const flagged = conv.nudgeKeys ?? [];
  const user = [
    memoryBlock(conv, { upToId: m.id }),
    '',
    `## NEW message`,
    messageLine(m),
    '',
    `## Already flagged (do not repeat)`,
    flagged.length ? flagged.join('\n') : '(none)',
  ].join('\n');

  let out: MisOut;
  try {
    out = await chatJSON<MisOut>({ system: MISUNDERSTANDING_SYSTEM, user, effort: 'low', maxTokens: 2000 });
  } catch (e: any) {
    console.error('[misunderstanding] failed', e?.message);
    return;
  }
  if (!out?.suspected || asConf(out.confidence) === 'low') return;
  const misreader = out.misreader_id ? store.user(out.misreader_id) : undefined;
  const speaker = out.speaker_id ? store.user(out.speaker_id) : undefined;
  if (!misreader || !speaker || misreader.id === speaker.id) return;
  // at most one hint per member pair per topic / per original message
  const pair = [misreader.id, speaker.id].sort().join('+');
  const about = out.about_message_id || '';
  const topic = (out.topic || '').toLowerCase().replace(/:/g, ' ').trim();
  const key = `${pair}:${about}:${topic}`;
  const seen = flagged.some((k) => {
    const [p, a, t] = k.split(':');
    return p === pair && ((about && a === about) || (topic && t === topic));
  });
  if (seen) return;
  conv.nudgeKeys = [...flagged, key];
  store.putConversation(conv);

  const mk = (u: User, role: 'misreader' | 'speaker', p: NonNullable<MisOut['to_misreader']>): Insight => ({
    id: newId(),
    convId: conv.id,
    userId: u.id,
    kind: 'misunderstanding',
    role,
    messageId: role === 'misreader' ? out.about_message_id || m.id : m.id,
    answer: p.text,
    suggestion: p.suggestion || undefined,
    suggestionPreview: p.suggestion_preview || undefined,
    confidence: asConf(out.confidence),
    topic: out.topic || undefined,
    createdAt: Date.now(),
    status: 'shown',
  });
  const items: Insight[] = [];
  if (out.to_misreader?.text) items.push(mk(misreader, 'misreader', out.to_misreader));
  if (out.to_speaker?.text) items.push(mk(speaker, 'speaker', out.to_speaker));
  for (const i of items) {
    store.addInsight(i);
    sendInsight(i);
    logEvent({
      name: 'misunderstanding.shown',
      userId: i.userId,
      convId: conv.id,
      messageId: i.messageId,
      data: { triggerMessageId: m.id, role: i.role, confidence: i.confidence, text: i.answer, suggestion: i.suggestion, topic: i.topic },
    });
  }
}

// ---------------------------------------------------------------- private Q&A

export async function ask(convId: string, userId: string, question: string, messageId?: string): Promise<Insight> {
  const conv = store.conversation(convId);
  const asker = store.user(userId);
  if (!conv || !asker) throw new Error('unknown conversation or user');
  const insight: Insight = {
    id: newId(),
    convId,
    userId,
    kind: 'ask',
    messageId,
    question,
    answer: '',
    createdAt: Date.now(),
    status: 'pending',
  };
  store.addInsight(insight);
  sendInsight(insight);
  logEvent({ name: 'private_qa.asked', userId, convId, messageId, data: { question } });

  const target = messageId ? store.message(convId, messageId) : undefined;
  const rendering = target?.renderings[userId];
  const user = [
    memoryBlock(conv),
    '',
    `## Asker`,
    `${asker.name} (id=${asker.id}), native ${langName(asker.nativeLang)}. Answer in ${langName(asker.nativeLang)}.`,
    target ? `## The message they ask about\n${messageLine(target)}` : '',
    rendering?.text ? `What the asker saw (their rendering): ${rendering.text}` : '',
    '',
    `## Question`,
    question,
  ]
    .filter(Boolean)
    .join('\n');
  (async () => {
    try {
      const out = await chatJSON<{ answer: string; suggestion?: string | null }>({ system: ASK_SYSTEM, user, effort: 'low', maxTokens: 1500 });
      insight.answer = out.answer || '';
      insight.suggestion = out.suggestion || undefined;
      insight.status = 'shown';
    } catch (e: any) {
      insight.answer = `暂时无法回答：${e?.message || e}`;
      insight.status = 'error';
    }
    store.touch();
    sendInsight(insight);
    logEvent({ name: 'private_qa.asked', userId, convId, messageId, data: { question, answer: insight.answer, phase: 'answered' } });
  })();
  return insight;
}

// ---------------------------------------------------------------- pre-send check

const precheckCache = new Map<string, { at: number; result: Promise<PrecheckResult> }>();

export function precheck(convId: string, senderId: string, draft: string): Promise<PrecheckResult> {
  const key = `${convId}|${senderId}|${draft}`;
  const hit = precheckCache.get(key);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.result;
  const result = runPrecheck(convId, senderId, draft);
  precheckCache.set(key, { at: Date.now(), result });
  result.catch(() => precheckCache.delete(key));
  if (precheckCache.size > 200) precheckCache.delete(precheckCache.keys().next().value!);
  return result;
}

async function runPrecheck(convId: string, senderId: string, draft: string): Promise<PrecheckResult> {
  const conv = store.conversation(convId);
  const sender = store.user(senderId);
  if (!conv || !sender) throw new Error('unknown conversation or user');
  const recipients = membersOf(conv).filter((u) => u.id !== senderId);
  const user = [
    memoryBlock(conv),
    '',
    `## Sender`,
    `${sender.name} (id=${sender.id}), native ${langName(sender.nativeLang)}. Write issues/meaning_check in ${langName(sender.nativeLang)}.`,
    `## Recipients`,
    recipients.map((u) => `- ${u.id} (${u.name}): reads ${langName(u.nativeLang)}. ${relationLine(sender, u)}`).join('\n'),
    '',
    `## Draft (not sent yet) — written in ${langName(guessLang(draft))}; the rewrite must also be in ${langName(guessLang(draft))}`,
    draft,
    ...(extractNumbers(draft).length
      ? ['', `## Numbers in the draft (key facts: the rewrite must keep each one unchanged): ${extractNumbers(draft).join(', ')}`]
      : []),
  ].join('\n');
  const out = await chatJSON<any>({ system: PRECHECK_SYSTEM, user, model: config.llm.fastModel, effort: 'off', maxTokens: 2500 });
  const risk = ['none', 'low', 'medium', 'high'].includes(out?.risk) ? out.risk : 'none';
  const rewrite: string | undefined = typeof out?.rewrite === 'string' && out.rewrite.trim() ? out.rewrite.trim() : undefined;
  const mc = out?.meaning_check && typeof out.meaning_check === 'object' ? out.meaning_check : null;
  const strs = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x ?? '').trim()).filter(Boolean) : []);
  let meaningCheck: PrecheckResult['meaningCheck'];
  if (rewrite || mc) {
    meaningCheck = { kept: strs(mc?.kept), changed: strs(mc?.changed), warning: mc?.warning || undefined };
    if (rewrite) {
      // §7.6 hard rule, enforced deterministically: numbers added by the rewrite are new commitments,
      // numbers of the draft missing from the rewrite are changed key facts
      // (numbers the sender already stated in this conversation, e.g. an earlier quote, are restatements)
      const stated = store
        .messages(convId)
        .filter((x) => x.authorId === senderId)
        .slice(-config.contextMessages)
        .flatMap((x) => extractNumbers(x.original.text));
      const { newCommitments, keyFactsChanged } = commitmentCheck(draft, rewrite, strs(mc?.new_commitments), stated);
      if (newCommitments.length) meaningCheck.newCommitments = newCommitments;
      if (keyFactsChanged.length) meaningCheck.keyFactsChanged = keyFactsChanged;
      if (newCommitments.length || keyFactsChanged.length)
        logEvent({
          name: 'presend.new_commitment_flagged',
          userId: senderId,
          convId,
          data: { draft, rewrite, newCommitments, keyFactsChanged },
        });
    }
  }
  return {
    draft,
    risk,
    issues: Array.isArray(out?.issues) ? out.issues.filter((i: any) => i?.problem) : [],
    rewrite,
    draftPreview: out?.draft_preview || undefined,
    rewritePreview: out?.rewrite_preview || undefined,
    meaningCheck,
    registerNotes: out?.register_notes || undefined,
  };
}

// ---------------------------------------------------------------- rolling summary

const summarizing = new Set<string>();
export async function maybeSummarize(convId: string) {
  const conv = store.conversation(convId);
  if (!conv || summarizing.has(convId)) return;
  const all = store.messages(convId);
  const outOfWindow = all.length - config.contextMessages;
  const from = conv.summaryUpTo ?? 0;
  if (outOfWindow - from < Math.max(4, Math.floor(config.summaryEvery / 2))) return;
  summarizing.add(convId);
  try {
    const chunk = all.slice(from, outOfWindow).map(messageLine).join('\n');
    const out = await chatJSON<{ summary: string }>({
      system: SUMMARY_SYSTEM,
      user: `## Current summary\n${conv.summary || '(none)'}\n\n## New messages\n${chunk}`,
      model: config.llm.fastModel,
      effort: 'off',
      maxTokens: 800,
    });
    if (out.summary) {
      conv.summary = out.summary;
      conv.summaryUpTo = outOfWindow;
      store.putConversation(conv);
    }
  } catch (e: any) {
    console.error('[summary] failed', e?.message);
  } finally {
    summarizing.delete(convId);
  }
}

// ---------------------------------------------------------------- entry point

/** Called for every new message. */
export function onMessage(m: Message) {
  renderMessage(m).catch((e) => console.error('[render]', e));
  detectMisunderstanding(m).catch((e) => console.error('[mis]', e));
  maybeSummarize(m.convId).catch(() => {});
  notePersonaActivity(m);
}
