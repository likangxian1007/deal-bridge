import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { config, llmConfigured, ROOT } from './config.js';
import { backupDb, getSeedVersion, loadStore, logEvent, newId, readEvents, resetStore, saveNow, setSeedVersion, store } from './store.js';
import { attach, broadcastConversation, broadcastMessage, broadcastToConv, broadcastUser, detach, publicUser, sendInsight, sendTo, viewMessage, withoutSecret } from './hub.js';
import { ask, cancelRender, onMessage, precheck, renderMessage } from './coordinator/index.js';
import { PERSONA_KINDS, makeFact, setFactStatus } from './coordinator/persona.js';
import { claimedUserIds, issueToken, presentedToken, tokenOk, userByToken } from './auth.js';
import { capabilities, voiceRouter } from './voice/index.js';
import { registerProviders } from './voice/providers/index.js';
import { ensureSeedInvite, SEED_VERSION, seedDemo } from './seed.js';
import { InviteError, findInvite, guestInputError, guestKeyOk, invitePreview, inviteState, joinViaInvite, makeGuest, makeInvite, revokeInvite } from './invites.js';
import { OcrUnavailable, isImageDataUrl, ocr, ocrAvailable } from './ocr.js';
import { confirmSheet, externalReply, interpretExternal, rememberExternal, sheetSpan } from './coordinator/external.js';
import { membersOf } from './coordinator/context.js';
import { guessLang } from './coordinator/lang.js';
import type {
  Bootstrap,
  ClientEvent,
  Closeness,
  Conversation,
  EvalEventName,
  ExternalContact,
  JoinResult,
  RelationKind,
  GlossaryEntry,
  Message,
  User,
} from '../../shared/types.js';

const app = express();
// screenshots for /api/external/interpret may be larger than ordinary JSON bodies
const jsonSmall = express.json({ limit: '2mb' });
const jsonLarge = express.json({ limit: '12mb' });
app.use((req, res, next) => (req.path === '/api/external/interpret' ? jsonLarge : jsonSmall)(req, res, next));

const bad = (res: express.Response, code: number, error: string) => res.status(code).json({ error });

// ---------------------------------------------------------------- identity (see auth.ts)
// AUTH_MODE=token: a request that claims a user (?userId, ?viewerId, body.userId, body.creatorId) must carry
// that user's token; persona routes need a token even without a claim. Bootstrap issues the token on first use.
app.use('/api', (req, res, next) => {
  if (config.authMode !== 'token') return next();
  const presented = presentedToken(req);
  const authUser = presented ? userByToken(store.users(), presented) : undefined;
  if (presented && !authUser) return bad(res, 401, 'invalid_token');
  res.locals.authUser = authUser;
  if (req.path === '/bootstrap') return next(); // checks (and first-use issuance) in the route
  if (req.method === 'POST' && /^\/invites\/[^/]+\/join$/.test(req.path) && !req.body?.userId) return next(); // new guest
  for (const id of claimedUserIds(req)) if (authUser?.id !== id) return bad(res, 401, 'auth_required');
  if (/^\/users\/[^/]+\/persona/.test(req.path) && !authUser) return bad(res, 401, 'auth_required');
  next();
});

/** The user the request acts / views as: the token's owner (token mode) or the client's claim (demo mode). */
function actingUserId(req: express.Request, res: express.Response): string {
  if (config.authMode === 'token') return (res.locals.authUser as User | undefined)?.id ?? '';
  return String(req.body?.userId || req.query.userId || req.query.viewerId || '');
}

// ---------------------------------------------------------------- boot data
async function seedIfEmpty() {
  const existed = loadStore();
  if (!config.seedDemo) return;
  if (existed) {
    // a db made from an older demo seed lacks the new scenarios (persona, c_trade…): back it up and reseed
    if (getSeedVersion() >= SEED_VERSION || process.env.RESEED_ON_UPGRADE === '0') return;
    const bak = backupDb(`seed${getSeedVersion()}`);
    console.log(`[seed] demo seed upgraded to v${SEED_VERSION}; old data kept at ${bak}`);
    resetStore();
  }
  const msgs = seedDemo();
  setSeedVersion(SEED_VERSION);
  saveNow();
  if (!llmConfigured()) return;
  // render seed messages in order so each sees the previous context
  (async () => {
    for (const m of msgs) {
      await renderMessage(m).catch(() => {});
    }
    console.log('[seed] demo messages rendered');
  })();
}

// ---------------------------------------------------------------- REST
app.get('/api/health', (_req, res) => res.json({ ok: true, llm: llmConfigured(), model: config.llm.model, ocr: ocrAvailable() }));

// viewer = ?userId (or ?viewerId); without one only shareable confirmed persona facts are returned
app.get('/api/users', (req, res) => {
  const viewer = actingUserId(req, res);
  res.json(store.users().map((u) => publicUser(u, viewer)));
});

