import { DatabaseSync } from 'node:sqlite';
import type { Item, Kind } from '../shared/schema.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS nests (
  id TEXT PRIMARY KEY,
  invite_code TEXT UNIQUE,
  started_on TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  nest_id TEXT NOT NULL REFERENCES nests(id),
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  avatar TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  prefs TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  nest_id TEXT NOT NULL REFERENCES nests(id),
  kind TEXT NOT NULL,
  data TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS items_nest_seq ON items(nest_id, seq);
CREATE INDEX IF NOT EXISTS items_kind ON items(kind, deleted);
CREATE TABLE IF NOT EXISTS hearts (
  id TEXT PRIMARY KEY,
  nest_id TEXT NOT NULL REFERENCES nests(id),
  from_user TEXT NOT NULL,
  day TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS hearts_nest_day ON hearts(nest_id, day);
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  keys TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS native_push (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS uploads (
  id TEXT PRIMARY KEY,
  nest_id TEXT NOT NULL REFERENCES nests(id),
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sent (
  key TEXT PRIMARY KEY,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS recovery_codes (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

export interface UserRow {
  id: string;
  nest_id: string;
  username: string;
  name: string;
  avatar: string;
  /** Profile photo (an upload id), shown instead of the emoji when set. */
  photo: string | null;
  pass_hash: string;
  prefs: string;
  created_at: number;
}

export interface NestRow {
  id: string;
  invite_code: string | null;
  started_on: string | null;
  /** The couple's cover photo (an upload id) for the home screen. */
  cover: string | null;
  created_at: number;
}

interface ItemRow {
  id: string;
  nest_id: string;
  kind: string;
  data: string;
  created_by: string;
  created_at: number;
  updated_by: string;
  updated_at: number;
  deleted: number;
  seq: number;
}

export type Db = ReturnType<typeof openDb>;

export function openDb(file: string) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  // Columns added after the first release: add them to older databases.
  const columns = (table: string) => (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
  if (!columns('users').includes('photo')) db.exec('ALTER TABLE users ADD COLUMN photo TEXT');
  if (!columns('nests').includes('cover')) db.exec('ALTER TABLE nests ADD COLUMN cover TEXT');

  // Single process: a monotonic in-memory counter orders every item change.
  let seq = Number((db.prepare('SELECT COALESCE(MAX(seq), 0) AS s FROM items').get() as { s: number }).s);

  const toItem = (r: ItemRow): Item => ({
    id: r.id,
    kind: r.kind as Kind,
    data: JSON.parse(r.data),
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedBy: r.updated_by,
    updatedAt: r.updated_at,
    deleted: r.deleted === 1,
    seq: r.seq,
  });

  const q = {
    userById: db.prepare('SELECT * FROM users WHERE id = ?'),
    userByName: db.prepare('SELECT * FROM users WHERE username = ?'),
    usersInNest: db.prepare('SELECT * FROM users WHERE nest_id = ? ORDER BY created_at'),
    nestById: db.prepare('SELECT * FROM nests WHERE id = ?'),
    nestByInvite: db.prepare('SELECT * FROM nests WHERE invite_code = ?'),
    nestCount: db.prepare('SELECT COUNT(*) AS n FROM nests'),
    itemById: db.prepare('SELECT * FROM items WHERE id = ?'),
    itemsSince: db.prepare('SELECT * FROM items WHERE nest_id = ? AND seq > ? ORDER BY seq'),
    liveItems: db.prepare('SELECT * FROM items WHERE nest_id = ? AND deleted = 0 ORDER BY seq'),
    liveItemsOfKind: db.prepare('SELECT * FROM items WHERE kind = ? AND deleted = 0'),
    upsertItem: db.prepare(`
      INSERT INTO items (id, nest_id, kind, data, created_by, created_at, updated_by, updated_at, deleted, seq)
      VALUES ($id, $nest, $kind, $data, $by, $now, $by, $now, 0, $seq)
      ON CONFLICT(id) DO UPDATE SET data = $data, updated_by = $by, updated_at = $now, seq = $seq`),
    deleteItem: db.prepare('UPDATE items SET deleted = 1, updated_by = ?, updated_at = ?, seq = ? WHERE id = ?'),
  };

  return {
    raw: db,
    get seq() {
      return seq;
    },

    tx<T>(fn: () => T): T {
      db.exec('BEGIN IMMEDIATE');
      try {
        const out = fn();
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },

    userById: (id: string) => q.userById.get(id) as UserRow | undefined,
    userByName: (username: string) => q.userByName.get(username) as UserRow | undefined,
    usersInNest: (nestId: string) => q.usersInNest.all(nestId) as unknown as UserRow[],
    nestById: (id: string) => q.nestById.get(id) as NestRow | undefined,
    nestByInvite: (code: string) => q.nestByInvite.get(code) as NestRow | undefined,
    nestCount: () => (q.nestCount.get() as { n: number }).n,

    item(id: string): (Item & { nestId: string }) | undefined {
      const r = q.itemById.get(id) as ItemRow | undefined;
      return r ? { ...toItem(r), nestId: r.nest_id } : undefined;
    },
    itemsSince(nestId: string, since: number): Item[] {
      const rows = (since > 0 ? q.itemsSince.all(nestId, since) : q.liveItems.all(nestId)) as unknown as ItemRow[];
      return rows.map(toItem);
    },
    liveItemsOfKind(kind: Kind): (Item & { nestId: string })[] {
      return (q.liveItemsOfKind.all(kind) as unknown as ItemRow[]).map((r) => ({ ...toItem(r), nestId: r.nest_id }));
    },
    putItem(nestId: string, id: string, kind: Kind, data: unknown, by: string, now: number): Item {
      seq += 1;
      q.upsertItem.run({ $id: id, $nest: nestId, $kind: kind, $data: JSON.stringify(data), $by: by, $now: now, $seq: seq });
      return toItem(q.itemById.get(id) as unknown as ItemRow);
    },
    deleteItem(id: string, by: string, now: number): Item {
      seq += 1;
      q.deleteItem.run(by, now, seq, id);
      return toItem(q.itemById.get(id) as unknown as ItemRow);
    },

    wasSent(key: string): boolean {
      return db.prepare('SELECT 1 FROM sent WHERE key = ?').get(key) !== undefined;
    },
    markSent(key: string, now: number) {
      db.prepare('INSERT OR IGNORE INTO sent (key, at) VALUES (?, ?)').run(key, now);
    },
    getMeta(key: string): string | undefined {
      return (db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined)?.value;
    },
    setMeta(key: string, value: string) {
      db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
    },
    close: () => db.close(),
  };
}
