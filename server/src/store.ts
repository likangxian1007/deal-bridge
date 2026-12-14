// Tiny JSON-file store. Good enough for a prototype; swap for SQLite/Postgres when needed.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { customAlphabet } from 'nanoid';
import { config } from './config.js';
import type { Conversation, EvalEvent, ExternalContact, Insight, Message, User } from '../../shared/types.js';

export const newId = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 12);

interface DB {
  version: 1;
  users: Record<string, User>;
  conversations: Record<string, Conversation>;
  messages: Record<string, Message[]>; // by convId, chronological
  insights: Insight[];
  /** userId -> texts of inferred persona facts the owner deleted (never re-suggest them) */
  personaTombstones?: Record<string, string[]>;
  /** F16: light profiles of people the users chat with in other apps, by id */
  externalContacts?: Record<string, ExternalContact>;
  /** version of the demo seed this db was created from (absent = 1) */
  seedVersion?: number;
}

export const getSeedVersion = () => db.seedVersion ?? 1;
export function setSeedVersion(v: number) {
  db.seedVersion = v;
  save();
}
/** Move db.json aside (kept as a backup) so the next boot starts from a fresh seed. */
export function backupDb(tag: string): string | null {
  if (!fs.existsSync(dbFile())) return null;
  const to = path.join(config.dataDir, `db.${tag}-${Date.now()}.json`);
  fs.copyFileSync(dbFile(), to);
  return to;
}

const dbFile = () => path.join(config.dataDir, 'db.json');
const eventsFile = () => path.join(config.dataDir, 'events.jsonl');

let db: DB = { version: 1, users: {}, conversations: {}, messages: {}, insights: [] };
let saveTimer: NodeJS.Timeout | null = null;

export function loadStore(): boolean {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.mkdirSync(path.join(config.dataDir, 'audio'), { recursive: true });
  if (fs.existsSync(dbFile())) {
    try {
      db = JSON.parse(fs.readFileSync(dbFile(), 'utf8'));
      return true;
    } catch (e) {
      console.error('[store] db.json is corrupt, starting fresh', e);
    }
  }
  return false;
}

export function resetStore() {
  db = { version: 1, users: {}, conversations: {}, messages: {}, insights: [] };
  saveNow();
}

export function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveNow();
  }, 300);
}

export function saveNow() {
  fs.mkdirSync(config.dataDir, { recursive: true });
  const tmp = dbFile() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
  fs.renameSync(tmp, dbFile());
}

export const store = {
  users: () => Object.values(db.users),
  user: (id: string) => db.users[id],
  putUser(u: User) {
    db.users[u.id] = u;
    save();
    return u;
  },
  conversations: () => Object.values(db.conversations),
  conversation: (id: string) => db.conversations[id],
  conversationsOf: (userId: string) => Object.values(db.conversations).filter((c) => c.memberIds.includes(userId)),
  putConversation(c: Conversation) {
    db.conversations[c.id] = c;
    db.messages[c.id] ??= [];
    save();
    return c;
  },
  messages: (convId: string) => db.messages[convId] ?? [],
  message(convId: string, id: string) {
    return (db.messages[convId] ?? []).find((m) => m.id === id);
  },
  findMessage(id: string) {
    for (const list of Object.values(db.messages)) {
      const m = list.find((x) => x.id === id);
      if (m) return m;
    }
    return undefined;
  },
  addMessage(m: Message) {
    (db.messages[m.convId] ??= []).push(m);
    save();
    return m;
  },
  insightsOf: (userId: string) => db.insights.filter((i) => i.userId === userId),
  insight: (id: string) => db.insights.find((i) => i.id === id),
  addInsight(i: Insight) {
    db.insights.push(i);
    save();
    return i;
  },
  personaTombstones: (userId: string) => db.personaTombstones?.[userId] ?? [],
  addPersonaTombstone(userId: string, text: string) {
    db.personaTombstones ??= {};
    (db.personaTombstones[userId] ??= []).push(text);
    save();
  },
  externalContactsOf: (ownerId: string) => Object.values(db.externalContacts ?? {}).filter((c) => c.ownerId === ownerId),
  externalContact: (id: string) => db.externalContacts?.[id],
  putExternalContact(c: ExternalContact) {
    (db.externalContacts ??= {})[c.id] = c;
    save();
    return c;
  },
  deleteExternalContact(id: string) {
    if (db.externalContacts) delete db.externalContacts[id];
    save();
  },
  touch: save,
};

export const anonId = (userId: string) => (userId && userId !== 'ai' ? 'P-' + createHash('sha1').update(userId).digest('hex').slice(0, 8) : userId);

/** Append an evaluation event (docs/evaluation.md §6.1), enriched with condition / task / anonymised user id. */
export function logEvent(e: Omit<EvalEvent, 'at'> & { at?: number }) {
  const conv = e.convId ? db.conversations[e.convId] : undefined;
  const line =
    JSON.stringify({
      at: Date.now(),
      anonUserId: anonId(e.userId),
      condition: conv?.settings.condition ?? 'B',
      taskId: conv?.settings.taskId,
      ...e,
    }) + '\n';
  fs.appendFile(eventsFile(), line, () => {});
}

export function readEvents(): EvalEvent[] {
  if (!fs.existsSync(eventsFile())) return [];
  return fs
    .readFileSync(eventsFile(), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}