app.post('/api/users', (req, res) => {
  const b = req.body ?? {};
  if (!b.name || !b.nativeLang) return bad(res, 400, 'name and nativeLang are required');
  const palette = ['#E4572E', '#3D7DCA', '#2A9D8F', '#B5589E', '#E9A03B', '#6A4C93', '#1B998B'];
  // optional initial persona: [{kind, text, visibleTo?}] written by the person themselves
  const persona = (Array.isArray(b.persona) ? b.persona : [])
    .filter((f: any) => PERSONA_KINDS.includes(f?.kind) && String(f?.text ?? '').trim())
    .slice(0, 30)
    .map((f: any) => makeFact({ kind: f.kind, text: String(f.text).slice(0, 200), visibleTo: f.visibleTo === 'contacts' ? 'contacts' : 'self' }));
  const u: User = {
    id: 'u_' + newId(),
    name: String(b.name).slice(0, 32),
    avatar: String(b.avatar || b.name).slice(0, 2),
    color: b.color || palette[store.users().length % palette.length],
    nativeLang: b.nativeLang,
    region: b.region || '',
    culture: b.culture || '',
    persona,
    levels: b.levels || {},
    relations: b.relations || {},
    createdAt: Date.now(),
  };
  store.putUser(u);
  res.json(withoutSecret(u));
});

app.patch('/api/users/:id', (req, res) => {
  const u = store.user(String(req.params.id));
  if (!u) return bad(res, 404, 'user not found');
  // a caller acting as someone else may not edit this profile; an unidentified caller (old clients) may,
  // but then only gets the public view back: private / pending persona facts go to the owner only
  const acting = actingUserId(req, res);
  if (acting && acting !== u.id) return bad(res, 403, 'only the owner can edit their profile');
  if (config.authMode === 'token' && acting !== u.id) return bad(res, 401, 'auth_required');
  // persona facts are changed through /api/users/:id/persona only
  const allowed = ['name', 'avatar', 'color', 'nativeLang', 'region', 'culture', 'levels', 'relations', 'explainDepthOverride'] as const;
  for (const k of allowed) if (k in (req.body ?? {})) (u as any)[k] = req.body[k];
  store.putUser(u);
  broadcastUser(u);
  res.json(publicUser(u, acting));
});

// ---- 「言外眼中的你」: only the owner may change their own persona (acting user from body.userId or ?userId)
function personaOwner(req: express.Request, res: express.Response): User | null {
  const u = store.user(String(req.params.id));
  if (!u) {
    bad(res, 404, 'user not found');
    return null;
  }
  const acting = actingUserId(req, res);
  if (acting !== u.id) {
    bad(res, 403, 'only the owner can change their persona');
    return null;
  }
  u.persona ??= [];
  return u;
}

app.get('/api/users/:id/persona', (req, res) => {
  const u = store.user(String(req.params.id));
  if (!u) return bad(res, 404, 'user not found');
  res.json(publicUser(u, actingUserId(req, res)).persona ?? []);
});

app.post('/api/users/:id/persona', (req, res) => {
  const u = personaOwner(req, res);
  if (!u) return;
  const { kind, text, visibleTo } = req.body ?? {};
  if (!PERSONA_KINDS.includes(kind)) return bad(res, 400, `kind must be one of ${PERSONA_KINDS.join(', ')}`);
  if (!String(text ?? '').trim()) return bad(res, 400, 'text required');
  const fact = makeFact({ kind, text: String(text).slice(0, 200), source: 'self', status: 'confirmed', visibleTo: visibleTo === 'contacts' ? 'contacts' : 'self' });
  u.persona!.push(fact);
  store.putUser(u);
  broadcastUser(u);
  res.json({ fact, user: publicUser(u, u.id) });
});

app.patch('/api/users/:id/persona/:fid', (req, res) => {
  const u = personaOwner(req, res);
  if (!u) return;
  const f = u.persona!.find((x) => x.id === String(req.params.fid));
  if (!f) return bad(res, 404, 'fact not found');
  const { text, kind, status, visibleTo } = req.body ?? {};
  if (kind !== undefined && !PERSONA_KINDS.includes(kind)) return bad(res, 400, 'bad kind');
  if (status !== undefined && !['confirmed', 'pending', 'rejected'].includes(status)) return bad(res, 400, 'bad status');
  if (visibleTo !== undefined && !['self', 'contacts'].includes(visibleTo)) return bad(res, 400, 'bad visibleTo');
  if (text !== undefined && !String(text).trim()) return bad(res, 400, 'empty text');
  const before = { text: f.text, kind: f.kind, status: f.status, visibleTo: f.visibleTo };
  if (text !== undefined) f.text = String(text).trim().slice(0, 200);
  if (kind !== undefined) f.kind = kind;
  if (visibleTo !== undefined) f.visibleTo = visibleTo;
  f.updatedAt = Date.now();
  // confirming an update (f.supersedes) retires the fact it replaces
  const replaced = status !== undefined ? setFactStatus(u, f, status) : [];
  store.putUser(u);
  broadcastUser(u);
  const data = { factId: f.id, kind: f.kind, source: f.source, fromConvId: f.fromConvId, before, supersedes: f.supersedes };
  if (f.status !== before.status && f.status === 'confirmed') logEvent({ name: 'persona.fact_confirmed', userId: u.id, convId: f.fromConvId, data });
  if (f.status !== before.status && f.status === 'rejected') logEvent({ name: 'persona.fact_rejected', userId: u.id, convId: f.fromConvId, data });
  for (const old of replaced)
    logEvent({ name: 'persona.fact_rejected', userId: u.id, convId: old.fromConvId, data: { factId: old.id, kind: old.kind, source: old.source, replacedBy: f.id } });
  if (f.text !== before.text || f.kind !== before.kind || f.visibleTo !== before.visibleTo)
    logEvent({ name: 'persona.fact_edited', userId: u.id, convId: f.fromConvId, data: { ...data, text: f.text, visibleTo: f.visibleTo } });
  res.json({ fact: f, user: publicUser(u, u.id), ...(replaced.length ? { replaced } : {}) });
});

