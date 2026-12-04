// Production driver: one generic table of JSONB documents on any Postgres
// (Neon / Vercel Postgres / Supabase / plain Postgres). Uses the standard `pg` package.
//
// Why a document table? The data is small, per-exam, and read/written as whole
// documents. It keeps the schema trivial (zero migrations) while Postgres still gives
// durability, transactions per statement, JSONB operators and indexes.

const DDL = [
  `CREATE TABLE IF NOT EXISTS docs (
     seq        BIGSERIAL,
     coll       TEXT        NOT NULL,
     id         TEXT        NOT NULL,
     parent     TEXT        NOT NULL DEFAULT '',
     data       JSONB       NOT NULL,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     PRIMARY KEY (coll, id)
   )`,
  `CREATE INDEX IF NOT EXISTS docs_coll_parent_idx ON docs (coll, parent, seq)`,
];

export default async function pgDriver(connectionString) {
  const mod = process.env.PG_SHIM ? await import('../scripts/psql-shim.js') : await import('pg');
  const Pool = mod.Pool || mod.default.Pool;
  const local = /localhost|127\.0\.0\.1/.test(connectionString);
  const pool = new Pool({
    connectionString,
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ssl: local || /sslmode=disable/.test(connectionString) ? undefined : { rejectUnauthorized: false },
  });
  pool.on?.('error', (e) => console.error('[pg] idle client error', e.message));
  const q = (text, params) => pool.query(text, params);

  return {
    kind: 'pg',
    async init() {
      for (const sql of DDL) {
        try {
          await q(sql);
        } catch (e) {
          // concurrent cold starts can race on CREATE ... IF NOT EXISTS
          if (!['23505', '42P07', '42710'].includes(e.code)) throw e;
        }
      }
    },
    async get(coll, id) {
      const r = await q('SELECT data FROM docs WHERE coll = $1 AND id = $2', [coll, id]);
      return r.rows[0] ? r.rows[0].data : null;
    },
    async list(coll, { parent } = {}) {
      const r =
        parent === undefined
          ? await q('SELECT data FROM docs WHERE coll = $1 ORDER BY seq', [coll])
          : await q('SELECT data FROM docs WHERE coll = $1 AND parent = $2 ORDER BY seq', [coll, parent]);
      return r.rows.map((x) => x.data);
    },
    async count(coll, { parent } = {}) {
      const r =
        parent === undefined
          ? await q('SELECT count(*)::int AS n FROM docs WHERE coll = $1', [coll])
          : await q('SELECT count(*)::int AS n FROM docs WHERE coll = $1 AND parent = $2', [coll, parent]);
      return Number(r.rows[0].n);
    },
    async put(coll, id, data, { parent = '' } = {}) {
      await q(
        `INSERT INTO docs (coll, id, parent, data) VALUES ($1, $2, $3, $4::jsonb)
         ON CONFLICT (coll, id) DO UPDATE SET data = EXCLUDED.data, parent = EXCLUDED.parent, updated_at = now()`,
        [coll, id, parent, JSON.stringify(data)]
      );
    },
    async insert(coll, id, data, { parent = '' } = {}) {
      const r = await q(
        `INSERT INTO docs (coll, id, parent, data) VALUES ($1, $2, $3, $4::jsonb)
         ON CONFLICT (coll, id) DO NOTHING RETURNING id`,
        [coll, id, parent, JSON.stringify(data)]
      );
      return r.rows.length === 1;
    },
    // Atomic shallow merge. With ifStatus the update only happens while data.status matches.
    async patch(coll, id, partial, { ifStatus } = {}) {
      const r =
        ifStatus === undefined
          ? await q(
              `UPDATE docs SET data = data || $3::jsonb, updated_at = now()
               WHERE coll = $1 AND id = $2 RETURNING data`,
              [coll, id, JSON.stringify(partial)]
            )
          : await q(
              `UPDATE docs SET data = data || $3::jsonb, updated_at = now()
               WHERE coll = $1 AND id = $2 AND data->>'status' = $4 RETURNING data`,
              [coll, id, JSON.stringify(partial), ifStatus]
            );
      return r.rows[0] ? r.rows[0].data : null;
    },
    async del(coll, id) {
      const r = await q('DELETE FROM docs WHERE coll = $1 AND id = $2 RETURNING id', [coll, id]);
      return r.rows.length > 0;
    },
    async delMany(coll, { parent }) {
      const r = await q('DELETE FROM docs WHERE coll = $1 AND parent = $2 RETURNING id', [coll, parent]);
      return r.rows.length;
    },
    async close() {
      await pool.end();
    },
  };
}
