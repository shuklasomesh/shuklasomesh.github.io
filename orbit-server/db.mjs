// Orbit database: one SQLite file. Users, items (JSON), full-text search, resumes, settings.
import { DatabaseSync } from 'node:sqlite';
import { SERVER_KEYS, searchText } from './search-text.mjs';

export { SERVER_KEYS, searchText };


export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      pass_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      data TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS items_user_created ON items (user_id, created_at DESC);
    CREATE VIRTUAL TABLE IF NOT EXISTS items_fts USING fts5(item_id UNINDEXED, user_id UNINDEXED, body, tokenize = 'porter unicode61');
CREATE TABLE IF NOT EXISTS job_pool (
      id TEXT PRIMARY KEY,
      board TEXT NOT NULL,
      company TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      remote INTEGER NOT NULL DEFAULT 0,
      url TEXT NOT NULL DEFAULT '',
      apply_url TEXT NOT NULL DEFAULT '',
      posted_at TEXT NOT NULL,
      text TEXT,
      added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS job_pool_posted ON job_pool (posted_at DESC);
    CREATE TABLE IF NOT EXISTS job_boards (
      key TEXT PRIMARY KEY,
      company TEXT NOT NULL DEFAULT '',
      fetched_at TEXT,
      ok INTEGER NOT NULL DEFAULT 1,
      n INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      added_by INTEGER
    );
    CREATE TABLE IF NOT EXISTS resumes (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE TABLE IF NOT EXISTS resume_versions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_id TEXT,
      label TEXT NOT NULL,
      data TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE TABLE IF NOT EXISTS settings (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      PRIMARY KEY (user_id, key)
    );
  `);
  return db;
}


export function makeRepo(db) {
  const q = {
    userCount: db.prepare('SELECT COUNT(*) AS n FROM users'),
    firstUser: db.prepare('SELECT id FROM users ORDER BY id LIMIT 1'),
    userByEmail: db.prepare('SELECT id, pass_hash FROM users WHERE email = ?'),
    addUser: db.prepare('INSERT INTO users (email, pass_hash) VALUES (?, ?)'),
    list: db.prepare('SELECT id, data FROM items WHERE user_id = ? ORDER BY created_at DESC, rowid DESC'),
    get: db.prepare('SELECT data FROM items WHERE id = ? AND user_id = ?'),
    owner: db.prepare('SELECT user_id FROM items WHERE id = ?'),
    count: db.prepare('SELECT COUNT(*) AS n FROM items WHERE user_id = ?'),
    insert: db.prepare('INSERT INTO items (id, user_id, data) VALUES (?, ?, ?)'),
    update: db.prepare("UPDATE items SET data = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND user_id = ?"),
    del: db.prepare('DELETE FROM items WHERE id = ? AND user_id = ?'),
    ftsDel: db.prepare('DELETE FROM items_fts WHERE item_id = ?'),
    ftsAdd: db.prepare('INSERT INTO items_fts (item_id, user_id, body) VALUES (?, ?, ?)'),
    search: db.prepare(`SELECT item_id AS id, snippet(items_fts, 2, '[', ']', ' … ', 14) AS snip, bm25(items_fts) AS rank
      FROM items_fts WHERE items_fts MATCH ? AND user_id = ? ORDER BY rank LIMIT ?`),
    resumeGet: db.prepare('SELECT data, updated_at FROM resumes WHERE user_id = ?'),
    resumeSet: db.prepare(`INSERT INTO resumes (user_id, data) VALUES (?, ?)
      ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`),
    verAdd: db.prepare('INSERT INTO resume_versions (id, user_id, item_id, label, data, notes) VALUES (?, ?, ?, ?, ?, ?)'),
    verSet: db.prepare('UPDATE resume_versions SET data = ?, notes = ?, label = ? WHERE id = ? AND user_id = ?'),
    verGet: db.prepare('SELECT id, item_id, label, data, notes, created_at FROM resume_versions WHERE id = ? AND user_id = ?'),
    verList: db.prepare('SELECT id, item_id, label, notes, created_at FROM resume_versions WHERE user_id = ? ORDER BY created_at DESC, rowid DESC'),
    verDel: db.prepare('DELETE FROM resume_versions WHERE id = ? AND user_id = ?'),
    setGet: db.prepare('SELECT value FROM settings WHERE user_id = ? AND key = ?'),
    setPut: db.prepare('INSERT INTO settings (user_id, key, value) VALUES (?, ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value'),
    dueReminders: db.prepare(`SELECT id, user_id, data FROM items WHERE json_extract(data, '$.remind_at') IS NOT NULL
      AND json_extract(data, '$.remind_at') <= ?
      AND json_extract(data, '$.remind_sent_for') IS NOT json_extract(data, '$.remind_at')
      AND json_extract(data, '$.status') NOT IN ('done', 'archived')`),
  };

  const index = (id, uid, d) => { q.ftsDel.run(id); q.ftsAdd.run(id, uid, searchText(d)); };

  return {
    q,
    userCount: () => q.userCount.get().n,
    firstUserId: () => q.firstUser.get()?.id ?? null,
    adminUsers: (since) => db.prepare(`SELECT u.id, u.email, u.created_at,
        (SELECT COUNT(*) FROM items i WHERE i.user_id = u.id) AS items,
        (SELECT COUNT(*) FROM items i WHERE i.user_id = u.id AND i.created_at > ?) AS week,
        (SELECT MAX(created_at) FROM items i WHERE i.user_id = u.id) AS last_item,
        (SELECT value FROM settings s WHERE s.user_id = u.id AND s.key = 'last_seen') AS last_seen,
        (SELECT value FROM settings s WHERE s.user_id = u.id AND s.key = 'push_subs') AS push,
        (SELECT COUNT(*) FROM resumes r WHERE r.user_id = u.id) AS resume
        FROM users u ORDER BY u.id`).all(since),
    adminActivity: (uid, since) => db.prepare(`SELECT substr(created_at, 1, 10) AS day, json_extract(data, '$.kind') AS kind, COUNT(*) AS n
        FROM items WHERE user_id = ? AND created_at > ? GROUP BY 1, 2 ORDER BY 1 DESC`).all(uid, since),
    userById: (id) => db.prepare('SELECT id, email FROM users WHERE id = ?').get(id) ?? null,
    userIds: () => db.prepare('SELECT id FROM users ORDER BY id').all().map((r) => r.id),
    list: (uid) => q.list.all(uid).map((r) => ({ ...JSON.parse(r.data), id: r.id })),
    get(uid, id) { const r = q.get.get(id, uid); return r ? { ...JSON.parse(r.data), id } : null; },
    count: (uid) => q.count.get(uid).n,

    /* A write from the browser: keeps the server-owned keys from what is stored. */
    putFromClient(uid, id, body) {
      const own = q.owner.get(id);
      if (own && own.user_id !== uid) return { ok: false, status: 409 };
      const prev = own ? JSON.parse(q.get.get(id, uid).data) : {};
      const data = { ...body, id };
      for (const k of SERVER_KEYS) { if (k in prev) data[k] = prev[k]; else delete data[k]; }
      const s = JSON.stringify(data);
      if (own) q.update.run(s, id, uid); else q.insert.run(id, uid, s);
      index(id, uid, data);
      return { ok: true, created: !own, data };
    },

    /* A write from the server itself: only the server-owned keys change. */
    patchServer(uid, id, patch) {
      const r = q.get.get(id, uid); if (!r) return null;
      const data = JSON.parse(r.data);
      for (const [k, v] of Object.entries(patch)) {
        if (!SERVER_KEYS.includes(k)) throw new Error('not a server key: ' + k);
        data[k] = k === 'enrich' && v && typeof v === 'object' ? { ...(data.enrich || {}), ...v } : v;
      }
      q.update.run(JSON.stringify(data), id, uid);
      index(id, uid, data);
      return { ...data, id };
    },

    /* The server creating an item (Telegram, radar). */
    insertServer(uid, data) {
      q.insert.run(data.id, uid, JSON.stringify(data));
      index(data.id, uid, data);
      return data;
    },

    /* everything of one person, for good */
    delUser(uid) { for (const t of ['items_fts', 'items', 'resume_versions', 'resumes', 'settings']) db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(uid); db.prepare('DELETE FROM users WHERE id = ?').run(uid); },
    del(uid, id) { const r = q.del.run(id, uid); if (r.changes) q.ftsDel.run(id); },

    /* Keyword search over everything. words: plain words; any=true means OR. */
    search(uid, words, { any = false, limit = 20 } = {}) {
      const toks = [...new Set(words.flatMap((w) => String(w).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []))].filter((t) => t.length > 1).slice(0, 24);
      if (!toks.length) return [];
      const match = toks.map((t) => `"${t}"*`).join(any ? ' OR ' : ' ');
      try { return q.search.all(match, uid, limit); } catch { return []; }
    },

    getResume(uid) { const r = q.resumeGet.get(uid); return r ? { ...JSON.parse(r.data), updated_at: r.updated_at } : null; },
    setResume(uid, data) { const { updated_at, ...clean } = data; q.resumeSet.run(uid, JSON.stringify(clean)); },
    addVersion(uid, v) { q.verAdd.run(v.id, uid, v.item_id ?? null, v.label, JSON.stringify(v.data), JSON.stringify(v.notes || [])); return v; },
    setVersion(uid, id, data, notes, label) { return q.verSet.run(JSON.stringify(data), JSON.stringify(notes || []), label, id, uid).changes > 0; },
    getVersion(uid, id) { const r = q.verGet.get(id, uid); return r ? { ...r, data: JSON.parse(r.data), notes: JSON.parse(r.notes) } : null; },
    listVersions: (uid) => q.verList.all(uid).map((r) => ({ ...r, notes: JSON.parse(r.notes) })),
    delVersion: (uid, id) => q.verDel.run(id, uid),

    userByPageHandle(h) { return db.prepare("SELECT user_id AS id FROM settings WHERE key = 'page_handle' AND value = ? ORDER BY rowid LIMIT 1").get(JSON.stringify(h))?.id ?? null; },
    userByMailKey(key) { return db.prepare("SELECT user_id AS id FROM settings WHERE key = 'mail_key' AND value = ?").get(JSON.stringify(key))?.id ?? null; },
    userByIngestKey(key) { return db.prepare("SELECT user_id AS id FROM settings WHERE key = 'ingest_key' AND value = ?").get(JSON.stringify(key))?.id ?? null; },
    /* daily jobs: one shared pool of postings, filled from company career boards */
    jobBoards() { return db.prepare('SELECT * FROM job_boards ORDER BY key').all(); },
    jobBoardsAdd(list) { const st = db.prepare('INSERT OR IGNORE INTO job_boards (key, company, added_by) VALUES (?, ?, ?)'); for (const b of list) st.run(b.key, b.company || '', b.added_by ?? null); },
    jobBoardsDue(before, limit) { return db.prepare('SELECT * FROM job_boards WHERE fetched_at IS NULL OR fetched_at < ? ORDER BY fetched_at IS NOT NULL, fetched_at LIMIT ?').all(before, limit); },
    jobBoardMark(key, { at, ok, n, error, company }) { db.prepare("UPDATE job_boards SET fetched_at = ?, ok = ?, n = ?, error = ?, company = CASE WHEN ? <> '' THEN ? ELSE company END WHERE key = ?").run(at, ok ? 1 : 0, n || 0, error || null, company || '', company || '', key); },
    jobPoolAdd(jobs) {
      const st = db.prepare('INSERT OR IGNORE INTO job_pool (id, board, company, title, location, remote, url, apply_url, posted_at, text) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const j of jobs) st.run(j.id, j.board, j.company || '', j.title, j.location || '', j.remote ? 1 : 0, j.url || '', j.apply_url || '', j.posted_at, j.text || null);
    },
    jobPoolSince(since, limit) { return db.prepare('SELECT id, board, company, title, location, remote, url, apply_url, posted_at, text IS NOT NULL AS has_text FROM job_pool WHERE posted_at >= ? ORDER BY posted_at DESC LIMIT ?').all(since, limit); },
    jobPoolGet(id) { return db.prepare('SELECT * FROM job_pool WHERE id = ?').get(id) ?? null; },
    jobPoolSetText(id, text) { db.prepare('UPDATE job_pool SET text = ? WHERE id = ?').run(text, id); },
    jobPoolPrune(before) { db.prepare('DELETE FROM job_pool WHERE posted_at < ?').run(before); },
    settingsLike(uid, prefix) { return db.prepare('SELECT key, value FROM settings WHERE user_id = ? AND substr(key, 1, ?) = ?').all(uid, prefix.length, prefix).map((r) => ({ key: r.key, value: JSON.parse(r.value) })); },
    delSetting(uid, key) { db.prepare('DELETE FROM settings WHERE user_id = ? AND key = ?').run(uid, key); },
    getSetting(uid, key, dflt = null) { const r = q.setGet.get(uid, key); return r ? JSON.parse(r.value) : dflt; },
    /* writes only when the key is free; true for the one caller that got it */
    takeSetting(uid, key, value) { return db.prepare('INSERT INTO settings (user_id, key, value) VALUES (?, ?, ?) ON CONFLICT(user_id, key) DO NOTHING').run(uid, key, JSON.stringify(value)).changes > 0; },
    setSetting(uid, key, value) { q.setPut.run(uid, key, JSON.stringify(value)); },

    dueReminders: (nowIso) => q.dueReminders.all(nowIso).map((r) => ({ id: r.id, user_id: r.user_id, data: JSON.parse(r.data) })),
  };
}