app.delete('/api/users/:id/persona/:fid', (req, res) => {
  const u = personaOwner(req, res);
  if (!u) return;
  const f = u.persona!.find((x) => x.id === String(req.params.fid));
  if (!f) return bad(res, 404, 'fact not found');
  u.persona = u.persona!.filter((x) => x !== f);
  // a deleted suggestion must not come back
  if (f.source === 'inferred') store.addPersonaTombstone(u.id, f.text);
  store.putUser(u);
  broadcastUser(u);
  res.json({ ok: true, user: publicUser(u, u.id) });
});

app.get('/api/bootstrap', async (req, res) => {
  const me = store.user(String(req.query.userId || ''));
  if (!me) return bad(res, 404, 'user not found');
  // demo-level guest auth (F15): a guest presenting the wrong key is refused; no key = allowed
  if (!guestKeyOk(me, req.query.guestKey)) return bad(res, 403, 'guest_key_mismatch');
  // AUTH_MODE=token: the first bootstrap of a user issues their token (returned once); later ones require it.
  // A guest must also present their guestKey to get one.
  let authToken: string | undefined;
  if (config.authMode === 'token') {
    const authUser = res.locals.authUser as User | undefined;
    if (me.authTokenHash) {
      if (authUser?.id !== me.id) return bad(res, 401, 'auth_required');
    } else {
      if (authUser && authUser.id !== me.id) return bad(res, 401, 'auth_required');
      if (me.guest && !req.query.guestKey) return bad(res, 401, 'guest_key_required');
      authToken = issueToken(me);
      store.putUser(me);
    }
  }
  const conversations = store.conversationsOf(me.id).sort((a, b) => lastAt(b) - lastAt(a));
  const messages: Record<string, Message[]> = {};
  for (const c of conversations) messages[c.id] = store.messages(c.id).map((m) => viewMessage(m, me.id, c));
  const body: Bootstrap = {
    me: publicUser(me, me.id),
    users: store.users().map((u) => publicUser(u, me.id)),
    conversations,
    messages,
    insights: store.insightsOf(me.id),
    llm: { configured: llmConfigured(), model: config.llm.model },
    voice: await capabilities(),
    external: { ocr: ocrAvailable() },
    authMode: config.authMode,
    ...(authToken ? { authToken } : {}),
  };
  res.json(body);
});

function lastAt(c: Conversation) {
  const list = store.messages(c.id);
  return list.length ? list[list.length - 1].createdAt : c.createdAt;
}

app.post('/api/conversations', (req, res) => {
  const { title, kind, memberIds, creatorId } = req.body ?? {};
  const ids: string[] = [...new Set([creatorId, ...(memberIds || [])].filter(Boolean))];
  if (ids.length < 2) return bad(res, 400, 'need at least two members');
  if (ids.some((id) => !store.user(id))) return bad(res, 400, 'unknown member');
  if (kind === 'dm' && ids.length === 2) {
    const existing = store.conversations().find((c) => c.kind === 'dm' && c.memberIds.length === 2 && ids.every((i) => c.memberIds.includes(i)));
    if (existing) return res.json(existing);
  }
  const conv: Conversation = {
    id: 'c_' + newId(),
    kind: kind === 'dm' && ids.length === 2 ? 'dm' : 'group',
    title: title || ids.map((i) => store.user(i)!.name).join('、'),
    memberIds: ids,
    createdAt: Date.now(),
    glossary: [],
    settings: { precheck: true, discloseAiRewrite: true, autoCollectGlossary: true, condition: req.body?.condition || 'B', taskId: req.body?.taskId },
  };
  store.putConversation(conv);
  broadcastConversation(conv);
  res.json(conv);
});

app.patch('/api/conversations/:id', (req, res) => {
  const c = store.conversation(String(req.params.id));
  if (!c) return bad(res, 404, 'conversation not found');
  if (req.body.title) c.title = String(req.body.title).slice(0, 60);
  if (req.body.settings) c.settings = { ...c.settings, ...req.body.settings };
  store.putConversation(c);
  broadcastConversation(c);
  res.json(c);
});

app.post('/api/conversations/:id/members', (req, res) => {
  const c = store.conversation(String(req.params.id));
  const u = store.user(String(req.body?.userId));
  if (!c || !u) return bad(res, 404, 'not found');
  if (!c.memberIds.includes(u.id)) c.memberIds.push(u.id);
  if (c.kind === 'dm' && c.memberIds.length > 2) c.kind = 'group';
  store.putConversation(c);
  broadcastConversation(c);
  res.json(c);
});

// ---- 言外 capabilities (condition B only)
const fullFeatures = (convId: string) => (store.conversation(convId)?.settings.condition ?? 'B') === 'B';

app.post('/api/precheck', async (req, res) => {
  const { convId, userId, draft } = req.body ?? {};
  if (!draft?.trim()) return bad(res, 400, 'empty draft');
  if (!fullFeatures(convId)) return bad(res, 403, 'disabled in this experiment condition');
  try {
    res.json(await precheck(convId, userId, String(draft).trim()));
  } catch (e: any) {
    // design §11: a failed check never blocks sending
    res.status(502).json({ error: e?.message || String(e) });
  }
});

