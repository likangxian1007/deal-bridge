// docs/platform-offline.md: F16 (interpret a message from another app / help me reply) and
// F19 (on-site confirmation sheet). Both reuse the 言外 stance, annotation shape and key-fact checks.
import { config } from '../config.js';
import { chat, chatJSON } from '../llm.js';
import { newId, store } from '../store.js';
import { CONFIRM_SHEET_SYSTEM, EXTERNAL_INTERPRET_SYSTEM, EXTERNAL_REPLY_SYSTEM } from './prompts.js';
import { describeMember, explainPolicy, glossaryBlock, langName, membersOf, messageLine } from './context.js';
import { guessLang } from './lang.js';
import { alignKeyFacts, cleanKeyFacts, commitmentCheck, extractNumbers, KEYFACT_KINDS, numberDiff, verifyKeyFact } from './keyfacts.js';
import { asConf, asKind, locate } from './index.js';
import {
  CLOSENESS_LABEL,
  KEYFACT_KIND_LABEL,
  LANG_ZH_NAME,
  RELATION_LABEL,
  type Annotation,
  type Confidence,
  type ConfirmItemKind,
  type ConfirmSheet,
  type ConfirmSheetItem,
  type ExternalContact,
  type ExternalInterpretResult,
  type ExternalReplyResult,
  type KeyFactKind,
  type Message,
  type PrecheckResult,
  type ReplyContrast,
  type ReplyRegister,
  type ReplyRegisterKey,
  type User,
} from '../../../shared/types.js';

// ---------------------------------------------------------------- shared

const HISTORY_MAX = 20;

/** Remember a message pasted from (or copied into) the other app, so context accumulates per contact. */
export function rememberExternal(contact: ExternalContact, role: 'them' | 'me', text: string) {
  const t = text.trim().slice(0, 1000);
  if (!t) return;
  const h = contact.history ?? [];
  if (h.length && h[h.length - 1].role === role && h[h.length - 1].text === t) return;
  contact.history = [...h, { role, text: t, at: Date.now() }].slice(-HISTORY_MAX);
  contact.updatedAt = Date.now();
  store.putExternalContact(contact);
}

function contactBlock(owner: User, c: ExternalContact | undefined, extra: { theirLang?: string } = {}): string {
  if (!c) return `## The other person\n(no profile given${extra.theirLang ? `; writes ${langName(extra.theirLang)}` : ''})`;
  const rel = c.relation
    ? `${owner.name} is ${c.name}'s ${c.relation.kind} (${c.relation.closeness}) — 中文：${owner.name} 是 ${c.name} 的${RELATION_LABEL[c.relation.kind]}，关系${CLOSENESS_LABEL[c.relation.closeness]}`
    : 'relation not given';
  return [
    `## The other person (light profile written by ${owner.name}; they do not use 言外)`,
    `- ${c.name}${c.nativeLang ? `, native ${langName(c.nativeLang)}` : ''}`,
    `  relation: ${rel}`,
    c.persona ? `  about them: ${c.persona}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function historyBlock(c: ExternalContact | undefined): string {
  const h = c?.history ?? [];
  if (!h.length) return '';
  return `## Earlier messages pasted from this chat, oldest first ("them" = ${c!.name}, "me" = the 言外 user)\n${h.map((x) => `${x.role}: ${x.text}`).join('\n')}`;
}

// ---------------------------------------------------------------- F16 interpret

export type ContextLevel = ExternalInterpretResult['contextLevel'];

/** How much background the model had besides the message itself. */
export function contextLevelOf(opts: { context?: string; history?: unknown[]; profile?: boolean }): ContextLevel {
  const note = (opts.context ?? '').trim().length >= 4;
  const hist = (opts.history ?? []).length;
  if (note && hist >= 2) return 'rich';
  if (note || hist >= 1 || opts.profile) return 'some';
  return 'none';
}

const ORDER: Confidence[] = ['low', 'medium', 'high'];
/** With no background at all, the model's confidence about intent is capped at medium. */
export function capConfidence(c: Confidence, level: ContextLevel): Confidence {
  if (level === 'none' && c === 'high') return 'medium';
  return ORDER.includes(c) ? c : 'medium';
}

const MISSING_DEFAULT: Record<string, string> = {
  zh: '言外看不到你们之前的对话。补一句背景（你们是什么关系、谈到第几轮、之前说过什么）会让解读更准。',
  ko: '언외는 이전 대화를 볼 수 없어요. 관계나 지금까지 오간 이야기를 한 줄 덧붙이면 더 정확하게 해석할 수 있어요.',
  ja: '言外はこれまでのやり取りを見られません。関係やこれまでの話を一言添えると、より正確に読み取れます。',
  en: "言外 can't see your earlier conversation. A line of background (your relationship, what was said before) would make this reading more reliable.",
};
export const missingContextDefault = (lang: string) => MISSING_DEFAULT[lang] ?? MISSING_DEFAULT.en;

interface InterpretOut {
  source_lang?: string;
  translation?: string;
  register?: string | null;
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
  }[];
  key_facts?: { kind: string; value: string; source?: string; target?: string }[];
  confidence?: string;
  missing_context?: string | null;
  gist?: string | null;
  reply_hint?: string | null;
}

