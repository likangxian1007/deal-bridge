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

// ---------- personal persona: 「言外眼中的你」 (design §7.0) ----------

export type PersonaFactKind = 'role' | 'domain' | 'project' | 'term' | 'style';

export const PERSONA_KIND_LABEL: Record<PersonaFactKind, string> = {
  role: '身份与职业',
  domain: '专业领域',
  project: '在做的事',
  term: '常用术语',
  style: '说话风格',
};

/**
 * One thing 言外 understands about a person. Only `confirmed` facts feed the model, and only as context:
 * the text of a fact never appears in someone else's UI unless the owner made it `visibleTo: 'contacts'`.
 */
export interface PersonaFact {
  id: string;
  kind: PersonaFactKind;
  /** in the owner's native language, e.g. 复旦社会计算方向研究生 / 说「编码」时指质性研究的 coding */
  text: string;
  /** 'self' = written by the owner; 'inferred' = proposed by 言外 from a conversation */
  source: 'self' | 'inferred';
  /** inferred facts: the conversation they were inferred from */
  fromConvId?: string;
  /** inferred facts: the owner's messages that support it */
  evidenceMsgIds?: string[];
  /** inferred facts start as 'pending'; only the owner confirms or rejects */
  status: 'confirmed' | 'pending' | 'rejected';
  /** default 'self'; 'contacts' = other members may see it (and 言外 may cite it in explanations) */
  visibleTo: 'self' | 'contacts';
  createdAt: number;
  updatedAt: number;
  /**
   * pending update of an older fact of the same kind (e.g. 硕士生 → 博士生): the id of the fact it replaces.
   * Confirming this fact marks the old one rejected with `replacedBy` set.
   */
  supersedes?: string;
  /** set on a fact the owner replaced by confirming an update (status becomes 'rejected') */
  replacedBy?: string;
}

export interface User {
  id: string;
  name: string;
  avatar: string; // 1-2 chars
  color: string; // accent hex
  nativeLang: string; // zh, ko, en, ja ...
  region: string; // e.g. 中国·上海
  culture?: string; // free text background notes
  /**
   * 「言外眼中的你」. The server filters per viewer: the owner gets every fact (incl. pending / rejected / private),
   * everyone else only `status: 'confirmed' && visibleTo: 'contacts'`.
   */
  persona?: PersonaFact[];
  /** proficiency per language code; nativeLang is implicitly 'native' */
  levels: Record<string, Level>;
  /** relations[otherUserId] = how I stand relative to them */
  relations: Record<string, Relation>;
  explainDepthOverride?: 'more' | 'less';
  createdAt: number;
  /** F15: created by joining through an invite link without signing up (temporary identity kept in the browser) */
  guest?: true;
  /**
   * F15: secret of a guest identity. Returned ONCE by POST /api/invites/:token/join; the server strips it from
   * every other response. The client keeps {userId, guestKey} in localStorage and may pass guestKey to
   * /api/bootstrap and the WS hello; a wrong key is rejected (guests only).
   */
  guestKey?: string;
  /** AUTH_MODE=token: sha256 of the user's auth token (server-side only, stripped from every response) */
  authTokenHash?: string;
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

// ---------- key facts (design §7.6, F14) ----------

export type KeyFactKind = 'price' | 'currency' | 'quantity' | 'date' | 'term';

export const KEYFACT_KIND_LABEL: Record<KeyFactKind, string> = {
  price: '价格',
  currency: '币种',
  quantity: '数量',
  date: '日期/交期',
  term: '贸易条款',
};

/** A price / currency / quantity / date / trade term extracted from the original message. */
export interface KeyFact {
  kind: KeyFactKind;
  /** normalised value, e.g. "¥12.5/个", "500 个", "下单后 15 天", "MOQ" */
  value: string;
  /** exactly as written in the original */
  source: string;
}

/** A key fact as it appears in one rendering; `ok` is verified deterministically by the server. */
export interface RenderedKeyFact {
  kind: KeyFactKind;
  value: string;
  source: string;
  /** how it is written in this translation ('' when the model gave none) */
  target: string;
  /** false = the numbers / term could not be found in the translation: show it red, "请以原文为准" */
  ok: boolean;
}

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
  /**
   * one short line in the recipient's language when the rendering was adapted to someone's persona,
   * e.g. 已按对方的专业背景翻译. Never quotes private persona facts.
   */
  personaNote?: string;
  /** key facts of the original as written in this translation (full rendering only; empty when none) */
  keyFacts?: RenderedKeyFact[];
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
  /** prices, currencies, quantities, dates and trade terms in the original (visible to every member) */
  keyFacts?: KeyFact[];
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
  /** preloaded with the conversation (e.g. trade terms in an e-commerce chat), not collected from a message */
  preset?: true;
  /** other spellings of the term; a message containing any of them pulls the entry into the prompt */
  aliases?: string[];
  /** last time a message used the term (server-maintained; ranks "recently used" entries for prompts) */
  lastUsedAt?: number;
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
  /** F15: invite links (visible to members only) */
  invites?: Invite[];
  /**
   * Business DMs: what each member is in this deal, keyed by member id and written in the shell language
   * (e.g. { u_kk: '面料供应商', u_seoyeon: '服装品牌采购' }). The chat header tag always describes the OTHER
   * person, so kk viewing 박서연 reads 「服装品牌采购」 and 박서연 viewing kk reads 「面料供应商」.
   */
  memberRoles?: Record<string, string>;
}

