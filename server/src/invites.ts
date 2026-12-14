// F15 join by link (docs/platform-offline.md §1.3 A): invite tokens, guest identities, joining.
// Pure functions over the data model so they can be unit-tested; routes live in index.ts.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { newId } from './store.js';
import type { Conversation, Invite, InvitePreview, InviteState, Level, User } from '../../shared/types.js';

const b64url = (n: number) => randomBytes(n).toString('base64url');

export function makeInvite(createdBy: string, opts: { ttlMs?: number; now?: number; token?: string } = {}): Invite {
  const now = opts.now ?? Date.now();
  const inv: Invite = { token: opts.token ?? b64url(12), createdBy, createdAt: now, uses: 0 };
  if (opts.ttlMs && opts.ttlMs > 0) inv.expiresAt = now + opts.ttlMs;
  return inv;
}

export function inviteState(inv: Invite, now = Date.now()): InviteState {
  if (inv.revokedAt) return 'revoked';
  if (inv.expiresAt && now >= inv.expiresAt) return 'expired';
  return 'valid';
}

export const inviteValid = (inv: Invite, now = Date.now()) => inviteState(inv, now) === 'valid';

/** Find the conversation and invite a token belongs to. */
export function findInvite(convs: Iterable<Conversation>, token: string): { conv: Conversation; invite: Invite } | null {
  if (!token) return null;
  for (const conv of convs) {
    const invite = conv.invites?.find((i) => i.token === token);
    if (invite) return { conv, invite };
  }
  return null;
}

/** Mark an invite revoked (idempotent). Returns false when the token is not one of this conversation's. */
export function revokeInvite(conv: Conversation, token: string, now = Date.now()): Invite | null {
  const inv = conv.invites?.find((i) => i.token === token);
  if (!inv) return null;
  inv.revokedAt ??= now;
  return inv;
}

/** The public preview: title, members' names and languages, validity. Never message content. */
export function invitePreview(conv: Conversation, invite: Invite, members: User[], now = Date.now()): InvitePreview {
  const state = inviteState(invite, now);
  return {
    token: invite.token,
    valid: state === 'valid',
    state,
    conversation: { id: conv.id, title: conv.title, kind: conv.kind, memberCount: conv.memberIds.length },
    members: members.map((u) => ({
      id: u.id,
      name: u.name,
      avatar: u.avatar,
      color: u.color,
      nativeLang: u.nativeLang,
      region: u.region,
      ...(u.guest ? { guest: true as const } : {}),
    })),
    languages: [...new Set(members.map((u) => u.nativeLang))],
  };
}

const LEVELS: Level[] = ['none', 'beginner', 'daily', 'fluent', 'native'];
const PALETTE = ['#E4572E', '#3D7DCA', '#2A9D8F', '#B5589E', '#E9A03B', '#6A4C93', '#1B998B'];

export interface GuestInput {
  name?: unknown;
  nativeLang?: unknown;
  levels?: unknown;
  region?: unknown;
}

/** Validate the join form; returns an error string or null. */
export function guestInputError(b: GuestInput): string | null {
  if (!String(b.name ?? '').trim()) return 'name required';
  if (!/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(String(b.nativeLang ?? ''))) return 'nativeLang must be a language code such as zh, ko, en';
  return null;
}

/** A temporary identity for someone who joined through a link without signing up. */
export function makeGuest(b: GuestInput, opts: { colorIndex?: number; now?: number } = {}): { user: User; guestKey: string } {
  const name = String(b.name).trim().slice(0, 32);
  const nativeLang = String(b.nativeLang);
  const levels: Record<string, Level> = {};
  if (b.levels && typeof b.levels === 'object')
    for (const [lang, lv] of Object.entries(b.levels as Record<string, unknown>))
      if (/^[a-z]{2,3}$/.test(lang) && lang !== nativeLang && LEVELS.includes(lv as Level)) levels[lang] = lv as Level;
  const guestKey = b64url(24);
  const user: User = {
    id: 'u_' + newId(),
    name,
    avatar: [...name].slice(0, 2).join(''),
    color: PALETTE[(opts.colorIndex ?? 0) % PALETTE.length],
    nativeLang,
    region: String(b.region ?? '').slice(0, 40),
    persona: [],
    levels,
    relations: {},
    createdAt: opts.now ?? Date.now(),
    guest: true,
    guestKey,
  };
  return { user, guestKey };
}

/**
 * Demo-level guest auth: only guest identities are checked, and only when a key is presented.
 * Returns false for a guest whose presented key does not match.
 */
export function guestKeyOk(u: User, presented: unknown): boolean {
  if (!u.guest || presented === undefined || presented === null || presented === '') return true;
  const a = Buffer.from(String(presented));
  const b = Buffer.from(u.guestKey ?? '');
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Add `user` to `conv` through `invite`. Throws on an invalid invite. A member joining again changes nothing.
 * Turns a dm into a group once it has more than two members.
 */
export function joinViaInvite(conv: Conversation, invite: Invite, user: User, now = Date.now()): { alreadyMember: boolean } {
  const state = inviteState(invite, now);
  if (state !== 'valid') throw new InviteError(state);
  if (conv.memberIds.includes(user.id)) return { alreadyMember: true };
  conv.memberIds.push(user.id);
  if (conv.kind === 'dm' && conv.memberIds.length > 2) conv.kind = 'group';
  invite.uses += 1;
  return { alreadyMember: false };
}

export class InviteError extends Error {
  constructor(public state: InviteState) {
    super(`invite_${state}`);
  }
}