export async function interpretExternal(p: {
  reader: User;
  contact?: ExternalContact;
  text: string;
  context?: string;
  ocrProvider?: string;
}): Promise<ExternalInterpretResult> {
  const { reader, contact, text } = p;
  const context = (p.context ?? '').trim().slice(0, 1000);
  const srcGuess = guessLang(text);
  const level = contextLevelOf({ context, history: contact?.history, profile: Boolean(contact?.relation || contact?.persona) });
  const user = [
    `## Reader (the 言外 user; write every explanation in ${langName(reader.nativeLang)})`,
    describeMember(reader, []),
    `Annotation policy: ${explainPolicy(reader, srcGuess)}`,
    '',
    contactBlock(reader, contact, { theirLang: srcGuess }),
    '',
    historyBlock(contact),
    `## Background note from the reader`,
    context || '(none — the reader gave no background)',
    '',
    `## Context available: ${level}${level === 'none' ? ' (only the message itself: lower your confidence where intent depends on context, and fill missing_context)' : ''}`,
    '',
    `## Message to interpret (from ${contact?.name ?? 'the other person'}${p.ocrProvider ? ', transcribed from a screenshot' : ''})`,
    text,
  ]
    .filter((l) => l !== '')
    .join('\n');

  const out = await chatJSON<InterpretOut>({ system: EXTERNAL_INTERPRET_SYSTEM, user, effort: config.renderEffort, maxTokens: 3000 });
  const sourceLang = (out.source_lang || srcGuess).toLowerCase().slice(0, 2);
  const translation = sourceLang === reader.nativeLang && !out.translation ? text : String(out.translation ?? '').trim();
  if (!translation) throw new Error('model returned no translation');

  const annotations: Annotation[] = (out.annotations ?? [])
    .filter((a) => a && a.anchor)
    .map((a) => {
      const [start, end] = locate(translation, a.anchor);
      return {
        id: newId(),
        kind: asKind(a.kind),
        anchor: start >= 0 ? translation.slice(start, end) : a.anchor,
        start,
        end,
        source: a.source || '',
        title: a.title || '',
        explanation: { short: a.short || '', detail: a.detail || undefined, example: a.example || undefined, pronunciation: a.pronunciation || undefined },
        readings: (a.readings ?? []).filter((x) => x?.meaning).map((x) => ({ meaning: x.meaning, confidence: asConf(x.confidence) })),
        visibility: 'self',
      } satisfies Annotation;
    });
  const facts = cleanKeyFacts(out.key_facts);
  const keyFacts = facts.length ? alignKeyFacts(facts, translation, Array.isArray(out.key_facts) ? out.key_facts : []) : [];
  const confidence = capConfidence(asConf(out.confidence), level);
  let missingContext = out.missing_context?.trim() || undefined;
  if (!missingContext && level === 'none') missingContext = missingContextDefault(reader.nativeLang);
  if (level === 'rich' && confidence === 'high') missingContext = undefined;

  return {
    source: text,
    sourceLang,
    lang: reader.nativeLang,
    translation,
    register: out.register || undefined,
    annotations,
    keyFacts,
    confidence,
    contextLevel: level,
    missingContext,
    gist: out.gist?.trim() || undefined,
    replyHint: out.reply_hint?.trim() || undefined,
    contactId: contact?.id,
    ocr: p.ocrProvider ? { provider: p.ocrProvider } : undefined,
    modelVersion: config.llm.model,
  };
}