app.post('/api/ask', async (req, res) => {
  const { convId, userId, question, messageId } = req.body ?? {};
  if (!question?.trim()) return bad(res, 400, 'empty question');
  if (!fullFeatures(convId)) return bad(res, 403, 'disabled in this experiment condition');
  try {
    res.json(await ask(convId, userId, String(question).trim(), messageId));
  } catch (e: any) {
    bad(res, 400, e?.message || String(e));
  }
});

app.patch('/api/insights/:id', (req, res) => {
  const i = store.insight(String(req.params.id));
  if (!i) return bad(res, 404, 'not found');
  // an insight is private to its owner (token mode: enforced; demo: a claimed other user is refused)
  const acting = actingUserId(req, res);
  if (config.authMode === 'token' ? acting !== i.userId : acting && acting !== i.userId) return bad(res, 403, 'not your insight');
  const status = req.body?.status;
  if (['inserted', 'dismissed', 'shown'].includes(status)) {
    i.status = status;
    store.touch();
    if (i.kind === 'misunderstanding' && status !== 'shown')
      logEvent({
        name: status === 'inserted' ? 'misunderstanding.clarify_inserted' : 'misunderstanding.dismissed',
        userId: i.userId,
        convId: i.convId,
        messageId: i.messageId,
      });
  }
  sendInsight(i);
  res.json(i);
});

// ---- glossary (versioned, member edits lock entries)
/** optional other spellings of a term: up to 10 non-empty strings of at most 40 characters */
function cleanAliases(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = [...new Set(v.map((x) => String(x ?? '').trim()).filter((x) => x && x.length <= 40))].slice(0, 10);
  return out.length ? out : undefined;
}

function glossaryEntry(req: express.Request, res: express.Response): [Conversation, GlossaryEntry] | null {
  const c = store.conversation(String(req.params.id));
  const g = c?.glossary.find((x) => x.id === String(req.params.gid));
  if (!c || !g) {
    bad(res, 404, 'entry not found');
    return null;
  }
  return [c, g];
}

app.post('/api/conversations/:id/glossary', (req, res) => {
  const c = store.conversation(String(req.params.id));
  if (!c) return bad(res, 404, 'conversation not found');
  const { userId, term, kind, meanings, note } = req.body ?? {};
  if (!term?.trim()) return bad(res, 400, 'term required');
  const existing = c.glossary.find((g) => g.term.toLowerCase() === term.trim().toLowerCase());
  if (existing && !existing.removed) return res.status(409).json({ error: 'exists', current: existing });
  const now = Date.now();
  const entry: GlossaryEntry = {
    id: newId(),
    term: term.trim(),
    lang: req.body.lang || 'zh',
    kind: kind || 'term',
    meanings: meanings || {},
    note,
    source: 'member',
    lockedBy: userId,
    version: 1,
    history: [{ version: 1, term: term.trim(), meanings: meanings || {}, note, editedBy: userId, at: now }],
    createdBy: userId,
    createdAt: now,
    updatedAt: now,
    ...(cleanAliases(req.body.aliases) ? { aliases: cleanAliases(req.body.aliases) } : {}),
  };
  if (existing) c.glossary = c.glossary.filter((g) => g !== existing);
  c.glossary.push(entry);
  store.putConversation(c);
  broadcastConversation(c);
  logEvent({ name: 'glossary.edited', userId, convId: c.id, data: { term: entry.term, op: 'add' } });
  res.json(entry);
});

app.patch('/api/conversations/:id/glossary/:gid', (req, res) => {
  const found = glossaryEntry(req, res);
  if (!found) return;
  const [c, g] = found;
  const { userId, baseVersion, term, meanings, note, kind } = req.body ?? {};
  if (baseVersion !== undefined && baseVersion !== g.version) return res.status(409).json({ error: 'version conflict', current: g });
  if (term) g.term = String(term).trim();
  if (meanings) g.meanings = { ...g.meanings, ...meanings };
  if (note !== undefined) g.note = note;
  if (kind) g.kind = kind;
  if (req.body?.aliases !== undefined) g.aliases = cleanAliases(req.body.aliases);
  g.version += 1;
  g.lockedBy = userId;
  g.source = 'member';
  g.suggestion = undefined;
  g.updatedAt = Date.now();
  g.history.push({ version: g.version, term: g.term, meanings: { ...g.meanings }, note: g.note, editedBy: userId, at: g.updatedAt });
  store.putConversation(c);
  broadcastConversation(c);
  logEvent({ name: 'glossary.edited', userId, convId: c.id, data: { term: g.term, op: 'edit', version: g.version } });
  res.json(g);
});

app.post('/api/conversations/:id/glossary/:gid/revert', (req, res) => {
  const found = glossaryEntry(req, res);
  if (!found) return;
  const [c, g] = found;
  const { userId, version } = req.body ?? {};
  const target = g.history.find((h) => h.version === version);
  if (!target) return bad(res, 404, 'version not found');
  g.term = target.term;
  g.meanings = { ...target.meanings };
  g.note = target.note;
  g.version += 1;
  g.lockedBy = userId;
  g.updatedAt = Date.now();
  g.history.push({ version: g.version, term: g.term, meanings: { ...g.meanings }, note: g.note, editedBy: userId, at: g.updatedAt });
  store.putConversation(c);
  broadcastConversation(c);
  logEvent({ name: 'glossary.reverted', userId, convId: c.id, data: { term: g.term, to: version } });
  res.json(g);
});

