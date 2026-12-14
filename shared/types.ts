// Shared data model for server and web client.
// Concepts follow docs/design.md §6 (言外 Subtext).

export type Level = 'none' | 'beginner' | 'daily' | 'fluent' | 'native';

export const LEVEL_LABEL: Record<Level, string> = {
  none: '不会',
  beginner: '入门',
  daily: '日常',
  fluent: '流利',
  native: '母语',
};

export type RelationKind = 'senior' | 'peer' | 'junior';
export type Closeness = 'formal' | 'friendly' | 'close';

export const RELATION_LABEL: Record<RelationKind, string> = { senior: '前辈', peer: '同辈', junior: '后辈' };
export const CLOSENESS_LABEL: Record<Closeness, string> = { formal: '正式', friendly: '友好', close: '亲密' };

/** How `from` stands relative to `to`: from is to's senior/peer/junior. */
export interface Relation {
  kind: RelationKind;
  closeness: Closeness;
}

export interface User {
  id: string;
  name: string;
  avatar: string; // 1-2 chars
  color: string; // accent hex
  nativeLang: string; // zh, ko, en, ja ...
  region: string; // e.g. 中国·上海
  culture?: string; // free text background notes
  /** proficiency per language code; nativeLang is implicitly 'native' */
  levels: Record<string, Level>;
  /** relations[otherUserId] = how I stand relative to them */
  relations: Record<string, Relation>;
  explainDepthOverride?: 'more' | 'less';
  createdAt: number;
}

export type AnnotationKind = 'slang' | 'term' | 'culture' | 'tone' | 'honorific' | 'subtext';

export const ANNOTATION_LABEL: Record<AnnotationKind, string> = {
  slang: '网络梗',
  term: '术语',
  culture: '文化',
  tone: '语气',
  honorific: '敬语',
  subtext: '言外之意',
};

export type Confidence = 'high' | 'medium' | 'low';
export const CONFIDENCE_LABEL: Record<Confidence, string> = { high: '把握较高', medium: '把握中等', low: '不太确定' };

export interface Reading {
  meaning: string;
  confidence: Confidence;
}

export interface Annotation {
  id: string;
  kind: AnnotationKind;
  /** exact substring of the rendered text */
  anchor: string;
  /** [start, end) of anchor in the rendered text, computed server-side; -1 when not found */
  start: number;
  end: number;
  /** the corresponding words in the original message */
  source: string;
  title: string;
  explanation: { short: string; detail?: string; example?: string; pronunciation?: string };
  /** main reading first; subtext annotations carry several */
  readings?: Reading[];
  glossaryId?: string;
  visibility: 'self' | 'conversation';
  sharedBy?: string;
}

export type RenderStatus = 'pending' | 'done' | 'error' | 'same-lang';

/** A message as rendered for one recipient (design: Rendering). */
export interface Rendering {
  recipientId: string;
  lang: string;
  status: RenderStatus;
  text?: string;
  /** register chosen, e.g. 'honorific (해요체)' */
  register?: string;
  /** transparency note shown to the sender, e.g. 已按敬语译出，因为 지민 是你的前辈 */
  registerNote?: string;
  annotations: Annotation[];
  tts?: { audioUrl: string; voicePreserved: boolean; style?: string };
  error?: string;
  /** literal fallback shown while context translation is unavailable */
  fallback?: boolean;
  /** quick first-pass translation shown while the full annotated rendering is still being prepared */
  refining?: boolean;
  modelVersion?: string;
}

export interface Prosody {
  rate: number;
  pitchHz: number;
  pitchVar: number;
  energy: number;
}

export interface RemovedSpan {
  start: number; // offsets into rawTranscript
  end: number;
  text: string;
  reason: 'filler' | 'false-start' | 'repeat' | 'other';
}

export type PolishLevel = 'raw' | 'smooth' | 'concise';

export interface VoiceInfo {
  audioUrl?: string;
  durationMs?: number;
  rawTranscript?: string;
  cleanedText?: string;
  removedSpans?: RemovedSpan[];
  emotion?: string;
  events?: string[];
  prosody?: Prosody;
  level?: PolishLevel;
}

export interface Message {
  id: string;
  convId: string;
  authorId: string;
  createdAt: number;
  /** immutable once written */
  original: { text: string; lang?: string; langs?: string[] };
  /** previous versions when the author edited (original of the current version stays immutable) */
  versions?: { text: string; createdAt: number }[];
  sentVia: 'typed' | 'voice';
  voice?: VoiceInfo;
  replyTo?: string;
  aiAssisted?: { kind: 'rewrite'; acceptedAt: number };
  senderNote?: string;
  /** per-recipient renderings. The server filters: recipients get only their own, the author gets all. */
  renderings: Record<string, Rendering>;
  /** glossary terms auto-collected from this message */
  collected?: string[];
  /** annotations shared with the whole conversation (visible to everyone) */
  sharedNotes?: { annotation: Annotation; sharedBy: string; lang: string }[];
}

export interface GlossaryVersion {
  version: number;
  term: string;
  meanings: Record<string, string>;
  note?: string;
  editedBy: string;
  at: number;
}

export interface GlossaryEntry {
  id: string;
  term: string;
  lang: string;
  kind: AnnotationKind;
  meanings: Record<string, string>; // per language code
  note?: string;
  source: 'ai' | 'member';
  lockedBy?: string; // member who edited it; AI may only suggest
  /** AI suggestion for a locked entry, awaiting a member */
  suggestion?: { meanings: Record<string, string>; note?: string; at: number };
  version: number;
  history: GlossaryVersion[];
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  fromMessageId?: string;
  removed?: boolean;
}

