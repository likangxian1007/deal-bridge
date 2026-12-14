// One external store for the whole client: bootstrap snapshot + live WebSocket events.
// Components subscribe with useStore(selector); every update produces new object identities
// only for what changed, so selectors stay cheap.
import { useSyncExternalStore, useRef, useCallback } from 'react';
import type { ClientEvent, ServerEvent, VoiceCapabilities, VoiceInfo } from '@shared/types';
import type { Conversation, Insight, Message, User } from './types';
import { api, ApiError, guestKeyFor } from './api';
import { uid } from './lex';

export type ConnState = 'idle' | 'loading' | 'connecting' | 'open' | 'reconnecting' | 'offline' | 'error';

/** a message the client has sent but the server has not echoed yet */
export interface LocalMessage extends Message {
  local: { clientId: string; state: 'sending' | 'failed'; payload: Extract<ClientEvent, { type: 'send' }> };
}
export type AnyMessage = Message | LocalMessage;
export const isLocal = (m: AnyMessage): m is LocalMessage => 'local' in m;

export interface Toast {
  id: string;
  text: string;
  tone?: 'ink' | 'zhu' | 'bad';
  action?: { label: string; run: () => void | Promise<void> };
  ms?: number;
}

export interface State {
  meId: string | null;
  conn: ConnState;
  loadError: string | null;
  users: Record<string, User>;
  convs: Record<string, Conversation>;
  messages: Record<string, AnyMessage[]>;
  insights: Record<string, Insight>;
  llm: { configured: boolean; model: string } | null;
  voice: VoiceCapabilities | null;
  /** F16: whether the server can read text out of screenshots */
  ocr: boolean;
  online: string[];
  /** convId -> userId -> last typing ts */
  typing: Record<string, Record<string, number>>;
  toasts: Toast[];
  /** bumped when a conversation broadcast is received (lets panels refresh optimistic state) */
  rev: number;
}

let state: State = {
  meId: null,
  conn: 'idle',
  loadError: null,
  users: {},
  convs: {},
  messages: {},
  insights: {},
  llm: null,
  voice: null,
  ocr: false,
  online: [],
  typing: {},
  toasts: [],
  rev: 0,
};

const listeners = new Set<() => void>();
export const getState = () => state;
function set(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Selector hook with shallow-equal memo for arrays/objects of primitives. */
export function useStore<T>(sel: (s: State) => T, eq: (a: T, b: T) => boolean = Object.is): T {
  const last = useRef<{ v: T } | null>(null);
  const get = useCallback(() => {
    const v = sel(state);
    if (last.current && eq(last.current.v, v)) return last.current.v;
    last.current = { v };
    return v;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);
  return useSyncExternalStore(subscribe, get, get);
}
export const shallow = <T,>(a: T, b: T) => {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const ka = Object.keys(a as object), kb = Object.keys(b as object);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => Object.is((a as any)[k], (b as any)[k]));
};

// ---------------------------------------------------------------- toasts
export function toast(t: Omit<Toast, 'id'> & { id?: string }) {
  const id = t.id ?? uid();
  set((s) => ({ toasts: [...s.toasts.filter((x) => x.id !== id), { ...t, id }].slice(-3) }));
  return id;
}
export function dropToast(id: string) {
  set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }));
}

// ---------------------------------------------------------------- message bookkeeping
function upsertMessage(list: AnyMessage[], m: Message, clientId?: string): AnyMessage[] {
  const i = list.findIndex((x) => x.id === m.id || (clientId && isLocal(x) && x.local.clientId === clientId));
  if (i < 0) return [...list, m].sort((a, b) => a.createdAt - b.createdAt);
  const out = list.slice();
  out[i] = m;
  return out;
}

/** "新收录 N 条" — fired when a message gains glossary terms the client had not seen yet. */
type CollectedHook = (m: Message, added: string[]) => void;
let onCollected: CollectedHook | null = null;
export function setCollectedHook(h: CollectedHook | null) {
  onCollected = h;
}
type InsightHook = (i: Insight, prev?: Insight) => void;
let onInsight: InsightHook | null = null;
export function setInsightHook(h: InsightHook | null) {
  onInsight = h;
}

function applyMessage(m: Message, clientId?: string) {
  const prev = state.messages[m.convId]?.find((x) => x.id === m.id);
  const before = new Set(prev && !isLocal(prev) ? prev.collected ?? [] : []);
  set((s) => ({ messages: { ...s.messages, [m.convId]: upsertMessage(s.messages[m.convId] ?? [], m, clientId) } }));
  const added = (m.collected ?? []).filter((t) => !before.has(t));
  // only announce collections that happen live (prev exists = we watched this message render)
  if (added.length && prev && onCollected) onCollected(m, added);
}