// ---------------------------------------------------------------- F16 help me reply

interface ReplyOut {
  risk?: string;
  issues?: { span?: string; problem?: string; why?: string }[];
  rewrite?: string | null;
  draft_translation?: string;
  rewrite_translation?: string | null;
  register_note?: string | null;
  meaning_check?: { kept?: unknown; changed?: unknown; warning?: string | null; new_commitments?: unknown } | null;
  contrasts?: unknown;
  rewrite_contrasts?: unknown;
}

/** Chinese characters leaking into a translation whose language does not use them (e.g. 「确实」 inside Korean). */
export const hasStrayHan = (text: string, lang: string) => !['zh', 'ja'].includes(lang) && /[\u4e00-\u9fff]/.test(text);

/** Repair a ready-to-copy translation that mixed in Chinese words; keeps the original when the repair fails. */
async function repairTranslation(text: string, lang: string): Promise<string> {
  if (!text || !hasStrayHan(text, lang)) return text;
  try {
    const fixed = (
      await chat({
        system: `The text below should be entirely in ${langName(lang)} but contains some Chinese words. Replace ONLY those Chinese words with natural ${langName(lang)}; keep everything else (register, numbers, punctuation) exactly. Output only the corrected text.`,
        user: text,
        model: config.llm.fastModel,
        effort: 'off',
        maxTokens: 800,
      })
    ).trim();
    return fixed && !hasStrayHan(fixed, lang) ? fixed : text;
  } catch {
    return text;
  }
}

const strs = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x ?? '').trim()).filter(Boolean) : []);

/** Chinese fragments left inside a translation into a language that does not use Chinese characters. */
export const untranslatedSpans = (text: string, lang: string): string[] =>
  hasStrayHan(text, lang) ? [...new Set(text.match(/[\u4e00-\u9fff][\u4e00-\u9fff\s，、0-9]*/g)?.map((s) => s.trim()) ?? [])] : [];

// ---- register: decided here, from the contact, before the model is called (docs/ui/spec.md §6.1)

const BUSINESS_RE = /客户|买家|买手|采购|供应|合作|生意|老板|社长|代表|经理|部长|대표|사장|부장|바이어|거래|고객|구매|client|customer|buyer|supplier|vendor|partner|business/i;

type RegisterSpec = { label: string; prompt: string };
const REGISTERS: Record<ReplyRegisterKey, Record<'ko' | 'ja' | 'other', RegisterSpec>> = {
  business: {
    ko: { label: '商务敬语（합쇼체）', prompt: 'Korean business honorifics: 합쇼체 (-습니다 / -습니까), address with title + 님 where the draft addresses them: Chinese 「朴总 / 王总」 (head of a company) is 박 대표님 / 왕 대표님, never 박 총; 「部长」 is 부장님, never 장관님.' },
    ja: { label: '商务敬语（尊敬語・謙譲語）', prompt: 'Japanese business keigo: です・ます with 尊敬語 / 謙譲語, address with name + 様 where the draft addresses them.' },
    other: { label: '正式商务语气', prompt: 'a formal business register.' },
  },
  'to-senior': {
    ko: {
      label: '前后辈之间的 해요체 · 称「선배님」',
      prompt:
        'Korean 해요체 (-어요 / -아요) of a junior (후배) writing to a senior (선배) at school or in a research group: warm and respectful, NOT business language (no chains of 합쇼체, no 대표님 / 고객님 phrasing); address them as 선배님 (or name + 선배님) where the draft addresses them.',
    },
    ja: { label: '对前辈的です・ます · 称「先輩」', prompt: 'Japanese です・ます of a 後輩 to a 先輩 (not business keigo); address them as 先輩 or name + 先輩 where the draft addresses them.' },
    other: { label: '对前辈的礼貌口吻，不用商务腔', prompt: 'polite and warm, as a junior to a senior at school; not business-like.' },
  },
  polite: {
    ko: { label: '礼貌体（해요체）', prompt: 'Korean 해요체 (polite, -어요 / -아요).' },
    ja: { label: '礼貌体（です・ます）', prompt: 'Japanese です・ます (polite).' },
    other: { label: '礼貌语气', prompt: 'a polite, neutral register.' },
  },
  casual: {
    ko: { label: '朋友之间的口语（반말）', prompt: 'Korean 반말 between close friends / peers.' },
    ja: { label: '朋友之间的口语（タメ口）', prompt: 'Japanese casual speech (タメ口) between close friends.' },
    other: { label: '朋友之间的口语', prompt: 'a casual register between close friends.' },
  },
};

