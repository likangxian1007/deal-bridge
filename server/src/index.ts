import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { config, llmConfigured, ROOT } from './config.js';
import { loadStore, logEvent, newId, readEvents, resetStore, saveNow, store } from './store.js';
import { attach, broadcastConversation, broadcastMessage, broadcastToConv, detach, sendInsight, sendTo, viewMessage } from './hub.js';
import { ask, onMessage, precheck, renderMessage } from './coordinator/index.js';
import { capabilities, voiceRouter } from './voice/index.js';
import { registerProviders } from './voice/providers/index.js';
import { seedDemo } from './seed.js';
import type {
  Bootstrap,
  ClientEvent,
  Conversation,
  EvalEventName,
  GlossaryEntry,
  Message,
  User,
} from '../../shared/types.js';

const app = express();
app.use(express.json({ limit: '2mb' }));

const bad = (res: express.Response, code: number, error: string) => res.status(code).json({ error });

// ---------------------------------------------------------------- boot data
async function seedIfEmpty() {
  const existed = loadStore();
  if (existed || !config.seedDemo) return;
  const msgs = seedDemo();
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
app.get('/api/health', (_req, res) => res.json({ ok: true, llm: llmConfigured(), model: config.llm.model }));

app.get('/api/users', (_req, res) => res.json(store.users()));

app.post('/api/users', (req, res) => {
  const b = req.body ?? {};
  if (!b.name || !b.nativeLang) return bad(res, 400, 'name and nativeLang are required');
  const palette = ['#E4572E', '#3D7DCA', '#2A9D8F', '#B5589E', '#E9A03B', '#6A4C93', '#1B998B'];
  const u: User = {
    id: 'u_' + newId(),
    name: String(b.name).slice(0, 32),
    avatar: String(b.avatar || b.name).slice(0, 2),
    color: b.color || palette[store.users().length % palette.length],
    nativeLang: b.nativeLang,
    region: b.region || '',
    culture: b.culture || '',
    levels: b.levels || {},
    relations: b.relations || {},
    createdAt: Date.now(),
  };
  store.putUser(u);
  res.json(u);
});

app.patch('/api/users/:id', (req, res) => {
  const u = store.user(String(req.params.id));
  if (!u) return bad(res, 404, 'user not found');
  const allowed = ['name', 'avatar', 'color', 'nativeLang', 'region', 'culture', 'levels', 'relations', 'explainDepthOverride'] as const;
  for (const k of allowed) if (k in req.body) (u as any)[k] = req.body[k];
  store.putUser(u);
  for (const c of store.conversationsOf(u.id)) broadcastToConv(c, { type: 'user', user: u });
  res.json(u);
});

app.get('/api/bootstrap', async (req, res) => {
  const me = store.user(String(req.query.userId || ''));
  if (!me) return bad(res, 404, 'user not found');
  const conversations = store.conversationsOf(me.id).sort((a, b) => lastAt(b) - lastAt(a));
  const messages: Record<string, Message[]> = {};
  for (const c of conversations) messages[c.id] = store.messages(c.id).map((m) => viewMessage(m, me.id, c));
  const body: Bootstrap = {
    me,
    users: store.users(),
    conversations,
    messages,
    insights: store.insightsOf(me.id),
    llm: { configured: llmConfigured(), model: config.llm.model },
    voice: await capabilities(),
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
  // the original of each version is immutable: keep the old one, write a new version
  m.versions = [...(m.versions ?? []), { text: m.original.text, createdAt: m.createdAt }];
  m.original = { text: String(text).trim() };
  m.renderings = {};
  store.touch();
  broadcastMessage(m);
  renderMessage(m).catch(() => {});
  res.json({ ok: true });
});

// ---- evaluation events (design §13)
app.post('/api/events', (req, res) => {
  const { name, userId, convId, messageId, data } = req.body ?? {};
  if (!name || !userId) return bad(res, 400, 'name and userId required');
  logEvent({ name: name as EvalEventName, userId, convId, messageId, data });
  res.json({ ok: true });
});

app.get('/api/events', (req, res) => {
  const events = readEvents();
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
      if (!store.user(ev.userId)) return ws.send(JSON.stringify({ type: 'error', error: 'unknown user' }));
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
server.listen(config.port, config.host, () => {
  console.log(`言外 Subtext server on http://localhost:${config.port}  (LLM: ${llmConfigured() ? config.llm.model : 'NOT CONFIGURED'})`);
});

process.on('SIGINT', () => {
  saveNow();
  process.exit(0);
});

void sendTo;