// ---------- F15 join by link ----------

/** An invite link of a conversation: `/join/<token>`. Valid while not revoked and not expired. */
export interface Invite {
  token: string;
  createdBy: string;
  createdAt: number;
  revokedAt?: number;
  /** optional expiry (ms epoch); absent = no expiry */
  expiresAt?: number;
  /** number of people who joined through it */
  uses: number;
}

export type InviteState = 'valid' | 'revoked' | 'expired';

/** GET /api/invites/:token — public preview, never contains message content. */
export interface InvitePreview {
  token: string;
  valid: boolean;
  state: InviteState;
  conversation: { id: string; title: string; kind: 'group' | 'dm'; memberCount: number };
  members: { id: string; name: string; avatar: string; color: string; nativeLang: string; region: string; guest?: true }[];
  /** distinct native languages of the members */
  languages: string[];
}

/** POST /api/invites/:token/join response */
export interface JoinResult {
  user: User;
  conversation: Conversation;
  /** only when a guest identity was just created: store it with user.id, it is never returned again */
  guestKey?: string;
  /** true when the user was already a member (nothing changed) */
  alreadyMember?: boolean;
}

// ---------- F16 external messages (other apps) ----------

/** A light profile of someone the user chats with in another app (WeChat, KakaoTalk...). Private to the owner. */
export interface ExternalContact {
  id: string;
  ownerId: string;
  name: string;
  nativeLang?: string;
  /** how the OWNER stands relative to this contact (same convention as User.relations) */
  relation?: Relation;
  /** short free text, e.g. "首尔网店的采购，第一次合作" */
  persona?: string;
  /** messages pasted from that chat, oldest first (max 20): 'them' = interpreted, 'me' = reply copied */
  history?: { role: 'them' | 'me'; text: string; at: number }[];
  createdAt: number;
  updatedAt?: number;
}

/** POST /api/external/interpret response */
export interface ExternalInterpretResult {
  /** the text that was interpreted (pasted text, or OCR output for a screenshot) */
  source: string;
  sourceLang: string;
  /** reader's language */
  lang: string;
  translation: string;
  register?: string;
  /** offsets into `translation` */
  annotations: Annotation[];
  /** key facts of the source as written in the translation (ok verified deterministically) */
  keyFacts: RenderedKeyFact[];
  confidence: Confidence;
  /** how much background 言外 had: none = only the message itself */
  contextLevel: 'none' | 'some' | 'rich';
  /** reader-language hint naming the background that would firm up the reading; set when context is thin */
  missingContext?: string;
  /** one line: what the sender wants / means overall */
  gist?: string;
  /** optional one-line idea for replying */
  replyHint?: string;
  contactId?: string;
  /** set when the source came from a screenshot */
  ocr?: { provider: string };
  modelVersion?: string;
}

/**
 * POST /api/external/reply response: a pre-send check toward an external contact.
 * Recipient-keyed fields of PrecheckResult (draftPreview, rewritePreview, registerNotes, issues[].affects) use the
 * key `contactId ?? 'contact'`.
 */
