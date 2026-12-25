// The same repo as db.mjs, on Cloudflare D1. Every method is async.
import { SERVER_KEYS, searchText } from './search-text.mjs';

export function makeD1Repo(DB) {
  const one = (sql, ...a) => DB.prepare(sql).bind(...a).first();
  const all = async (sql, ...a) => (await DB.prepare(sql).bind(...a).all()).results;
  const run = (sql, ...a) => DB.prepare(sql).bind(...a).run();
  const indexStmts = (id, uid, d) => [
    DB.prepare('DELETE FROM items_fts WHERE item_id = ?').bind(id),
    DB.prepare('INSERT INTO items_fts (item_id, user_id, body) VALUES (?, ?, ?)').bind(id, uid, searchText(d)),
  ];
  const getRaw = (uid, id) => one('SELECT data FROM items WHERE id = ? AND user_id = ?', id, uid);

  return {
    async userCount() { return (await one('SELECT COUNT(*) AS n FROM users')).n; },
    async userIds() { return (await all('SELECT id FROM users ORDER BY id')).map((r) => r.id); },
    /* the owner's users page: counts only, never what people saved */
    async adminUsers(since) {
      return all(`SELECT u.id, u.email, u.created_at,
        (SELECT COUNT(*) FROM items i WHERE i.user_id = u.id) AS items,
        (SELECT COUNT(*) FROM items i WHERE i.user_id = u.id AND i.created_at > ?) AS week,
        (SELECT MAX(created_at) FROM items i WHERE i.user_id = u.id) AS last_item,
        (SELECT value FROM settings s WHERE s.user_id = u.id AND s.key = 'last_seen') AS last_seen,
        (SELECT value FROM settings s WHERE s.user_id = u.id AND s.key = 'push_subs') AS push,
        (SELECT COUNT(*) FROM resumes r WHERE r.user_id = u.id) AS resume
        FROM users u ORDER BY u.id`, since);
    },
    async adminActivity(uid, since) {
      return all(`SELECT substr(created_at, 1, 10) AS day, json_extract(data, '$.kind') AS kind, COUNT(*) AS n
        FROM items WHERE user_id = ? AND created_at > ? GROUP BY 1, 2 ORDER BY 1 DESC`, uid, since);
    },
    async firstUserId() { return (await one('SELECT id FROM users ORDER BY id LIMIT 1'))?.id ?? null; },
    userByEmail: (email) => one('SELECT id, email, pass_hash FROM users WHERE email = ?', email),
    userById: (id) => one('SELECT id, email FROM users WHERE id = ?', id),
    async addUser(email, hash) { const r = await run('INSERT INTO users (email, pass_hash) VALUES (?, ?)', email, hash); return r.meta.last_row_id; },
    setPassword: (id, hash) => run('UPDATE users SET pass_hash = ? WHERE id = ?', hash, id),

    async list(uid) { return (await all('SELECT id, data FROM items WHERE user_id = ? ORDER BY created_at DESC, rowid DESC', uid)).map((r) => ({ ...JSON.parse(r.data), id: r.id })); },
    async get(uid, id) { const r = await getRaw(uid, id); return r ? { ...JSON.parse(r.data), id } : null; },
    async count(uid) { return (await one('SELECT COUNT(*) AS n FROM items WHERE user_id = ?', uid)).n; },

    async putFromClient(uid, id, body) {
      const own = await one('SELECT user_id, data FROM items WHERE id = ?', id);
      if (own && own.user_id !== uid) return { ok: false, status: 409 };
      const prev = own ? JSON.parse(own.data) : {};
      const data = { ...body, id };
      for (const k of SERVER_KEYS) { if (k in prev) data[k] = prev[k]; else delete data[k]; }
      const s = JSON.stringify(data);
      const write = own
        ? DB.prepare("UPDATE items SET data = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND user_id = ?").bind(s, id, uid)
        : DB.prepare('INSERT INTO items (id, user_id, data) VALUES (?, ?, ?)').bind(id, uid, s);
      await DB.batch([write, ...indexStmts(id, uid, data)]);
      return { ok: true, created: !own, data };
    },

    async patchServer(uid, id, patch) {
      const r = await getRaw(uid, id); if (!r) return null;
      const data = JSON.parse(r.data);
      for (const [k, v] of Object.entries(patch)) {
        if (!SERVER_KEYS.includes(k)) throw new Error('not a server key: ' + k);
        data[k] = k === 'enrich' && v && typeof v === 'object' ? { ...(data.enrich || {}), ...v } : v;
      }
      await DB.batch([DB.prepare("UPDATE items SET data = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND user_id = ?").bind(JSON.stringify(data), id, uid), ...indexStmts(id, uid, data)]);
      return { ...data, id };
    },

    async insertServer(uid, data) {
      await DB.batch([DB.prepare('INSERT INTO items (id, user_id, data) VALUES (?, ?, ?)').bind(data.id, uid, JSON.stringify(data)), ...indexStmts(data.id, uid, data)]);
      return data;
    },

    /* everything of one person, for good */
    async delUser(uid) { await DB.batch([...['items_fts', 'items', 'resume_versions', 'resumes', 'settings'].map((t) => DB.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(uid)), DB.prepare('DELETE FROM users WHERE id = ?').bind(uid)]); },
    async del(uid, id) {
      const r = await run('DELETE FROM items WHERE id = ? AND user_id = ?', id, uid);
      if (r.meta.changes) await run('DELETE FROM items_fts WHERE item_id = ?', id);
    },

    async search(uid, words, { any = false, limit = 20 } = {}) {
      const toks = [...new Set(words.flatMap((w) => String(w).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []))].filter((t) => t.length > 1).slice(0, 24);
      if (!toks.length) return [];
      const match = toks.map((t) => `"${t}"*`).join(any ? ' OR ' : ' ');
      try {
        return await all(`SELECT item_id AS id, snippet(items_fts, 2, '[', ']', ' … ', 14) AS snip, bm25(items_fts) AS rank
          FROM items_fts WHERE items_fts MATCH ? AND user_id = ? ORDER BY rank LIMIT ?`, match, uid, limit);
      } catch { return []; }
    },

    async getResume(uid) { const r = await one('SELECT data, updated_at FROM resumes WHERE user_id = ?', uid); return r ? { ...JSON.parse(r.data), updated_at: r.updated_at } : null; },
    async setResume(uid, data) {
      const { updated_at, ...clean } = data;
      await run(`INSERT INTO resumes (user_id, data) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`, uid, JSON.stringify(clean));
    },
    async addVersion(uid, v) { await run('INSERT INTO resume_versions (id, user_id, item_id, label, data, notes) VALUES (?, ?, ?, ?, ?, ?)', v.id, uid, v.item_id ?? null, v.label, JSON.stringify(v.data), JSON.stringify(v.notes || [])); return v; },
    async setVersion(uid, id, data, notes, label) { return (await run('UPDATE resume_versions SET data = ?, notes = ?, label = ? WHERE id = ? AND user_id = ?', JSON.stringify(data), JSON.stringify(notes || []), label, id, uid)).meta.changes > 0; },
    async getVersion(uid, id) { const r = await one('SELECT id, item_id, label, data, notes, created_at FROM resume_versions WHERE id = ? AND user_id = ?', id, uid); return r ? { ...r, data: JSON.parse(r.data), notes: JSON.parse(r.notes) } : null; },
    async listVersions(uid) { return (await all('SELECT id, item_id, label, notes, created_at FROM resume_versions WHERE user_id = ? ORDER BY created_at DESC, rowid DESC', uid)).map((r) => ({ ...r, notes: JSON.parse(r.notes) })); },
    delVersion: (uid, id) => run('DELETE FROM resume_versions WHERE id = ? AND user_id = ?', id, uid),

    async userByPageHandle(h) { return (await one("SELECT user_id AS id FROM settings WHERE key = 'page_handle' AND value = ? ORDER BY rowid LIMIT 1", JSON.stringify(h)))?.id ?? null; },
    async userByMailKey(key) { return (await one("SELECT user_id AS id FROM settings WHERE key = 'mail_key' AND value = ?", JSON.stringify(key)))?.id ?? null; },
    async userByIngestKey(key) { return (await one("SELECT user_id AS id FROM settings WHERE key = 'ingest_key' AND value = ?", JSON.stringify(key)))?.id ?? null; },
    /* daily jobs: one shared pool of postings, filled from company career boards */
    async jobBoards() { return all('SELECT * FROM job_boards ORDER BY key'); },
    async jobBoardsAdd(list) { if (!list.length) return; await DB.batch(list.map((b) => DB.prepare('INSERT OR IGNORE INTO job_boards (key, company, added_by) VALUES (?, ?, ?)').bind(b.key, b.company || '', b.added_by ?? null))); },
    jobBoardsDue: (before, limit) => all('SELECT * FROM job_boards WHERE fetched_at IS NULL OR fetched_at < ? ORDER BY fetched_at IS NOT NULL, fetched_at LIMIT ?', before, limit),
    jobBoardMark: (key, { at, ok, n, error, company }) => run("UPDATE job_boards SET fetched_at = ?, ok = ?, n = ?, error = ?, company = CASE WHEN ? <> '' THEN ? ELSE company END WHERE key = ?", at, ok ? 1 : 0, n || 0, error || null, company || '', company || '', key),
    async jobPoolAdd(jobs) {
      for (let i = 0; i < jobs.length; i += 50) {
        await DB.batch(jobs.slice(i, i + 50).map((j) => DB.prepare('INSERT OR IGNORE INTO job_pool (id, board, company, title, location, remote, url, apply_url, posted_at, text) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(j.id, j.board, j.company || '', j.title, j.location || '', j.remote ? 1 : 0, j.url || '', j.apply_url || '', j.posted_at, j.text || null)));
      }
    },
    jobPoolSince: (since, limit) => all('SELECT id, board, company, title, location, remote, url, apply_url, posted_at, text IS NOT NULL AS has_text FROM job_pool WHERE posted_at >= ? ORDER BY posted_at DESC LIMIT ?', since, limit),
    jobPoolGet: (id) => one('SELECT * FROM job_pool WHERE id = ?', id),
    jobPoolSetText: (id, text) => run('UPDATE job_pool SET text = ? WHERE id = ?', text, id),
    jobPoolPrune: (before) => run('DELETE FROM job_pool WHERE posted_at < ?', before),
    async settingsLike(uid, prefix) { return (await all('SELECT key, value FROM settings WHERE user_id = ? AND substr(key, 1, ?) = ?', uid, prefix.length, prefix)).map((r) => ({ key: r.key, value: JSON.parse(r.value) })); },
    delSetting: (uid, key) => run('DELETE FROM settings WHERE user_id = ? AND key = ?', uid, key),
    async getSetting(uid, key, dflt = null) { const r = await one('SELECT value FROM settings WHERE user_id = ? AND key = ?', uid, key); return r ? JSON.parse(r.value) : dflt; },
    /* writes only when the key is free; true for the one caller that got it */
    async takeSetting(uid, key, value) { return (await run('INSERT INTO settings (user_id, key, value) VALUES (?, ?, ?) ON CONFLICT(user_id, key) DO NOTHING', uid, key, JSON.stringify(value))).meta.changes > 0; },
    setSetting: (uid, key, value) => run('INSERT INTO settings (user_id, key, value) VALUES (?, ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value', uid, key, JSON.stringify(value)),

    async dueReminders(nowIso) {
      return (await all(`SELECT id, user_id, data FROM items WHERE json_extract(data, '$.remind_at') IS NOT NULL
        AND json_extract(data, '$.remind_at') <= ? AND json_extract(data, '$.remind_sent_for') IS NOT json_extract(data, '$.remind_at')
        AND json_extract(data, '$.status') NOT IN ('done', 'archived')`, nowIso)).map((r) => ({ id: r.id, user_id: r.user_id, data: JSON.parse(r.data) }));
    },

    /* items whose AI step failed because Gemini was busy, less than two days old, tried fewer than three times */
    async retryable() {
      return (await all(`SELECT id, user_id, json_extract(data, '$.enrich.retries') AS retries FROM items
        WHERE json_extract(data, '$.enrich.status') = 'partial'
        AND json_extract(data, '$.enrich.retry_at') <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        ORDER BY created_at DESC LIMIT 3`));
    },
    /* half-done things from before retries had a time: the newest ones, a few at a time */
    async unscheduled() {
      return (await all(`SELECT id, user_id, json_extract(data, '$.enrich.errors') AS errors FROM items
        WHERE json_extract(data, '$.enrich.status') = 'partial' AND json_type(data, '$.enrich.retry_at') IS NULL AND COALESCE(json_extract(data, '$.status'), '') != 'archived'
        AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days') ORDER BY created_at DESC LIMIT 5`));
    },
    /* the free AI models that are used up, and until when (ai-pool.mjs) */
    async aiOut() { return (await all("SELECT substr(key, 7) AS model, reset AS until FROM hits WHERE key LIKE 'aiout:%' AND reset > ?", Date.now())); },
    async markAiOut(model, until) { await run('INSERT INTO hits (key, n, reset) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET n = n + 1, reset = excluded.reset', 'aiout:' + model, Math.round(until)); },

    /* rate limit: true when over the limit */
    async limited(key, max, windowMs) {
      const now = Date.now();
      const r = await one('SELECT n, reset FROM hits WHERE key = ?', key);
      if (!r || r.reset < now) { await run('INSERT INTO hits (key, n, reset) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET n = 1, reset = excluded.reset', key, now + windowMs); return false; }
      await run('UPDATE hits SET n = n + 1 WHERE key = ?', key);
      return r.n + 1 > max;
    },
  };
}