app.delete('/api/conversations/:id/glossary/:gid', (req, res) => {
  const found = glossaryEntry(req, res);
  if (!found) return;
  const [c, g] = found;
  g.removed = true;
  g.updatedAt = Date.now();
  store.putConversation(c);
  broadcastConversation(c);
  logEvent({ name: 'glossary.edited', userId: String(req.query.userId || ''), convId: c.id, data: { term: g.term, op: 'remove' } });
  res.json({ ok: true });
});

app.post('/api/conversations/:id/glossary/:gid/restore', (req, res) => {
  const found = glossaryEntry(req, res);
  if (!found) return;
  const [c, g] = found;
  g.removed = false;
  store.putConversation(c);
  broadcastConversation(c);
  res.json(g);
});

// ---- messages
app.post('/api/messages/:id/share', (req, res) => {
  const m = store.findMessage(String(req.params.id));
  const { userId, annotationId } = req.body ?? {};
  const r = m?.renderings[userId];
  const a = r?.annotations.find((x) => x.id === annotationId);
  if (!m || !r || !a) return bad(res, 404, 'annotation not found');
  a.visibility = 'conversation';
  a.sharedBy = userId;
  m.sharedNotes = [...(m.sharedNotes ?? []).filter((n) => n.annotation.id !== a.id), { annotation: a, sharedBy: userId, lang: r.lang }];
  store.touch();
  broadcastMessage(m);
  logEvent({ name: 'annotation.shared', userId, convId: m.convId, messageId: m.id, data: { kind: a.kind } });
  res.json({ ok: true });
});

app.post('/api/messages/:id/retry', (req, res) => {
  const m = store.findMessage(String(req.params.id));
  if (!m) return bad(res, 404, 'not found');
  renderMessage(m).catch(() => {});
  res.json({ ok: true });
});

app.post('/api/messages/:id/edit', (req, res) => {
  const m = store.findMessage(String(req.params.id));
  const { userId, text } = req.body ?? {};
  if (!m || m.authorId !== userId) return bad(res, 403, 'only the author can edit');
  if (!text?.trim()) return bad(res, 400, 'empty text');
  // the render in flight for the old text is superseded: its quick pass / full rendering / fallback are dropped
  cancelRender(m.id);
  // the original of each version is immutable: keep the old one, write a new version
  m.versions = [...(m.versions ?? []), { text: m.original.text, createdAt: m.createdAt }];
  m.original = { text: String(text).trim() };
  m.renderings = {};
  store.touch();
  broadcastMessage(m);
  renderMessage(m).catch(() => {});
  res.json({ ok: true });
});

// ---------------------------------------------------------------- F15 join by link
const isMember = (c: Conversation | undefined, userId: unknown): c is Conversation => Boolean(c && typeof userId === 'string' && c.memberIds.includes(userId));

app.get('/api/conversations/:id/invites', (req, res) => {
  const c = store.conversation(String(req.params.id));
  if (!c) return bad(res, 404, 'conversation not found');
  if (!isMember(c, String(req.query.userId || ''))) return bad(res, 403, 'members only');
  res.json((c.invites ?? []).map((i) => ({ ...i, url: `/join/${i.token}` })));
});

app.post('/api/conversations/:id/invites', (req, res) => {
  const c = store.conversation(String(req.params.id));
  if (!c) return bad(res, 404, 'conversation not found');
  const { userId, ttlHours } = req.body ?? {};
  if (!isMember(c, userId)) return bad(res, 403, 'members only');
  const ttl = Number(ttlHours);
  const invite = makeInvite(userId, { ttlMs: Number.isFinite(ttl) && ttl > 0 ? Math.min(ttl, 24 * 365) * 3_600_000 : undefined });
  c.invites = [...(c.invites ?? []), invite];
  store.putConversation(c);
  broadcastConversation(c);
  logEvent({ name: 'invite.created', userId, convId: c.id, data: { token: invite.token, expiresAt: invite.expiresAt } });
  res.json({ token: invite.token, url: `/join/${invite.token}`, invite });
});

app.delete('/api/conversations/:id/invites/:token', (req, res) => {
  const c = store.conversation(String(req.params.id));
  if (!c) return bad(res, 404, 'conversation not found');
  const userId = String(req.query.userId || req.body?.userId || '');
  if (!isMember(c, userId)) return bad(res, 403, 'members only');
  const invite = revokeInvite(c, String(req.params.token));
  if (!invite) return bad(res, 404, 'invite not found');
  store.putConversation(c);
  broadcastConversation(c);
  logEvent({ name: 'invite.revoked', userId, convId: c.id, data: { token: invite.token, uses: invite.uses } });
  res.json({ ok: true, invite });
});

// public preview: title, member names and languages, validity — never message content
app.get('/api/invites/:token', (req, res) => {
  const found = findInvite(store.conversations(), String(req.params.token));
  if (!found) return res.status(404).json({ error: 'invite_not_found', valid: false });
  res.json(invitePreview(found.conv, found.invite, membersOf(found.conv)));
});