export interface ExternalReplyResult extends PrecheckResult {
  contactId?: string;
  /** the contact's language the reply is translated into */
  targetLang: string;
  /**
   * The register the translation was written in, decided by the server from the contact's relation and profile
   * before the model is called (docs/ui/spec.md §6.1: 서연 → 합쇼체 business; 지민 → 해요체 + 선배님).
   */
  register?: ReplyRegister;
  /**
   * docs/ui/spec.md §6.1: the check, the comparison, "TA 会读到" and the copied text all come from this ONE
   * result. Every `ours` below is verified to appear verbatim in the matching translation, so the comparison can
   * never contradict what is copied.
   */
  contrasts?: { draft: ReplyContrast[]; rewrite?: ReplyContrast[] };
  /** ready to copy into the other app */
  translation: {
    lang: string;
    draft: string;
    rewrite?: string;
    /** numbers of the draft / rewrite that the translation lost (key-fact check); [] = ok */
    draftMissing: string[];
    rewriteMissing?: string[];
    /** source-language fragments still left in the translation (e.g. Chinese inside Korean): copying is blocked */
    draftUntranslated?: string[];
    rewriteUntranslated?: string[];
  };
}

export type ReplyRegisterKey = 'business' | 'to-senior' | 'polite' | 'casual';
export interface ReplyRegister {
  key: ReplyRegisterKey;
  /** Chinese UI line, e.g. 商务敬语（합쇼체） / 前后辈之间的 해요체 · 称「선배님」 */
  label: string;
  /** why this register (Chinese), e.g. 你是 TA 的后辈 · 友好 */
  why: string;
}

/** 普通机翻 vs 言外, for one span of the sender's text */
export interface ReplyContrast {
  /** exact words of the sender's text (draft or rewrite) */
  span: string;
  /** what a generic machine translator would produce */
  plain: string;
  /** the exact words used in 言外's translation */
  ours: string;
}

// ---------- F19 on-site confirmation sheet ----------

export type ConfirmItemKind = KeyFactKind | 'duty' | 'other';

export interface ConfirmSheetItem {
  /** price | currency | quantity | date | term | duty (who does what) | other */
  kind: ConfirmItemKind;
  /** short label per member language */
  label: Record<string, string>;
  /** normalised value as stated in the source message */
  value: string;
  /** the value written for each member language (numbers unchanged) */
  values?: Record<string, string>;
  /** exact words in the original message */
  source: string;
  sourceMessageId: string;
  /** agreed by both sides / proposed by one side / asked but not settled */
  status?: 'agreed' | 'proposed' | 'open';
  /** false = numbers could not be verified against the original message or a language version: show red */
  ok: boolean;
  /** why ok is false (Chinese, short) */
  problem?: string;
}

/** POST /api/conversations/:id/confirm-sheet response. Not stored. */
export interface ConfirmSheet {
  convId: string;
  fromMessageId?: string;
  toMessageId?: string;
  messageCount: number;
  items: ConfirmSheetItem[];
  /** member languages, requester's first */
  languages: string[];
  generatedAt: number;
  /** "this is not a contract" per language */
  disclaimer: Record<string, string>;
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
  meaningCheck?: {
    kept: string[];
    changed: string[];
    warning?: string;
    /**
     * new conditions / offers / commitments the rewrite introduces (e.g. 400 个可以降到 ¥12), from the model plus
     * any number that appears in the rewrite but not in the draft. Must be shown prominently; the sender confirms.
     */
    newCommitments?: string[];
    /** draft clauses whose numbers are missing from the rewrite (a key fact was changed or dropped) */
    keyFactsChanged?: string[];
  };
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
  | 'annotation.shared'
  | 'persona.fact_suggested'
  | 'persona.fact_confirmed'
  | 'persona.fact_rejected'
  | 'persona.fact_edited'
  | 'keyfacts.mismatch_flagged'
  | 'presend.new_commitment_flagged'
  | 'invite.created'
  | 'invite.revoked'
  | 'invite.joined'
  | 'external.interpreted'
  | 'external.reply_checked'
  | 'external.reply_copied'
  | 'confirm_sheet.generated';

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
  | { type: 'hello'; userId: string; guestKey?: string; /** required when the server runs AUTH_MODE=token */ authToken?: string }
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
  /** F16: whether screenshots can be read server-side (otherwise POST /api/external/interpret with an image → 422) */
  external?: { ocr: boolean };
  /** 'demo' = client-claimed identity; 'token' = every request acting as a user must carry its auth token */
  authMode?: 'demo' | 'token';
  /**
   * AUTH_MODE=token only: the user's secret, returned ONCE by the first bootstrap (never again). Send it as
   * `Authorization: Bearer <token>` (or `X-Auth-Token`) on every API call and as `authToken` in the WS hello.
   */
  authToken?: string;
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