/**
 * The register follows the recipient: a business contact (client / buyer / partner… in their profile) gets business
 * honorifics; a senior the sender knows from school gets 해요체 + 선배님; close peers get casual speech; anyone else
 * the polite register. Pure, so the UI line and the model instruction can never disagree.
 */
export function replyRegister(contact: Pick<ExternalContact, 'name' | 'persona' | 'relation'> | undefined, lang: string, context = ''): ReplyRegister & { prompt: string } {
  const rel = contact?.relation;
  const relWhy = rel ? `你是 TA 的${RELATION_LABEL[rel.kind]} · ${CLOSENESS_LABEL[rel.closeness]}` : '';
  let key: ReplyRegisterKey;
  let why: string;
  if (BUSINESS_RE.test(`${contact?.persona ?? ''} ${context}`)) {
    key = 'business';
    why = ['档案里是生意往来', relWhy].filter(Boolean).join(' · ');
  } else if (rel?.kind === 'junior') {
    key = rel.closeness === 'formal' ? 'polite' : 'to-senior';
    why = relWhy;
  } else if (rel && rel.closeness === 'close') {
    key = 'casual';
    why = relWhy;
  } else {
    key = 'polite';
    why = relWhy || '没设关系，按礼貌体';
  }
  const spec = REGISTERS[key][lang === 'ko' || lang === 'ja' ? lang : 'other'];
  return { key, label: spec.label, why, prompt: spec.prompt };
}

/**
 * Keep only comparisons that hold for this exact text and translation: the span is in the sender's text and
 * `ours` is verbatim in the translation (and differs from the plain version). Anything else is dropped.
 */
export function pickContrasts(list: unknown, source: string, translation: string): ReplyContrast[] {
  if (!Array.isArray(list) || !source || !translation) return [];
  const seen = new Set<string>();
  const out: ReplyContrast[] = [];
  for (const x of list) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    const span = String(o.span ?? '').trim();
    const plain = String(o.plain ?? '').trim();
    const ours = String(o.ours ?? '').trim();
    if (!span || !plain || !ours || plain === ours || seen.has(span)) continue;
    if (!source.includes(span) || !translation.includes(ours)) continue;
    seen.add(span);
    out.push({ span: span.slice(0, 60), plain: plain.slice(0, 120), ours });
    if (out.length >= 4) break;
  }
  return out;
}

