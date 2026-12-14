// Identity. AUTH_MODE=demo (default): the acting user is whoever the client claims (?userId / body.userId),
// which is what the UI's "view as" member switcher relies on. AUTH_MODE=token: the server issues a per-user
// secret on the user's first bootstrap (trust on first use, like a guest's guestKey) and every request acting
// as a user must present it; only its sha256 is stored. Pure helpers; the middleware lives in index.ts.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { User } from '../../shared/types.js';

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

/** Create a new secret for `u` (replacing any previous one); returns the plaintext, which is never stored. */
export function issueToken(u: User): string {
  const token = randomBytes(24).toString('base64url');
  u.authTokenHash = hashToken(token);
  return token;
}

export function tokenOk(u: User | undefined, presented: unknown): boolean {
  if (!u?.authTokenHash || typeof presented !== 'string' || !presented) return false;
  const a = Buffer.from(hashToken(presented), 'hex');
  const b = Buffer.from(u.authTokenHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The user a presented token belongs to, if any. */
export function userByToken(users: Iterable<User>, presented: unknown): User | undefined {
  if (typeof presented !== 'string' || !presented) return undefined;
  for (const u of users) if (tokenOk(u, presented)) return u;
  return undefined;
}

interface ReqLike {
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, unknown>;
  body?: unknown;
}

const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

/** Authorization: Bearer <t> | X-Auth-Token: <t> | ?authToken= | body.authToken */
export function presentedToken(req: ReqLike): string | undefined {
  const h = req.headers['authorization'];
  const bearer = typeof h === 'string' ? /^Bearer\s+(.+)$/i.exec(h.trim())?.[1] : undefined;
  const x = req.headers['x-auth-token'];
  const body = req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body) ? (req.body as Record<string, unknown>) : {};
  return bearer || str(Array.isArray(x) ? x[0] : x) || str(req.query?.authToken) || str(body.authToken);
}

/** Every user id the request claims to act as or view as. */
export function claimedUserIds(req: ReqLike): string[] {
  const body = req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body) ? (req.body as Record<string, unknown>) : {};
  const ids = [str(req.query?.userId), str(req.query?.viewerId), str(body.userId), str(body.creatorId)].filter(Boolean) as string[];
  return [...new Set(ids)];
}