app.post('/api/invites/:token/join', (req, res) => {
  const found = findInvite(store.conversations(), String(req.params.token));
  if (!found) return res.status(404).json({ error: 'invite_not_found' });
  const { conv, invite } = found;
  const b = req.body ?? {};
  let user: User | undefined;
  let guestKey: string | undefined;
  if (b.userId) {
    user = store.user(String(b.userId));
    if (!user) return bad(res, 404, 'user not found');
    if (!guestKeyOk(user, b.guestKey)) return bad(res, 403, 'guest_key_mismatch');
  } else {
    const err = guestInputError(b);
    if (err) return bad(res, 400, err);
  }
  try {
    if (!user) {
      // validate the invite before creating anyone
      const state = inviteState(invite);
      if (state !== 'valid') throw new InviteError(state);
      const g = makeGuest(b, { colorIndex: store.users().length });
      user = g.user;
      guestKey = g.guestKey;
      store.putUser(user);
    }
    const { alreadyMember } = joinViaInvite(conv, invite, user);
    if (!alreadyMember) {
      store.putConversation(conv);
      // existing messages are not re-rendered for the newcomer; new messages render for them as usual
      broadcastConversation(conv);
      broadcastUser(user);
      logEvent({ name: 'invite.joined', userId: user.id, convId: conv.id, data: { token: invite.token, guest: Boolean(user.guest), nativeLang: user.nativeLang } });
    }
    const body: JoinResult = { user: publicUser(user, user.id), conversation: conv, ...(guestKey ? { guestKey } : {}), ...(alreadyMember ? { alreadyMember } : {}) };
    res.json(body);
  } catch (e) {
    if (e instanceof InviteError) return res.status(410).json({ error: e.message, state: e.state });
    throw e;
  }
});

// ---------------------------------------------------------------- F16 external contacts (owner only)
const RELATION_KINDS: RelationKind[] = ['senior', 'peer', 'junior'];
const CLOSENESS: Closeness[] = ['formal', 'friendly', 'close'];
const LANG_RE = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/;

function contactFields(b: any, into: Partial<ExternalContact>): string | null {
  if ('name' in b) {
    if (!String(b.name ?? '').trim()) return 'name required';
    into.name = String(b.name).trim().slice(0, 40);
  }
  if ('nativeLang' in b) {
    if (b.nativeLang && !LANG_RE.test(String(b.nativeLang))) return 'bad nativeLang';
    into.nativeLang = b.nativeLang || undefined;
  }
  if ('relation' in b) {
    const r = b.relation;
    if (r && (!RELATION_KINDS.includes(r.kind) || !CLOSENESS.includes(r.closeness))) return 'relation must be {kind: senior|peer|junior, closeness: formal|friendly|close}';
    into.relation = r ? { kind: r.kind, closeness: r.closeness } : undefined;
  }
  if ('persona' in b) into.persona = String(b.persona ?? '').trim().slice(0, 300) || undefined;
  return null;
}

function ownContact(req: express.Request, res: express.Response): ExternalContact | null {
  const c = store.externalContact(String(req.params.id));
  const userId = String(req.body?.userId || req.query.userId || '');
  if (!c) {
    bad(res, 404, 'contact not found');
    return null;
  }
  if (c.ownerId !== userId) {
    bad(res, 403, 'only the owner can access this contact');
    return null;
  }
  return c;
}

app.get('/api/external-contacts', (req, res) => {
  const userId = String(req.query.userId || '');
  if (!store.user(userId)) return bad(res, 404, 'user not found');
  res.json(store.externalContactsOf(userId).sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt)));
});

app.get('/api/external-contacts/:id', (req, res) => {
  const c = ownContact(req, res);
  if (c) res.json(c);
});

app.post('/api/external-contacts', (req, res) => {
  const b = req.body ?? {};
  if (!store.user(String(b.userId || ''))) return bad(res, 404, 'user not found');
  const fields: Partial<ExternalContact> = {};
  const err = contactFields({ name: b.name, ...b }, fields);
  if (err) return bad(res, 400, err);
  const c: ExternalContact = { ...fields, id: 'xc_' + newId(), ownerId: b.userId, name: fields.name!, createdAt: Date.now() };
  store.putExternalContact(c);
  res.json(c);
});

app.patch('/api/external-contacts/:id', (req, res) => {
  const c = ownContact(req, res);
  if (!c) return;
  const fields: Partial<ExternalContact> = {};
  const err = contactFields(req.body ?? {}, fields);
  if (err) return bad(res, 400, err);
  Object.assign(c, fields, { updatedAt: Date.now() });
  if (req.body?.clearHistory) c.history = [];
  store.putExternalContact(c);
  res.json(c);
});

app.delete('/api/external-contacts/:id', (req, res) => {
  const c = ownContact(req, res);
  if (!c) return;
  store.deleteExternalContact(c.id);
  res.json({ ok: true });
});

/** Resolve {userId, contactId?} for the external routes; null after sending an error. */
function externalParties(req: express.Request, res: express.Response): { me: User; contact?: ExternalContact } | null {
  const me = store.user(String(req.body?.userId || ''));
  if (!me) {
    bad(res, 404, 'user not found');
    return null;
  }
  if (!req.body?.contactId) return { me };
  const contact = store.externalContact(String(req.body.contactId));
  if (!contact) {
    bad(res, 404, 'contact not found');
    return null;
  }
  if (contact.ownerId !== me.id) {
    bad(res, 403, 'only the owner can use this contact');
    return null;
  }
  return { me, contact };
}

