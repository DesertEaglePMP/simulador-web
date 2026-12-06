// Base de datos: Postgres si existe DATABASE_URL (Vercel, Render, Railway…), SQLite local si no.
const path = require('path');
const fs = require('fs');

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT, hash TEXT NOT NULL, created BIGINT)`,
  `CREATE TABLE IF NOT EXISTS materials(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT, chars INTEGER, files TEXT, text TEXT, created BIGINT)`,
  `CREATE TABLE IF NOT EXISTS questions(id TEXT PRIMARY KEY, material_id TEXT NOT NULL, user_id TEXT NOT NULL, data TEXT, created BIGINT)`,
  `CREATE TABLE IF NOT EXISTS attempts(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, material_id TEXT, data TEXT, created BIGINT)`,
  `CREATE INDEX IF NOT EXISTS q_mat ON questions(material_id)`,
  `CREATE INDEX IF NOT EXISTS a_user ON attempts(user_id)`,
  `CREATE INDEX IF NOT EXISTS m_user ON materials(user_id)`,
  `CREATE TABLE IF NOT EXISTS sims(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT, descr TEXT, created BIGINT)`,
  `CREATE INDEX IF NOT EXISTS s_user ON sims(user_id)`
];
// columnas agregadas en versiones nuevas (se ignoran si ya existen)
const MIGRATIONS = [`ALTER TABLE materials ADD COLUMN sim TEXT`];

let impl = null, ready = null;
const usingPg = () => !!process.env.DATABASE_URL;
const available = () => usingPg() || !process.env.VERCEL; // en Vercel el disco no persiste: exige Postgres

function init() {
  if (ready) return ready;
  ready = (async () => {
    if (usingPg()) {
      const { Pool } = require('pg');
      const url = process.env.DATABASE_URL;
      const pool = new Pool({ connectionString: url, max: 3, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
      const conv = sql => { let i = 0; return sql.replace(/\?/g, () => '$' + (++i)); };
      impl = {
        all: async (sql, p = []) => (await pool.query(conv(sql), p)).rows,
        run: async (sql, p = []) => { await pool.query(conv(sql), p); }
      };
    } else {
      if (process.env.VERCEL) throw Object.assign(new Error('Configura DATABASE_URL (Postgres) en Vercel: el disco de Vercel no guarda datos.'), { status: 503 });
      const { DatabaseSync } = require('node:sqlite');
      const dir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
      fs.mkdirSync(dir, { recursive: true });
      const db = new DatabaseSync(path.join(dir, 'simulador.db'));
      db.exec('PRAGMA journal_mode = WAL');
      impl = {
        all: async (sql, p = []) => db.prepare(sql).all(...p),
        run: async (sql, p = []) => { db.prepare(sql).run(...p); }
      };
    }
    for (const s of SCHEMA) await impl.run(s);
    for (const m of MIGRATIONS) { try { await impl.run(m); } catch (e) { /* ya existe */ } }
  })();
  ready.catch(() => { ready = null; });
  return ready;
}

module.exports = {
  available, usingPg,
  async all(sql, p) { await init(); return impl.all(sql, p); },
  async get(sql, p) { await init(); return (await impl.all(sql, p))[0]; },
  async run(sql, p) { await init(); return impl.run(sql, p); }
};
