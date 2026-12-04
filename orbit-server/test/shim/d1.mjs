// A D1-shaped wrapper around node:sqlite, so the Worker's database code runs in tests.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
export function fakeD1(file, migrationsDir) {
  const db = new DatabaseSync(file);
  for (const f of fs.readdirSync(migrationsDir).sort()) db.exec(fs.readFileSync(migrationsDir + '/' + f, 'utf8'));
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
  });
  return {
    prepare: (sql) => stmt(sql),
    batch: async (list) => { db.exec('BEGIN'); try { const out = []; for (const s of list) out.push(await s.run()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } },
    close: () => db.close(),
  };
}
