// Builds the shared conversation memory every 言外 capability reads:
// member personas (confirmed facts only) + relations + glossary + rolling summary + recent originals.
import { config } from '../config.js';
import { store } from '../store.js';
import { renderGlossary, selectGlossary } from './glossary.js';
import {
  CLOSENESS_LABEL,
  LANG_NAME,
  RELATION_LABEL,
  type Conversation,
  type Message,
  type User,
  levelOf,
} from '../../../shared/types.js';

export function langName(code: string) {
  return LANG_NAME[code] ? `${LANG_NAME[code]} (${code})` : code;
}

/**
 * One member for the model. `includePrivate: false` leaves out the member's [private] facts entirely: use it
 * whenever the output can reach someone other than that member (structural guarantee, not just a prompt rule).
 */
export function describeMember(u: User, others: User[], opts: { includePrivate?: boolean } = {}): string {
  const includePrivate = opts.includePrivate ?? true;
  const levels = Object.entries(u.levels)
    .filter(([l]) => l !== u.nativeLang)
    .map(([l, lv]) => `${l}: ${lv}`)
    .join(', ');
  const rels = others
    .filter((o) => o.id !== u.id && u.relations[o.id])
    .map((o) => {
      const r = u.relations[o.id];
      return `${u.name} is ${o.name}'s ${r.kind === 'peer' ? 'peer' : r.kind} (${r.closeness})`;
    })
    .join('; ');
  // only facts the person confirmed feed the model; pending / rejected suggestions never do
  const facts = (u.persona ?? []).filter((f) => f.status === 'confirmed' && (includePrivate || f.visibleTo === 'contacts'));
  return [
    `- ${u.name} [id=${u.id}] native=${u.nativeLang}, region=${u.region}`,
    levels ? `  other languages: ${levels}` : '  other languages: none',
    u.culture ? `  background: ${u.culture}` : '',
    facts.length ? `  persona (what this person does and what their words mean; confirmed by them):` : '',
    ...facts.map((f) => `    - [${f.kind}] [${f.visibleTo === 'contacts' ? 'shareable' : 'private'}] ${f.text}`),
    rels ? `  relations: ${rels}` : '',
    u.explainDepthOverride ? `  prefers ${u.explainDepthOverride === 'more' ? 'MORE detailed' : 'LESS detailed'} explanations` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function relationLine(from: User, to: User): string {
  const r = from.relations[to.id];
  if (!r) return `${from.name} → ${to.name}: relation unknown`;
  return `${from.name} is ${to.name}'s ${r.kind} (${r.closeness}) — 中文：${from.name} 是 ${to.name} 的${RELATION_LABEL[r.kind]}，关系${CLOSENESS_LABEL[r.closeness]}`;
}

export function membersOf(conv: Conversation): User[] {
  return conv.memberIds.map((id) => store.user(id)).filter(Boolean) as User[];
}

/**
 * The group glossary for one prompt: only entries relevant to `focus` (the message / draft / question) and
 * `context` (recent messages), then locked / preset and recently used ones, under GLOSSARY_PROMPT_BUDGET.
 */
export function glossaryBlock(conv: Conversation, sel: { focus?: string; context?: string; langs?: string[] } = {}): string {
  return renderGlossary(selectGlossary(conv.glossary, { text: sel.focus, context: sel.context, langs: sel.langs }));
}

export function messageLine(m: Message): string {
  const author = store.user(m.authorId)?.name ?? m.authorId;
  const reply = m.replyTo ? ` (replying to ${m.replyTo})` : '';
  const via = m.sentVia === 'voice' ? ' [voice]' : '';
  return `[${m.id}] ${author}${via}${reply}: ${m.original.text}`;
}

/** The recent messages before `upToId` (or the latest ones), oldest first. */
export function recentMessages(conv: Conversation, upToId?: string, n = config.contextMessages): Message[] {
  const all = store.messages(conv.id).filter((m) => m.authorId !== 'system');
  let end = all.length;
  if (upToId) {
    const idx = all.findIndex((m) => m.id === upToId);
    if (idx >= 0) end = idx;
  }
  return all.slice(Math.max(0, end - n), end);
}

export function recentBlock(conv: Conversation, upToId?: string, n = config.contextMessages): string {
  const slice = recentMessages(conv, upToId, n);
  return slice.length ? slice.map(messageLine).join('\n') : '(no earlier messages)';
}

export interface MemoryOpts {
  upToId?: string;
  /** the text the prompt is about (new message, draft, question...): selects the relevant glossary entries */
  focus?: string;
  /**
   * members whose [private] persona facts may be given to the model: only those who are the sole readers of
   * the output (the asker, the sender of a pre-send check, the author of a rendering). Default: nobody.
   */
  privateFor?: string[];
}

export function memoryBlock(conv: Conversation, opts: MemoryOpts = {}): string {
  const members = membersOf(conv);
  const recent = recentMessages(conv, opts.upToId);
  const privateFor = new Set(opts.privateFor ?? []);
  return [
    `## Conversation`,
    `${conv.kind === 'dm' ? 'One-to-one chat' : 'Group chat'} "${conv.title}" with ${members.length} members.`,
    ``,
    `## Members (relations are self-reported; persona facts tagged [shareable] may be cited, [private] ones must never be quoted or revealed)`,
    members.map((u) => describeMember(u, members, { includePrivate: privateFor.has(u.id) })).join('\n'),
    ``,
    `## Group glossary (agreed meanings; follow them; entries not relevant to this message are omitted)`,
    glossaryBlock(conv, {
      focus: opts.focus,
      context: [conv.summary ?? '', ...recent.map((m) => m.original.text)].join('\n'),
      langs: [...new Set(members.map((u) => u.nativeLang))],
    }),
    ``,
    `## Summary of earlier conversation`,
    conv.summary || '(none yet)',
    ``,
    `## Recent messages, oldest first (original text as written)`,
    recent.length ? recent.map(messageLine).join('\n') : '(no earlier messages)',
  ].join('\n');
}

export function explainPolicy(reader: User, sourceLang: string): string {
  const lv = levelOf(reader, sourceLang);
  const more = reader.explainDepthOverride === 'more';
  const less = reader.explainDepthOverride === 'less';
  const table: Record<string, string> = {
    none: 'Reader cannot read the source language at all. Annotate honorifics and forms of address, tone, terms, subtext, culture and slang. Explanations: detailed (2-4 sentences), include an example and how to respond; include pronunciation (romanization) for short key phrases.',
    beginner:
      'Reader is a BEGINNER in the source language. Annotate honorifics and forms of address, tone, terms, subtext, culture and slang. Explanations: detailed with example, usage context and pronunciation (romanization).',
    daily:
      'Reader has DAILY-level proficiency in the source language. Annotate subtext, culture-bound expressions and slang/memes only. Explanations: 1-2 sentences, compare to an equivalent expression in the reader’s native language when one exists.',
    fluent: 'Reader is FLUENT in the source language. Annotate only subtext and strongly culture-bound expressions. Explanations: one short line.',
    native: 'Reader is native in the source language. Do not annotate, except group-specific terms.',
  };
  let s = table[lv] ?? table.none;
  if (more) s += ' The reader asked for MORE detail than default.';
  if (less) s += ' The reader asked for LESS detail than default.';
  return s;
}