// ---------------------------------------------------------------- WebSocket
let ws: WebSocket | null = null;
let wsUser: string | null = null;
let retry = 0;
let retryTimer = 0;
let alive = false;

function wsUrl() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}/ws`;
}

function handle(ev: ServerEvent) {
  switch (ev.type) {
    case 'ready':
      retry = 0;
      set({ conn: 'open' });
      // anything that failed while offline stays failed; anything still "sending" gets re-sent
      for (const list of Object.values(state.messages))
        for (const m of list) if (isLocal(m) && m.local.state === 'sending') rawSend(m.local.payload);
      break;
    case 'message':
    case 'message:update':
      applyMessage(ev.message as Message, ev.type === 'message' ? ev.clientId : undefined);
      break;
    case 'insight': {
      const prev = state.insights[ev.insight.id];
      set((s) => ({ insights: { ...s.insights, [ev.insight.id]: ev.insight } }));
      onInsight?.(ev.insight, prev);
      break;
    }
    case 'conversation':
      set((s) => ({
        convs: { ...s.convs, [ev.conversation.id]: ev.conversation as Conversation },
        messages: s.messages[ev.conversation.id] ? s.messages : { ...s.messages, [ev.conversation.id]: [] },
        rev: s.rev + 1,
      }));
      break;
    case 'user':
      set((s) => ({ users: { ...s.users, [ev.user.id]: ev.user as User } }));
      break;
    case 'typing': {
      const now = Date.now();
      set((s) => ({ typing: { ...s.typing, [ev.convId]: { ...(s.typing[ev.convId] ?? {}), [ev.userId]: now } } }));
      break;
    }
    case 'presence':
      set({ online: ev.online });
      break;
    case 'toast':
      toast({ text: ev.text });
      break;
    case 'error':
      toast({ text: `服务器：${ev.error}`, tone: 'bad' });
      break;
  }
}

function connect(userId: string) {
  clearTimeout(retryTimer);
  wsUser = userId;
  alive = true;
  set({ conn: retry ? 'reconnecting' : 'connecting' });
  const sock = new WebSocket(wsUrl());
  ws = sock;
  sock.onopen = () => sock.send(JSON.stringify({ type: 'hello', userId, guestKey: guestKeyFor(userId) } satisfies ClientEvent));
  sock.onmessage = (e) => {
    try {
      handle(JSON.parse(String(e.data)));
    } catch {
      /* malformed frame: ignore */
    }
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    if (!alive || wsUser !== userId) return;
    retry++;
    set({ conn: retry > 2 ? 'offline' : 'reconnecting' });
    const delay = Math.min(8000, 400 * 2 ** Math.min(retry, 5)) + Math.random() * 300;
    retryTimer = window.setTimeout(async () => {
      // the server may have restarted with a fresh store: resync before reconnecting
      try {
        await refresh(userId);
      } catch {
        /* still down: connect() below will fail again and back off */
      }
      if (alive && wsUser === userId) connect(userId);
    }, delay);
  };
}

export function reconnectNow() {
  if (!wsUser) return;
  retry = Math.max(retry, 1);
  if (ws) ws.close();
  else connect(wsUser);
}

function rawSend(ev: ClientEvent): boolean {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(ev));
    return true;
  }
  return false;
}

let lastTyping = 0;
export function sendTyping(convId: string) {
  const now = Date.now();
  if (now - lastTyping < 2500) return;
  lastTyping = now;
  rawSend({ type: 'typing', convId });
}

export interface SendInput {
  convId: string;
  text: string;
  sentVia?: 'typed' | 'voice';
  voice?: VoiceInfo;
  replyTo?: string;
  senderNote?: string;
  aiAssisted?: boolean;
}

/** Optimistic send: a local bubble appears immediately and is reconciled by the clientId echo. */
export function sendMessage(inp: SendInput): string {
  const me = state.meId!;
  const clientId = uid();
  const payload: Extract<ClientEvent, { type: 'send' }> = { type: 'send', clientId, ...inp };
  const local: LocalMessage = {
    id: 'local_' + clientId,
    convId: inp.convId,
    authorId: me,
    createdAt: Date.now(),
    original: { text: inp.text },
    sentVia: inp.sentVia ?? 'typed',
    voice: inp.voice,
    replyTo: inp.replyTo,
    senderNote: inp.senderNote,
    aiAssisted: inp.aiAssisted ? { kind: 'rewrite', acceptedAt: Date.now() } : undefined,
    renderings: {},
    local: { clientId, state: 'sending', payload },
  };
  set((s) => ({ messages: { ...s.messages, [inp.convId]: [...(s.messages[inp.convId] ?? []), local] } }));
  if (!rawSend(payload)) markFailed(inp.convId, clientId);
  else
    window.setTimeout(() => {
      const m = state.messages[inp.convId]?.find((x) => isLocal(x) && x.local.clientId === clientId);
      if (m && isLocal(m) && m.local.state === 'sending') markFailed(inp.convId, clientId);
    }, 12000);
  return clientId;
}
function markFailed(convId: string, clientId: string) {
  set((s) => ({
    messages: {
      ...s.messages,
      [convId]: (s.messages[convId] ?? []).map((m) => (isLocal(m) && m.local.clientId === clientId ? { ...m, local: { ...m.local, state: 'failed' } } : m)),
    },
  }));
}
export function resendLocal(m: LocalMessage) {
  set((s) => ({
    messages: {
      ...s.messages,
      [m.convId]: (s.messages[m.convId] ?? []).map((x) => (x.id === m.id ? { ...m, createdAt: Date.now(), local: { ...m.local, state: 'sending' } } : x)),
    },
  }));
  if (!rawSend(m.local.payload)) markFailed(m.convId, m.local.clientId);
}
export function discardLocal(m: LocalMessage) {
  set((s) => ({ messages: { ...s.messages, [m.convId]: (s.messages[m.convId] ?? []).filter((x) => x.id !== m.id) } }));
}

// ---------------------------------------------------------------- local patches (after REST calls)
export function putConversation(c: Conversation) {
  set((s) => ({ convs: { ...s.convs, [c.id]: c }, messages: s.messages[c.id] ? s.messages : { ...s.messages, [c.id]: [] } }));
}
export function putUser(u: User) {
  set((s) => ({ users: { ...s.users, [u.id]: u } }));
}
export function putInsight(i: Insight) {
  set((s) => ({ insights: { ...s.insights, [i.id]: i } }));
}

// ---------------------------------------------------------------- session
async function refresh(userId: string) {
  const b = await api.bootstrap(userId);
  // keep any unsent local bubbles across the resync
  const locals: Record<string, LocalMessage[]> = {};
  for (const [cid, list] of Object.entries(state.messages)) locals[cid] = list.filter(isLocal);
  const messages: Record<string, AnyMessage[]> = {};
  for (const c of b.conversations) messages[c.id] = [...((b.messages[c.id] ?? []) as Message[]), ...(locals[c.id] ?? [])];
  set({
    meId: userId,
    // users are filtered per viewer; `me` carries my full persona (pending / private facts included)
    users: { ...Object.fromEntries((b.users as User[]).map((u) => [u.id, u])), [b.me.id]: b.me as User },
    convs: Object.fromEntries((b.conversations as Conversation[]).map((c) => [c.id, c])),
    messages,
    insights: Object.fromEntries(b.insights.map((i) => [i.id, i])),
    llm: b.llm,
    voice: b.voice,
    ocr: !!b.external?.ocr,
    loadError: null,
  });
  return b;
}

/** Become `userId`: load their world, then go live. Safe to call repeatedly (view-as switching). */
export async function startSession(userId: string) {
  alive = false;
  clearTimeout(retryTimer);
  if (ws) {
    const old = ws;
    ws = null;
    old.close();
  }
  retry = 0;
  // keep the previous viewer's world on screen until the new one is ready, then swap atomically
  // (that is what lets the view-as switch animate bubbles across instead of blanking the stream)
  const first = !state.meId;
  if (state.meId !== userId) for (const k of Object.keys(state.messages)) for (const m of state.messages[k]) if (isLocal(m)) discardLocal(m);
  set({ conn: first ? 'loading' : 'connecting', loadError: null, typing: {}, online: [] });
  try {
    const b = await refresh(userId);
    connect(userId);
    return b;
  } catch (e) {
    const msg = e instanceof ApiError ? (e.status === 404 ? '没有这个身份，可能演示数据被重置了' : e.status === 0 ? '连不上服务器' : e.message) : String(e);
    set({ conn: 'error', loadError: msg });
    throw e;
  }
}

export function endSession() {
  alive = false;
  clearTimeout(retryTimer);
  if (ws) {
    const old = ws;
    ws = null;
    old.close();
  }
  set({ meId: null, conn: 'idle', messages: {}, convs: {}, insights: {} });
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => reconnectNow());
}
