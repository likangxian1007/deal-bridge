// Client side of the pre-send check: one in-flight request per draft, cached results,
// and a never-blocking failure path (design §11: a failed check never stops a message).
import { api, ApiError } from '../lib/api';
import type { PrecheckResult } from '../lib/types';

export type CheckState =
  | { s: 'idle' }
  | { s: 'checking'; draft: string }
  | { s: 'done'; draft: string; r: PrecheckResult }
  | { s: 'failed'; draft: string; why: 'disabled' | 'error' | 'offline' };

interface Entry {
  p: Promise<PrecheckResult>;
  r?: PrecheckResult;
  err?: CheckState & { s: 'failed' };
  ctrl: AbortController;
  at: number;
}
const cache = new Map<string, Entry>();
const key = (convId: string, userId: string, draft: string) => `${convId}|${userId}|${draft}`;

export function startCheck(convId: string, userId: string, draft: string): Entry {
  const k = key(convId, userId, draft);
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < 5 * 60_000 && !hit.err) return hit;
  const ctrl = new AbortController();
  const e: Entry = { ctrl, at: Date.now(), p: null as unknown as Promise<PrecheckResult> };
  e.p = api.precheck({ convId, userId, draft }, ctrl.signal).then(
    (r) => {
      e.r = r;
      return r;
    },
    (x) => {
      e.err = { s: 'failed', draft, why: x instanceof ApiError ? (x.status === 403 ? 'disabled' : x.status === 0 ? 'offline' : 'error') : 'error' };
      cache.delete(k);
      throw x;
    },
  );
  e.p.catch(() => {});
  cache.set(k, e);
  if (cache.size > 60) cache.delete(cache.keys().next().value!);
  return e;
}

export function peek(convId: string, userId: string, draft: string): Entry | undefined {
  return cache.get(key(convId, userId, draft));
}

/** Abort every in-flight check of this conversation except the one for `keep`. */
export function abortOthers(convId: string, userId: string, keep: string) {
  const k0 = key(convId, userId, keep);
  for (const [k, e] of cache) if (k !== k0 && k.startsWith(convId + '|' + userId + '|') && !e.r && !e.err) {
    e.ctrl.abort();
    cache.delete(k);
  }
}

export const risky = (r?: PrecheckResult) => !!r && (r.risk === 'medium' || r.risk === 'high') && (r.issues.length > 0 || !!r.rewrite);
