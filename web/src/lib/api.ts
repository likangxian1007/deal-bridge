// REST client. Errors keep the HTTP status and JSON body so callers can handle 403/409/502 precisely.
import type { Bootstrap, ConfirmSheet, ExternalContact, ExternalInterpretResult, ExternalReplyResult, Invite, InvitePreview, JoinResult } from '@shared/types';
import type {
  Conversation,
  ConversationSettings,
  GlossaryEntry,
  Insight,
  Level,
  PersonaFact,
  PersonaKind,
  PolishLevel,
  PrecheckResult,
  Prosody,
  Relation,
  RemovedSpan,
  User,
  VoiceCapabilities,
} from './types';

export class ApiError extends Error {
  constructor(
    public status: number,
    public body: any,
    message: string,
  ) {
    super(message);
  }
}

async function req<T>(method: string, url: string, body?: unknown, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: body !== undefined && !(body instanceof Blob) ? { 'Content-Type': 'application/json' } : init.headers,
      body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
      ...init,
    });
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e;
    throw new ApiError(0, null, '连不上服务器');
  }
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) throw new ApiError(res.status, data, (data && data.error) || `HTTP ${res.status}`);
  return data as T;
}

const q = (o: Record<string, string | undefined>) =>
  '?' +
  Object.entries(o)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}=${encodeURIComponent(v!)}`)
    .join('&');

export interface UserInput {
  name: string;
  nativeLang: string;
  region?: string;
  culture?: string;
  levels?: Record<string, Level>;
  relations?: Record<string, Relation>;
  avatar?: string;
  color?: string;
  explainDepthOverride?: 'more' | 'less' | null;
  persona?: { kind: PersonaKind; text: string; visibleTo?: 'self' | 'contacts' }[];
}

export interface PolishOut {
  text: string;
  removed: { text: string; reason?: string }[];
  removedSpans: RemovedSpan[];
  notes?: string;
}
export interface TranscribeOut {
  text: string;
  langs?: string[];
  emotion?: string;
  events?: string[];
  prosody?: Prosody;
}

export const api = {
  health: () => req<{ ok: boolean; llm: boolean; model: string }>('GET', '/api/health'),
  users: (viewer?: string) => req<User[]>('GET', '/api/users' + q({ userId: viewer })),
  bootstrap: (userId: string) => req<Bootstrap>('GET', '/api/bootstrap' + q({ userId, guestKey: guestKeyFor(userId) })),
  createUser: (b: UserInput) => req<User>('POST', '/api/users', b),
  /** only the owner edits a profile: the acting user (`userId`) is the profile itself */
  patchUser: (id: string, b: Partial<UserInput>) => req<User>('PATCH', `/api/users/${id}`, { userId: id, ...b }),

  addFact: (userId: string, b: { kind: PersonaKind; text: string; visibleTo?: 'self' | 'contacts' }) =>
    req<{ fact: PersonaFact; user: User }>('POST', `/api/users/${userId}/persona`, { userId, ...b }),
  patchFact: (userId: string, fid: string, b: Partial<Pick<PersonaFact, 'text' | 'kind' | 'status' | 'visibleTo'>>) =>
    req<{ fact: PersonaFact; user: User }>('PATCH', `/api/users/${userId}/persona/${fid}`, { userId, ...b }),
  deleteFact: (userId: string, fid: string) => req<{ ok: true; user: User }>('DELETE', `/api/users/${userId}/persona/${fid}` + q({ userId })),

  createConversation: (b: { title?: string; kind: 'group' | 'dm'; memberIds: string[]; creatorId: string; condition?: string; taskId?: string }) =>
    req<Conversation>('POST', '/api/conversations', b),
  patchConversation: (id: string, b: { title?: string; settings?: Partial<ConversationSettings> }) =>
    req<Conversation>('PATCH', `/api/conversations/${id}`, b),
  addMember: (id: string, userId: string) => req<Conversation>('POST', `/api/conversations/${id}/members`, { userId }),

  precheck: (b: { convId: string; userId: string; draft: string }, signal?: AbortSignal) =>
    req<PrecheckResult>('POST', '/api/precheck', b, { signal }),
  ask: (b: { convId: string; userId: string; question: string; messageId?: string }) => req<Insight>('POST', '/api/ask', b),
  patchInsight: (id: string, status: 'inserted' | 'dismissed' | 'shown') => req<Insight>('PATCH', `/api/insights/${id}`, { status }),

  addGlossary: (convId: string, b: { userId: string; term: string; kind: string; meanings: Record<string, string>; note?: string; lang: string }) =>
    req<GlossaryEntry>('POST', `/api/conversations/${convId}/glossary`, b),
  patchGlossary: (
    convId: string,
    gid: string,
    b: { userId: string; baseVersion?: number; term?: string; meanings?: Record<string, string>; note?: string; kind?: string },
  ) => req<GlossaryEntry>('PATCH', `/api/conversations/${convId}/glossary/${gid}`, b),
  deleteGlossary: (convId: string, gid: string, userId: string) =>
    req<{ ok: true }>('DELETE', `/api/conversations/${convId}/glossary/${gid}` + q({ userId })),
  restoreGlossary: (convId: string, gid: string) => req<GlossaryEntry>('POST', `/api/conversations/${convId}/glossary/${gid}/restore`, {}),
  revertGlossary: (convId: string, gid: string, userId: string, version: number) =>
    req<GlossaryEntry>('POST', `/api/conversations/${convId}/glossary/${gid}/revert`, { userId, version }),

  share: (messageId: string, userId: string, annotationId: string) => req<{ ok: true }>('POST', `/api/messages/${messageId}/share`, { userId, annotationId }),
  retry: (messageId: string) => req<{ ok: true }>('POST', `/api/messages/${messageId}/retry`, {}),
  edit: (messageId: string, userId: string, text: string) => req<{ ok: true }>('POST', `/api/messages/${messageId}/edit`, { userId, text }),

  resetDemo: () => req<{ ok: true }>('POST', '/api/demo/reset', {}),

  voiceCaps: () => req<VoiceCapabilities>('GET', '/api/voice/capabilities'),
  transcribe: (userId: string, convId: string, blob: Blob) =>
    req<TranscribeOut>('POST', '/api/voice/transcribe' + q({ userId, convId }), blob, { headers: { 'Content-Type': blob.type || 'audio/webm' } }),
  polish: (b: { convId: string; userId: string; raw: string; level?: PolishLevel; emotion?: string; prosody?: Prosody }) =>
    req<PolishOut>('POST', '/api/voice/polish', b),
  upload: (userId: string, convId: string, blob: Blob) =>
    req<{ audioUrl: string }>('POST', '/api/voice/upload' + q({ userId, convId }), blob, { headers: { 'Content-Type': blob.type || 'audio/webm' } }),

  // F15 join by link
  invites: (convId: string, userId: string) => req<(Invite & { url: string })[]>('GET', `/api/conversations/${convId}/invites` + q({ userId })),
  createInvite: (convId: string, userId: string, ttlHours?: number) =>
    req<{ token: string; url: string; invite: Invite }>('POST', `/api/conversations/${convId}/invites`, { userId, ttlHours }),
  revokeInvite: (convId: string, userId: string, token: string) =>
    req<{ ok: true; invite: Invite }>('DELETE', `/api/conversations/${convId}/invites/${encodeURIComponent(token)}` + q({ userId })),
  invitePreview: (token: string) => req<InvitePreview>('GET', `/api/invites/${encodeURIComponent(token)}`),
  join: (token: string, b: { userId: string; guestKey?: string } | { name: string; nativeLang: string; region?: string; levels?: Record<string, Level> }) =>
    req<JoinResult>('POST', `/api/invites/${encodeURIComponent(token)}/join`, b),

  // F16 other apps
  contacts: (userId: string) => req<ExternalContact[]>('GET', '/api/external-contacts' + q({ userId })),
  createContact: (userId: string, b: ContactInput) => req<ExternalContact>('POST', '/api/external-contacts', { userId, ...b }),
  patchContact: (userId: string, id: string, b: Partial<ContactInput> & { clearHistory?: boolean }) =>
    req<ExternalContact>('PATCH', `/api/external-contacts/${id}`, { userId, ...b }),
  deleteContact: (userId: string, id: string) => req<{ ok: true }>('DELETE', `/api/external-contacts/${id}` + q({ userId })),
  interpret: (b: { userId: string; contactId?: string; text?: string; imageDataUrl?: string; context?: string }, signal?: AbortSignal) =>
    req<ExternalInterpretResult>('POST', '/api/external/interpret', b, { signal }),
  externalReply: (b: { userId: string; contactId?: string; draft: string; theirMessage?: string; context?: string; targetLang?: string }, signal?: AbortSignal) =>
    req<ExternalReplyResult>('POST', '/api/external/reply', b, { signal }),

  // F19 on-site confirmation sheet
  confirmSheet: (convId: string, userId: string) => req<ConfirmSheet>('POST', `/api/conversations/${convId}/confirm-sheet`, { userId }),
};

export interface ContactInput {
  name: string;
  nativeLang?: string;
  relation?: Relation | null;
  persona?: string;
}

// ---------------------------------------------------------------- F15 guest identity (kept in this browser)
const GUEST_KEY = 'yanwai.guests';
type GuestMap = Record<string, string>;
function guests(): GuestMap {
  try {
    return JSON.parse(localStorage.getItem(GUEST_KEY) || '{}') as GuestMap;
  } catch {
    return {};
  }
}
/** the secret of a guest identity created in this browser (undefined for everyone else) */
export function guestKeyFor(userId: string): string | undefined {
  return guests()[userId];
}
export function rememberGuest(userId: string, guestKey: string) {
  try {
    localStorage.setItem(GUEST_KEY, JSON.stringify({ ...guests(), [userId]: guestKey }));
  } catch {
    /* private mode: the identity lasts for this tab only */
  }
}

/** Evaluation events (docs/evaluation.md §6.1). Fire-and-forget; never blocks the UI. */
export function logEvent(
  name: string,
  ctx: { userId?: string; convId?: string; messageId?: string },
  data?: Record<string, unknown>,
) {
  if (!ctx.userId) return;
  const body = JSON.stringify({ name, userId: ctx.userId, convId: ctx.convId, messageId: ctx.messageId, data });
  fetch('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}
