// Per-message glossary selection: a large group glossary must not be injected whole into every prompt
// (once it outgrows the model input the whole group would degrade to literal fallback translations).
// Priority: entries used in the message → entries used in the recent context → locked / preset entries
// (capped) → most recently used, all under a character budget (GLOSSARY_PROMPT_BUDGET).
import { config } from '../config.js';
import type { GlossaryEntry } from '../../../shared/types.js';

/** Scripts written without spaces between words (or with particles glued on): match by substring. */
const DENSE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
/** what counts as "inside a word" around a Latin / Cyrillic / Greek term (CJK next to it is a boundary) */
const WORD = '[\\p{Script=Latin}\\p{Script=Cyrillic}\\p{Script=Greek}\\p{N}_]';
const norm = (s: string) => s.normalize('NFKC').toLowerCase();
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const reCache = new Map<string, RegExp>();
function wordRe(t: string): RegExp {
  let re = reCache.get(t);
  if (!re) {
    re = new RegExp(`(?<!${WORD})${esc(t).replace(/\s+/g, '\\s+')}(?!${WORD})`, 'u');
    if (reCache.size > 5000) reCache.clear();
    reCache.set(t, re);
  }
  return re;
}

/**
 * Does `term` occur in `text`? CJK / kana / Hangul terms: substring (「编码」 in 「访谈稿的编码我今晚弄完」,
 * 「존댓말」 in 「존댓말을」). Latin terms: case-insensitive, whole words only ("SNA" matches "sna" and
 * "SNA那张图" but not "snap"). Both sides are NFKC-normalised (full-width ＳＮＡ = SNA).
 */
export function termOccurs(term: string, text: string): boolean {
  const t = norm(term).trim();
  if (!t || !text) return false;
  const x = norm(text);
  if (DENSE.test(t)) return x.includes(t);
  // cheap pre-filter before the boundary regex (multi-word terms may match across different whitespace)
  if (!/\s/.test(t) && !x.includes(t)) return false;
  return wordRe(t).test(x);
}

const termsOf = (g: GlossaryEntry) => [g.term, ...(g.aliases ?? [])].filter((s) => s && s.trim());
export const entryOccurs = (g: GlossaryEntry, text: string) => termsOf(g).some((t) => termOccurs(t, text));
const lastUsed = (g: GlossaryEntry) => g.lastUsedAt ?? g.updatedAt ?? g.createdAt ?? 0;
const isLocked = (g: GlossaryEntry) => Boolean(g.lockedBy || g.preset);

/** One prompt line; `langs` keeps only the meanings in those languages (all of them when none match). */
export function glossaryLine(g: GlossaryEntry, langs?: string[]): string {
  let entries = Object.entries(g.meanings ?? {});
  if (langs?.length) {
    const kept = entries.filter(([l]) => langs.includes(l));
    if (kept.length) entries = kept;
  }
  const meanings = entries.map(([l, m]) => `${l}: ${m}`).join(' | ');
  const aliases = g.aliases?.length ? ` (also written: ${g.aliases.join(', ')})` : '';
  return `- "${g.term}"${aliases} [${g.kind}${g.lockedBy ? ', member-locked: MUST follow' : ''}] ${meanings}${g.note ? ` (note: ${g.note})` : ''}`;
}

export interface GlossarySelection {
  entries: GlossaryEntry[];
  lines: string[];
  /** ids of entries whose term / alias occurs in the focus text itself */
  inText: Set<string>;
  /** active entries not shown */
  omitted: number;
}

export function selectGlossary(
  glossary: GlossaryEntry[],
  o: { text?: string; context?: string; langs?: string[]; budget?: number; lockedCap?: number } = {},
): GlossarySelection {
  const budget = o.budget ?? config.glossaryPromptBudget;
  const lockedCap = o.lockedCap ?? config.glossaryLockedCap;
  const active = glossary.filter((g) => !g.removed);
  const text = o.text ?? '';
  const context = o.context ?? '';
  const byRecency = (a: GlossaryEntry, b: GlossaryEntry) => lastUsed(b) - lastUsed(a);

  const inText = active.filter((g) => entryOccurs(g, text));
  const textIds = new Set(inText.map((g) => g.id));
  // a locked entry is binding, so it goes first within each tier; longer (more specific) terms next
  const tierSort = (a: GlossaryEntry, b: GlossaryEntry) => Number(isLocked(b)) - Number(isLocked(a)) || b.term.length - a.term.length;
  inText.sort(tierSort);
  const inContext = active.filter((g) => !textIds.has(g.id) && entryOccurs(g, context)).sort(tierSort);
  const seen = new Set([...inText, ...inContext].map((g) => g.id));
  const locked = active
    .filter((g) => !seen.has(g.id) && isLocked(g))
    .sort(byRecency)
    .slice(0, Math.max(0, lockedCap));
  locked.forEach((g) => seen.add(g.id));
  const recent = active.filter((g) => !seen.has(g.id)).sort(byRecency);

  const entries: GlossaryEntry[] = [];
  const lines: string[] = [];
  let used = 0;
  for (const g of [...inText, ...inContext, ...locked, ...recent]) {
    const line = glossaryLine(g, o.langs);
    if (used + line.length + 1 > budget) continue; // a shorter entry further down may still fit
    used += line.length + 1;
    entries.push(g);
    lines.push(line);
  }
  return { entries, lines, inText: textIds, omitted: active.length - entries.length };
}

/** The prompt block (or "(empty)"); mentions how many entries were left out as irrelevant. */
export function renderGlossary(sel: GlossarySelection): string {
  if (!sel.lines.length) return sel.omitted ? `(${sel.omitted} entries, none relevant to this message)` : '(empty)';
  return sel.lines.join('\n') + (sel.omitted ? `\n(${sel.omitted} more entries not shown: not used in this message or recently)` : '');
}

/** Remember that these entries were just used, so they rank as "recent" for later messages. */
export function markGlossaryUsed(glossary: GlossaryEntry[], ids: Iterable<string>, at = Date.now()): boolean {
  let changed = false;
  for (const id of ids) {
    const g = glossary.find((x) => x.id === id);
    if (g && (g.lastUsedAt ?? 0) < at) {
      g.lastUsedAt = at;
      changed = true;
    }
  }
  return changed;
}