/**
 * Experiment condition (docs/evaluation.md §2.1):
 * A  = plain sentence-by-sentence machine translation, no 言外 features
 * B  = full 言外
 * B' = same LLM, each message translated alone (no history, profiles or relations), no 言外 features
 */
export type Condition = 'A' | 'B' | "B'";

export interface ConversationSettings {
  precheck: boolean;
  discloseAiRewrite: boolean;
  autoCollectGlossary: boolean;
  condition: Condition;
  /** evaluation task id, set by the researcher */
  taskId?: string;
}

export interface Conversation {
  id: string;
  kind: 'group' | 'dm';
  title: string;
  memberIds: string[];
  createdAt: number;
  glossary: GlossaryEntry[];
  settings: ConversationSettings;
  /** rolling summary kept by 言外 (internal memory) */
  summary?: string;
  summaryUpTo?: number;
  /** misunderstanding hints already given (pair + topic), to hint at most once */
  nudgeKeys?: string[];
}

/** Private AI output, visible only to `userId`. */
export interface Insight {
  id: string;
  convId: string;
  userId: string;
  kind: 'ask' | 'misunderstanding';
  messageId?: string;
  /** misunderstanding: which side this hint is for */
  role?: 'misreader' | 'speaker';
  question?: string;
  answer: string;
  suggestion?: string;
  /** how the other side would read the suggestion */
  suggestionPreview?: string;
  confidence?: Confidence;
  topic?: string;
  createdAt: number;
  status: 'pending' | 'shown' | 'inserted' | 'dismissed' | 'error';
}

export interface PrecheckIssue {
  span: string;
  problem: string;
  why: string;
  affects: string[];
}

export interface PrecheckResult {
  draft: string;
  risk: 'none' | 'low' | 'medium' | 'high';
  issues: PrecheckIssue[];
  rewrite?: string;
  /** recipientId -> what they'd see for the rewrite */
  rewritePreview?: Record<string, string>;
  /** recipientId -> what they'd see for the draft as is */
  draftPreview?: Record<string, string>;
  meaningCheck?: { kept: string[]; changed: string[]; warning?: string };
  /** recipientId -> register transparency note */
  registerNotes?: Record<string, string>;
}

// ---------- evaluation events (design §13) ----------
export type EvalEventName =
  | 'render.shown'
  | 'annotation.opened'
  | 'original.expanded'
  | 'presend.shown'
  | 'presend.accepted'
  | 'presend.edited'
  | 'presend.sent_as_is'
  | 'presend.cancelled'
  | 'misunderstanding.shown'
  | 'misunderstanding.clarify_inserted'
  | 'misunderstanding.dismissed'
  | 'private_qa.asked'
  | 'glossary.auto_added'
  | 'glossary.edited'
  | 'glossary.reverted'
  | 'voice.recorded'
  | 'voice.restored_removed_span'
  | 'voice.sent'
  | 'voice.face'
  | 'tts.played'
  | 'tts.switched_to_original'
  | 'annotation.shared';

export interface EvalEvent {
  name: EvalEventName;
  userId: string;
  /** anonymised participant id (stable hash) */
  anonUserId?: string;
  convId?: string;
  condition?: Condition;
  taskId?: string;
  messageId?: string;
  data?: Record<string, unknown>;
  at: number;
}

// ---------- WebSocket protocol ----------

export type ClientEvent =
  | { type: 'hello'; userId: string }
  | {
      type: 'send';
      convId: string;
      clientId: string;
      text: string;
      sentVia?: 'typed' | 'voice';
      voice?: VoiceInfo;
      replyTo?: string;
      senderNote?: string;
      aiAssisted?: boolean;
    }
  | { type: 'typing'; convId: string };

export type ServerEvent =
  | { type: 'ready'; userId: string }
  | { type: 'message'; message: Message; clientId?: string }
  | { type: 'message:update'; message: Message }
  | { type: 'insight'; insight: Insight }
  | { type: 'conversation'; conversation: Conversation }
  | { type: 'user'; user: User }
  | { type: 'typing'; convId: string; userId: string }
  | { type: 'presence'; online: string[] }
  | { type: 'toast'; convId?: string; text: string }
  | { type: 'error'; error: string };

export interface VoiceCapabilities {
  asr: 'server' | 'browser';
  tts: 'server' | 'browser';
  voiceClone: boolean;
  polish: boolean;
  provider?: string;
}

export interface Bootstrap {
  me: User;
  users: User[];
  conversations: Conversation[];
  messages: Record<string, Message[]>;
  insights: Insight[];
  llm: { configured: boolean; model: string };
  voice: VoiceCapabilities;
}

export const LANG_NAME: Record<string, string> = {
  zh: '中文',
  ko: '한국어',
  en: 'English',
  ja: '日本語',
  fr: 'Français',
  de: 'Deutsch',
  es: 'Español',
  ru: 'Русский',
  vi: 'Tiếng Việt',
  th: 'ไทย',
  ar: 'العربية',
};

export const LANG_ZH_NAME: Record<string, string> = {
  zh: '中文',
  ko: '韩语',
  en: '英语',
  ja: '日语',
  fr: '法语',
  de: '德语',
  es: '西班牙语',
  ru: '俄语',
  vi: '越南语',
  th: '泰语',
  ar: '阿拉伯语',
};

export function levelOf(user: User, lang: string): Level {
  if (!lang) return 'none';
  if (user.nativeLang === lang) return 'native';
  return user.levels[lang] ?? 'none';
}