export async function externalReply(p: {
  sender: User;
  contact?: ExternalContact;
  draft: string;
  targetLang: string;
  theirMessage?: string;
  context?: string;
}): Promise<ExternalReplyResult> {
  const { sender, contact, draft, targetLang } = p;
  const key = contact?.id ?? 'contact';
  const draftLang = guessLang(draft);
  const register = replyRegister(contact, targetLang, p.context);
  const user = [
    `## Sender (the 言外 user)`,
    describeMember(sender, []),
    `Write issues / meaning_check in ${langName(sender.nativeLang)}.`,
    '',
    contactBlock(sender, contact, { theirLang: targetLang }),
    `The contact reads ${langName(targetLang)}: translate into ${langName(targetLang)}.`,
    `## Register for BOTH translations (decided from the relation and profile; follow it exactly)\n${register.prompt}`,
    '',
    historyBlock(contact),
    p.theirMessage?.trim() ? `## The message the sender is replying to\n${p.theirMessage.trim()}` : '',
    p.context?.trim() ? `## Background note from the sender\n${p.context.trim().slice(0, 1000)}` : '',
    '',
    `## Draft (not sent yet) — written in ${langName(draftLang)}; the rewrite must also be in ${langName(draftLang)}`,
    draft,
    ...(extractNumbers(draft).length ? ['', `## Numbers in the draft (key facts: keep each one unchanged in the rewrite and both translations): ${extractNumbers(draft).join(', ')}`] : []),
  ]
    .filter((l) => l !== '')
    .join('\n');

  let out = await chatJSON<ReplyOut>({ system: EXTERNAL_REPLY_SYSTEM, user, model: config.llm.fastModel, effort: 'off', maxTokens: 2500 });
  // the rewrite is what the sender sends after translation: it must stay in the draft's language
  if (draftLang !== targetLang && typeof out?.rewrite === 'string' && out.rewrite.trim() && guessLang(out.rewrite) !== draftLang) {
    out = await chatJSON<ReplyOut>({
      system: EXTERNAL_REPLY_SYSTEM,
      user: `${user}\n\n## Correction\nA previous answer wrote "rewrite" in ${langName(guessLang(out.rewrite))}. "rewrite" MUST be in ${langName(draftLang)}, the draft's language; only "rewrite_translation" is in ${langName(targetLang)}.`,
      model: config.llm.fastModel,
      effort: 'off',
      maxTokens: 2500,
    });
  }
  const risk = (['none', 'low', 'medium', 'high'] as const).find((r) => r === out?.risk) ?? 'none';
  const rewrite = typeof out?.rewrite === 'string' && out.rewrite.trim() ? out.rewrite.trim() : undefined;
  // Everything below derives from this one answer: the comparison, "TA 会读到" and the copied text are the same
  // strings, and a comparison that does not match the final translation is dropped (docs/ui/spec.md §6.1).
  const [draftTranslation, rewriteTranslation] = await Promise.all([
    repairTranslation(String(out?.draft_translation ?? '').trim() || (targetLang === draftLang ? draft : ''), targetLang),
    rewrite ? repairTranslation(String(out?.rewrite_translation ?? '').trim(), targetLang).then((t) => t || undefined) : Promise.resolve(undefined),
  ]);
  const mc = out?.meaning_check && typeof out.meaning_check === 'object' ? out.meaning_check : null;

  let meaningCheck: PrecheckResult['meaningCheck'];
  if (rewrite || mc) {
    meaningCheck = { kept: strs(mc?.kept), changed: strs(mc?.changed), warning: mc?.warning || undefined };
    if (rewrite) {
      // numbers the sender already wrote to this contact are restatements, not new commitments
      const stated = (contact?.history ?? []).filter((h) => h.role === 'me').map((h) => h.text);
      const { newCommitments, keyFactsChanged } = commitmentCheck(draft, rewrite, strs(mc?.new_commitments), stated);
      if (newCommitments.length) meaningCheck.newCommitments = newCommitments;
      if (keyFactsChanged.length) meaningCheck.keyFactsChanged = keyFactsChanged;
    }
  }
  const draftMissing = draftTranslation ? numberDiff(draft, draftTranslation).missing : extractNumbers(draft);
  const rewriteMissing = rewrite ? (rewriteTranslation ? numberDiff(rewrite, rewriteTranslation).missing : extractNumbers(rewrite)) : undefined;
  const contrasts = {
    draft: pickContrasts(out?.contrasts, draft, draftTranslation),
    ...(rewrite && rewriteTranslation ? { rewrite: pickContrasts(out?.rewrite_contrasts, rewrite, rewriteTranslation) } : {}),
  };

  return {
    draft,
    risk,
    issues: (Array.isArray(out?.issues) ? out.issues : [])
      .filter((i) => i?.problem)
      .map((i) => ({ span: String(i.span ?? ''), problem: String(i.problem), why: String(i.why ?? ''), affects: [key] })),
    rewrite,
    draftPreview: draftTranslation ? { [key]: draftTranslation } : undefined,
    rewritePreview: rewriteTranslation ? { [key]: rewriteTranslation } : undefined,
    meaningCheck,
    registerNotes: out?.register_note ? { [key]: String(out.register_note) } : undefined,
    contactId: contact?.id,
    targetLang,
    register: { key: register.key, label: register.label, why: register.why },
    contrasts,
    translation: {
      lang: targetLang,
      draft: draftTranslation,
      rewrite: rewriteTranslation,
      draftMissing,
      rewriteMissing,
      draftUntranslated: untranslatedSpans(draftTranslation, targetLang),
      ...(rewriteTranslation ? { rewriteUntranslated: untranslatedSpans(rewriteTranslation, targetLang) } : {}),
    },
  };
}

