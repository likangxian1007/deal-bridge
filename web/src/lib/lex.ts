// Labels and small helpers shared by the UI. The shell language is Chinese.
import { LANG_NAME, LANG_ZH_NAME, LEVEL_LABEL, RELATION_LABEL, CLOSENESS_LABEL, ANNOTATION_LABEL, PERSONA_KIND_LABEL, KEYFACT_KIND_LABEL, levelOf } from '@shared/types';
import type { AnnotationKind, Level, PersonaKind, User, Conversation } from './types';

export { LEVEL_LABEL, RELATION_LABEL, CLOSENESS_LABEL, ANNOTATION_LABEL, PERSONA_KIND_LABEL, KEYFACT_KIND_LABEL, levelOf };

/** Languages offered in profile editors; anything else still renders by code. */
export const LANGS = ['zh', 'ko', 'en', 'ja', 'es', 'fr', 'de', 'vi', 'th', 'ru', 'ar'] as const;

/** endonym, e.g. 한국어 */
export const langNat = (l?: string) => (l ? LANG_NAME[l] ?? l.toUpperCase() : '未知语言');
/** Chinese name, e.g. 韩语 */
export const langZh = (l?: string) => (l ? LANG_ZH_NAME[l] ?? l.toUpperCase() : '未知语言');
/** one-glyph tag for compact chips */
export const langShort: Record<string, string> = { zh: '中', ko: '한', en: 'EN', ja: '日', es: 'ES', fr: 'FR', de: 'DE', vi: 'VI', th: 'ไทย', ru: 'RU', ar: 'ع' };
export const langTag = (l?: string) => (l ? langShort[l] ?? l.toUpperCase() : '?');
/** BCP-47 for speechSynthesis / SpeechRecognition */
export const BCP47: Record<string, string> = { zh: 'zh-CN', ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', es: 'es-MX', fr: 'fr-FR', de: 'de-DE', vi: 'vi-VN', th: 'th-TH', ru: 'ru-RU', ar: 'ar-SA' };
export const bcp47 = (l?: string) => (l ? BCP47[l] ?? l : 'zh-CN');

/** One seal glyph per annotation kind (the vermilion superscript on markers), design §6:
 *  术 / 敬 / 意 / 气 / 习 / 梗. Culture is 「习」 (culture/custom), not 「俗」, which reads as "vulgar". */
export const KIND_GLYPH: Record<AnnotationKind, string> = { slang: '梗', term: '术', culture: '习', tone: '气', honorific: '敬', subtext: '意' };
/** Fixed order everywhere (margin index, glossary, filters); slang always last. */
export const KIND_ORDER: AnnotationKind[] = ['term', 'honorific', 'subtext', 'tone', 'culture', 'slang'];

/** How deep 言外 explains, by the reader's level in the source language (design §7.1). */
export const DEPTH_BY_LEVEL: Record<Level, string> = {
  none: '详细解释 + 例子 + 读音',
  beginner: '详细解释 + 例子 + 读音',
  daily: '一两句话，类比你母语里的说法',
  fluent: '只标言外之意，一行提示',
  native: '基本不标',
};
export const DEPTH_SHORT: Record<Level, string> = { none: '详细', beginner: '详细', daily: '一两句', fluent: '提示', native: '不标' };

export const PERSONA_HINT: Record<PersonaKind, string> = {
  role: '你是谁、做什么工作或学习',
  domain: '你的行业或专业，例如「服装面料外贸、走阿里国际站」：决定你说的术语按哪个领域理解',
  project: '最近在做的课题、生意或项目',
  term: '你常说的词和它在你这里的本意，例如「信保 = 阿里国际站的 Trade Assurance」',
  style: '比如对客户和上级正式、朋友私聊随意',
};
export const PERSONA_KINDS: PersonaKind[] = ['role', 'domain', 'project', 'term', 'style'];


export const DEPTH_OVERRIDE_LABEL = { more: '更详细', less: '更简短' } as const;

/** A person's headline: first confirmed role fact, else their culture note. */
export function headline(u: User | undefined): string {
  if (!u) return '';
  const role = u.persona?.find((f) => f.kind === 'role' && f.status === 'confirmed');
  if (role) return role.text;
  return '';
}

export function convTitle(c: Conversation, meId: string, users: Record<string, User>): string {
  if (c.kind === 'dm') {
    const other = c.memberIds.find((id) => id !== meId);
    const o = other ? users[other] : undefined;
    // seeded DM titles can carry a topic ("kk × 박서연 · 样品与起订量"); keep the topic, lead with the other person
    const topic = c.title.includes('·') ? c.title.split('·').slice(1).join('·').trim() : '';
    return o ? (topic ? `${o.name} · ${topic}` : o.name) : c.title;
  }
  return c.title;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const hhmm = (t: number) => {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export function dayLabel(t: number): string {
  const d = new Date(t);
  const now = new Date();
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  const md = `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
  if (same(d, now)) return `今天 · ${md}`;
  if (same(d, y)) return `昨天 · ${md}`;
  return d.getFullYear() === now.getFullYear() ? md : `${d.getFullYear()} 年 ${md}`;
}
export function relTime(t: number): string {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return '刚刚';
  if (s < 3600) return `${Math.round(s / 60)} 分钟前`;
  if (new Date(t).toDateString() === new Date().toDateString()) return hhmm(t);
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()} ${hhmm(t)}`;
}

/** cheap script guess, mirrors the server's, used for lang attributes on drafts */
export function guessLang(text: string): string {
  let han = 0, hangul = 0, kana = 0, latin = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c >= 0xac00 && c <= 0xd7af) hangul++;
    else if ((c >= 0x3040 && c <= 0x30ff) || (c >= 0x31f0 && c <= 0x31ff)) kana++;
    else if (c >= 0x4e00 && c <= 0x9fff) han++;
    else if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || (c >= 0xc0 && c <= 0x17f)) latin++;
  }
  if (hangul > 0 && hangul * 2 >= han) return 'ko';
  if (kana > 0) return 'ja';
  if (han > 0 && han * 2 >= latin / 3) return 'zh';
  return 'en';
}

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