app.post('/api/external/interpret', async (req, res) => {
  const p = externalParties(req, res);
  if (!p) return;
  const { imageDataUrl, context } = req.body ?? {};
  let text = String(req.body?.text ?? '').trim();
  let ocrProvider: string | undefined;
  if (imageDataUrl !== undefined && imageDataUrl !== null && imageDataUrl !== '') {
    if (!isImageDataUrl(imageDataUrl)) return bad(res, 400, 'imageDataUrl must be a data:image/(png|jpeg|webp|gif);base64 URL');
    if (!ocrAvailable())
      return res.status(422).json({
        error: 'vision_unsupported',
        message: '当前模型不支持读图（DeepSeek 只接受文字）。请粘贴文字，或在浏览器端识别截图文字后再发送；服务端可配置 VISION_MODEL 启用读图。',
      });
    try {
      const r = await ocr(imageDataUrl, { langHint: p.contact?.nativeLang });
      ocrProvider = r.provider;
      text = [text, r.text].filter(Boolean).join('\n');
    } catch (e: any) {
      if (e instanceof OcrUnavailable) return res.status(422).json({ error: 'vision_unsupported' });
      return res.status(502).json({ error: 'ocr_failed', message: e?.message || String(e) });
    }
  }
  if (!text) return bad(res, 400, 'text or imageDataUrl required');
  if (text.length > 4000) return bad(res, 413, 'text too long (max 4000 characters)');
  try {
    const result = await interpretExternal({ reader: p.me, contact: p.contact, text, context: typeof context === 'string' ? context : undefined, ocrProvider });
    if (p.contact) rememberExternal(p.contact, 'them', text);
    logEvent({
      name: 'external.interpreted',
      userId: p.me.id,
      data: {
        contactId: p.contact?.id,
        sourceLang: result.sourceLang,
        fromImage: Boolean(ocrProvider),
        contextLevel: result.contextLevel,
        confidence: result.confidence,
        missingContext: Boolean(result.missingContext),
        annotations: result.annotations.length,
        kinds: result.annotations.map((a) => a.kind),
        keyFacts: result.keyFacts.length,
        keyFactsOk: result.keyFacts.every((k) => k.ok),
      },
    });
    res.json(result);
  } catch (e: any) {
    res.status(502).json({ error: e?.message || String(e) });
  }
});

app.post('/api/external/reply', async (req, res) => {
  const p = externalParties(req, res);
  if (!p) return;
  const { theirMessage, context, targetLang: tl } = req.body ?? {};
  const draft = String(req.body?.draft ?? '').trim();
  if (!draft) return bad(res, 400, 'empty draft');
  if (draft.length > 2000) return bad(res, 413, 'draft too long (max 2000 characters)');
  const targetLang =
    p.contact?.nativeLang ||
    (typeof tl === 'string' && LANG_RE.test(tl) ? tl : '') ||
    (typeof theirMessage === 'string' && theirMessage.trim() ? guessLang(theirMessage) : '') ||
    (p.contact?.history?.find((h) => h.role === 'them') ? guessLang(p.contact.history.find((h) => h.role === 'them')!.text) : '');
  if (!targetLang) return bad(res, 400, "target language unknown: set the contact's nativeLang, or pass targetLang / theirMessage");
  try {
    const result = await externalReply({
      sender: p.me,
      contact: p.contact,
      draft,
      targetLang,
      theirMessage: typeof theirMessage === 'string' ? theirMessage : undefined,
      context: typeof context === 'string' ? context : undefined,
    });
    logEvent({
      name: 'external.reply_checked',
      userId: p.me.id,
      data: {
        contactId: p.contact?.id,
        targetLang,
        draft,
        risk: result.risk,
        issues: result.issues.length,
        rewrite: result.rewrite,
        newCommitments: result.meaningCheck?.newCommitments,
        keyFactsChanged: result.meaningCheck?.keyFactsChanged,
        draftMissing: result.translation.draftMissing,
        rewriteMissing: result.translation.rewriteMissing,
      },
    });
    res.json(result);
  } catch (e: any) {
    // like the in-chat check, a failure never blocks the user: they can still copy their own text
    res.status(502).json({ error: e?.message || String(e) });
  }
});

// ---------------------------------------------------------------- F19 on-site confirmation sheet
app.post('/api/conversations/:id/confirm-sheet', async (req, res) => {
  const c = store.conversation(String(req.params.id));
  if (!c) return bad(res, 404, 'conversation not found');
  const { userId, fromMessageId, toMessageId } = req.body ?? {};
  if (!isMember(c, userId)) return bad(res, 403, 'members only');
  if (!fullFeatures(c.id)) return bad(res, 403, 'disabled in this experiment condition');
  const span = sheetSpan(store.messages(c.id), fromMessageId || undefined, toMessageId || undefined);
  if (!Array.isArray(span)) return bad(res, 400, span.error);
  try {
    const sheet = await confirmSheet(c.id, store.user(userId)!, span, fromMessageId || undefined, toMessageId || undefined);
    logEvent({
      name: 'confirm_sheet.generated',
      userId,
      convId: c.id,
      data: {
        fromMessageId: sheet.fromMessageId,
        toMessageId: sheet.toMessageId,
        messages: sheet.messageCount,
        items: sheet.items.length,
        flagged: sheet.items.filter((i) => !i.ok).length,
        kinds: sheet.items.map((i) => i.kind),
        languages: sheet.languages,
      },
    });
    res.json(sheet);
  } catch (e: any) {
    res.status(502).json({ error: e?.message || String(e) });
  }
});

