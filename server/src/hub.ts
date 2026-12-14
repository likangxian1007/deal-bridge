// Realtime fan-out with per-viewer filtering (design §10 visibility matrix).
import type { WebSocket } from 'ws';
import { store } from './store.js';
import type { Conversation, Insight, Message, ServerEvent, User } from '../../shared/types.js';

/**
 * What `viewerId` may see of a user (design §10): the owner sees every persona fact; anyone else only facts
 * the owner confirmed AND made visible to contacts.
 */
export function publicUser(u: User, viewerId?: string): User {
  if (viewerId && u.id === viewerId) return withoutSecret(u);
  return withoutSecret({ ...u, persona: (u.persona ?? []).filter((f) => f.status === 'confirmed' && f.visibleTo === 'contacts') });
}

/**
 * A guest's key is returned once at join and never again, not even to the guest; the auth-token hash
 * (AUTH_MODE=token) never leaves the server.
 */
export function withoutSecret(u: User): User {
  if (u.guestKey === undefined && u.authTokenHash === undefined) return u;
  const { guestKey: _k, authTokenHash: _h, ...rest } = u;
  return rest;
}

/** Push a user update to the owner and to everyone who shares a conversation with them, each with their own view. */
export function broadcastUser(u: User) {
  const viewers = new Set<string>([u.id]);
  for (const c of store.conversationsOf(u.id)) c.memberIds.forEach((id) => viewers.add(id));
  for (const v of viewers) sendTo(v, { type: 'user', user: publicUser(u, v) });
}

const sockets = new Map<string, Set<WebSocket>>(); // userId -> sockets

export function attach(userId: string, ws: WebSocket) {
  let set = sockets.get(userId);
  if (!set) sockets.set(userId, (set = new Set()));
  set.add(ws);
  broadcastPresence();
}

export function detach(userId: string, ws: WebSocket) {
  sockets.get(userId)?.delete(ws);
  if (!sockets.get(userId)?.size) sockets.delete(userId);
  broadcastPresence();
}

export const online = () => [...sockets.keys()];

export function sendTo(userId: string, ev: ServerEvent) {
  const set = sockets.get(userId);
  if (!set) return;
  const data = JSON.stringify(ev);
  for (const ws of set) if (ws.readyState === 1) ws.send(data);
}

function broadcastPresence() {
  const ev: ServerEvent = { type: 'presence', online: online() };
  for (const id of sockets.keys()) sendTo(id, ev);
}

/** What `viewerId` may see of a message. */
export function viewMessage(m: Message, viewerId: string, conv?: Conversation): Message {
  if (m.authorId === viewerId) return m; // the author previews every rendering
  const c = conv ?? store.conversation(m.convId);
  const own = m.renderings[viewerId];
  return {
    ...m,
    renderings: own ? { [viewerId]: own } : {},
    aiAssisted: c?.settings.discloseAiRewrite ? m.aiAssisted : undefined,
  };
}

export function broadcastMessage(m: Message, type: 'message' | 'message:update' = 'message:update', clientId?: string) {
  const conv = store.conversation(m.convId);
  if (!conv) return;
  for (const uid of conv.memberIds) {
    const ev: ServerEvent =
      type === 'message'
        ? { type, message: viewMessage(m, uid, conv), clientId: uid === m.authorId ? clientId : undefined }
        : { type, message: viewMessage(m, uid, conv) };
    sendTo(uid, ev);
  }
}

export function broadcastConversation(conv: Conversation) {
  for (const uid of conv.memberIds) sendTo(uid, { type: 'conversation', conversation: conv });
}

export function sendInsight(i: Insight) {
  sendTo(i.userId, { type: 'insight', insight: i });
}

export function broadcastToConv(conv: Conversation, ev: ServerEvent, except?: string) {
  for (const uid of conv.memberIds) if (uid !== except) sendTo(uid, ev);
}