// ---------------------------------------------------------------- F19 confirmation sheet

const ITEM_KINDS: ConfirmItemKind[] = [...KEYFACT_KINDS, 'duty', 'other'];

const DISCLAIMER: Record<string, string> = {
  zh: '本确认单由言外根据聊天记录自动整理，仅供双方核对，不是合同，不具法律效力。请以原消息为准，标红的项请当面确认。',
  ko: '이 확인서는 언외가 대화 내용을 바탕으로 자동 정리한 것으로, 양측 확인용일 뿐 계약서가 아니며 법적 효력이 없습니다. 원문 메시지를 기준으로 하고, 빨간색 항목은 직접 확인해 주세요.',
  ja: 'この確認シートは言外が会話から自動でまとめたもので、双方の確認用です。契約書ではなく、法的効力はありません。原文のメッセージを優先し、赤い項目はその場で確認してください。',
  en: 'This sheet was compiled automatically by 言外 from the chat, for both sides to check together. It is not a contract and has no legal effect. The original messages prevail; please confirm items marked red in person.',
};
export const disclaimerFor = (langs: string[]) => Object.fromEntries(langs.map((l) => [l, DISCLAIMER[l] ?? DISCLAIMER.en]));

const isKeyFactKind = (k: string): k is KeyFactKind => (KEYFACT_KINDS as string[]).includes(k);

/**
 * Deterministic check of one sheet item: its numbers must appear in the cited original message, and every
 * language version must keep them (currency included for prices). Returns {ok, problem}.
 */
export function verifySheetItem(
  item: Pick<ConfirmSheetItem, 'kind' | 'value' | 'source' | 'values'>,
  original: string | undefined,
  languages: string[],
): { ok: boolean; problem?: string } {
  if (original === undefined) return { ok: false, problem: '找不到对应的原消息' };
  const fact = { kind: (isKeyFactKind(item.kind) ? item.kind : 'quantity') as KeyFactKind, value: item.value, source: item.source || item.value };
  const valueNums = extractNumbers(item.value);
  const origNums = new Set(extractNumbers(original));
  if (isKeyFactKind(item.kind)) {
    if (!verifyKeyFact(fact, original)) return { ok: false, problem: '与原消息里的数字或条款对不上' };
  }
  if (valueNums.some((n) => !origNums.has(n))) return { ok: false, problem: '数值在原消息里找不到' };
  for (const lang of languages) {
    const v = item.values?.[lang];
    if (!v) continue;
    const ok = isKeyFactKind(item.kind) && item.kind !== 'term' ? verifyKeyFact({ ...fact, source: item.value }, v) : valueNums.every((n) => extractNumbers(v).includes(n));
    if (!ok) return { ok: false, problem: `${LANG_ZH_NAME[lang] ?? lang}版本的数字与原文不一致` };
  }
  return { ok: true };
}