// ---- evaluation events (design §13)
app.post('/api/events', (req, res) => {
  const { name, userId, convId, messageId, data } = req.body ?? {};
  if (!name || !userId) return bad(res, 400, 'name and userId required');
  logEvent({ name: name as EvalEventName, userId, convId, messageId, data });
  // F16: a reply copied into the other app becomes context for that contact
  if (name === 'external.reply_copied' && data && typeof data.contactId === 'string' && typeof data.text === 'string') {
    const c = store.externalContact(data.contactId);
    if (c && c.ownerId === userId) rememberExternal(c, 'me', data.text);
  }
  res.json({ ok: true });
});

// The export is open (researcher tool), so persona fact texts are redacted here: they may be private or
// pending. data/events.jsonl on disk keeps them for offline analysis.
const PERSONA_TEXT_KEYS = ['text', 'before', 'evidence'];
function redactEvent(e: ReturnType<typeof readEvents>[number]) {
  if (!String(e.name).startsWith('persona.') || !e.data) return e;
  const data = Object.fromEntries(Object.entries(e.data).filter(([k]) => !PERSONA_TEXT_KEYS.includes(k)));
  return { ...e, data: { ...data, redacted: true } };
}

app.get('/api/events', (req, res) => {
  const events = readEvents().map(redactEvent);
  if (req.query.format === 'csv') {
    res.type('text/csv');
    res.send(
      ['at,name,userId,convId,messageId,data']
        .concat(events.map((e) => [new Date(e.at).toISOString(), e.name, e.userId, e.convId ?? '', e.messageId ?? '', JSON.stringify(e.data ?? {}).replace(/"/g, '""')].map((v) => `"${v}"`).join(',')))
        .join('\n'),
    );
    return;
  }
  res.json(events);
});

app.post('/api/demo/reset', (_req, res) => {
  resetStore();
  fs.rmSync(path.join(config.dataDir, 'events.jsonl'), { force: true });
  const msgs = seedDemo();
  saveNow();
  (async () => {
    for (const m of msgs) await renderMessage(m).catch(() => {});
  })();
  res.json({ ok: true });
});

// ---- voice
app.use('/api/voice', voiceRouter());
app.use('/audio', express.static(path.join(config.dataDir, 'audio')));

// ---- static web build (production)
const webDist = path.join(ROOT, 'web', 'dist');
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get(/^\/(?!api|audio|ws).*/, (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
}

// ---------------------------------------------------------------- WebSocket
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  let userId: string | null = null;
  ws.on('message', (raw) => {
    let ev: ClientEvent;
    try {
      ev = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (ev.type === 'hello') {
      const who = store.user(ev.userId);
      if (!who) return ws.send(JSON.stringify({ type: 'error', error: 'unknown user' }));
      if (!guestKeyOk(who, ev.guestKey)) return ws.send(JSON.stringify({ type: 'error', error: 'guest_key_mismatch' }));
      if (config.authMode === 'token' && !tokenOk(who, ev.authToken)) return ws.send(JSON.stringify({ type: 'error', error: 'unauthorized' }));
      userId = ev.userId;
      attach(userId, ws);
      ws.send(JSON.stringify({ type: 'ready', userId }));
      return;
    }
    if (!userId) return;
    if (ev.type === 'typing') {
      const c = store.conversation(ev.convId);
      if (c?.memberIds.includes(userId)) broadcastToConv(c, { type: 'typing', convId: c.id, userId }, userId);
      return;
    }
    if (ev.type === 'send') {
      const c = store.conversation(ev.convId);
      if (!c?.memberIds.includes(userId)) return;
      const text = String(ev.text || '').trim();
      if (!text) return;
      const m: Message = {
        id: newId(),
        convId: c.id,
        authorId: userId,
        createdAt: Date.now(),
        original: { text },
        sentVia: ev.sentVia === 'voice' ? 'voice' : 'typed',
        voice: ev.voice,
        replyTo: ev.replyTo,
        senderNote: ev.senderNote?.trim() || undefined,
        aiAssisted: ev.aiAssisted ? { kind: 'rewrite', acceptedAt: Date.now() } : undefined,
        renderings: {},
      };
      store.addMessage(m);
      broadcastMessage(m, 'message', ev.clientId);
      if (m.sentVia === 'voice') logEvent({ name: 'voice.sent', userId, convId: c.id, messageId: m.id });
      onMessage(m);
    }
  });
  ws.on('close', () => userId && detach(userId, ws));
});

// keep-alive
setInterval(() => {
  for (const ws of wss.clients) if (ws.readyState === 1) ws.ping();
}, 30_000);

registerProviders();
await seedIfEmpty();
if (ensureSeedInvite()) saveNow();
server.listen(config.port, config.host, () => {
  console.log(`言外 Subtext server on http://localhost:${config.port}  (LLM: ${llmConfigured() ? config.llm.model : 'NOT CONFIGURED'})`);
});

process.on('SIGINT', () => {
  saveNow();
  process.exit(0);
});

void sendTo;