interface SheetOut {
  items?: {
    kind?: string;
    label?: Record<string, unknown>;
    value?: string;
    values?: Record<string, unknown>;
    source?: string;
    source_message_id?: string;
    status?: string;
  }[];
}

const strMap = (o: unknown, langs: string[]) => {
  const out: Record<string, string> = {};
  if (o && typeof o === 'object') for (const l of langs) {
    const v = (o as Record<string, unknown>)[l];
    if (typeof v === 'string' && v.trim()) out[l] = v.trim().slice(0, 160);
  }
  return out;
};

/** Pick the message span: [from, to] inclusive; default the last 40 messages. */
export function sheetSpan(all: Message[], fromId?: string, toId?: string): Message[] | { error: string } {
  const list = all.filter((m) => m.authorId !== 'system');
  let to = list.length - 1;
  if (toId) {
    to = list.findIndex((m) => m.id === toId);
    if (to < 0) return { error: 'toMessageId not found' };
  }
  let from = Math.max(0, to - 39);
  if (fromId) {
    from = list.findIndex((m) => m.id === fromId);
    if (from < 0) return { error: 'fromMessageId not found' };
  }
  if (from > to) return { error: 'fromMessageId is after toMessageId' };
  return list.slice(Math.max(from, to - 79), to + 1);
}

export async function confirmSheet(convId: string, requester: User, span: Message[], fromMessageId?: string, toMessageId?: string): Promise<ConfirmSheet> {
  const conv = store.conversation(convId)!;
  const members = membersOf(conv);
  const languages = [...new Set([requester.nativeLang, ...members.map((u) => u.nativeLang)])];
  const base: ConfirmSheet = {
    convId,
    fromMessageId: fromMessageId ?? span[0]?.id,
    toMessageId: toMessageId ?? span[span.length - 1]?.id,
    messageCount: span.length,
    items: [],
    languages,
    generatedAt: Date.now(),
    disclaimer: disclaimerFor(languages),
  };
  if (!span.length) return base;

  const user = [
    `## Languages (label and values for EVERY one): ${languages.join(', ')}`,
    '',
    `## Members`,
    members.map((u) => `- ${u.name} [id=${u.id}] native=${u.nativeLang}${u.culture ? `; ${u.culture}` : ''}`).join('\n'),
    '',
    `## Agreed glossary`,
    glossaryBlock(conv, { focus: span.map((m) => m.original.text).join('\n'), langs: languages }),
    '',
    `## Messages, oldest first ([id] author: original text)`,
    span.map(messageLine).join('\n'),
  ].join('\n');
  const out = await chatJSON<SheetOut>({ system: CONFIRM_SHEET_SYSTEM, user, effort: 'low', maxTokens: 3000 });

  const byId = new Map(span.map((m) => [m.id, m]));
  base.items = (Array.isArray(out?.items) ? out.items : [])
    .filter((x) => x && String(x.value ?? '').trim())
    .slice(0, 20)
    .map((x) => {
      const kind = (ITEM_KINDS as string[]).includes(String(x.kind)) ? (x.kind as ConfirmItemKind) : 'other';
      const value = String(x.value).trim().slice(0, 120);
      const label = strMap(x.label, languages);
      for (const l of languages) label[l] ??= l === 'zh' && isKeyFactKind(kind) ? KEYFACT_KIND_LABEL[kind] : Object.values(label)[0] ?? kind;
      const values = strMap(x.values, languages);
      const sourceMessageId = String(x.source_message_id ?? '');
      const item: ConfirmSheetItem = {
        kind,
        label,
        value,
        values,
        source: String(x.source ?? '').trim().slice(0, 200),
        sourceMessageId,
        status: (['agreed', 'proposed', 'open'] as const).find((s) => s === x.status),
        ok: true,
      };
      const v = verifySheetItem(item, byId.get(sourceMessageId)?.original.text, languages);
      item.ok = v.ok;
      if (v.problem) item.problem = v.problem;
      for (const l of languages) item.values![l] ??= value;
      return item;
    });
  return base;
}
