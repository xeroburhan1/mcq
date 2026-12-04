// TEST ONLY: a tiny stand-in for the `pg` module that shells out to the psql client (used when PG_SHIM=1).
// Lets the real SQL in server/db-pg.js be exercised against a real Postgres where `npm install pg` is not possible.
import { spawn } from 'node:child_process';

const lit = (v) => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return "'" + String(typeof v === 'object' ? JSON.stringify(v) : v).replace(/'/g, "''") + "'";
};

export class Pool {
  constructor({ connectionString }) {
    const u = new URL(connectionString);
    this.args = ['-X', '-A', '-t', '-q', '-v', 'ON_ERROR_STOP=1', '-h', u.hostname, '-p', u.port || '5432', '-U', decodeURIComponent(u.username || 'postgres'), '-d', u.pathname.slice(1) || 'postgres'];
    this.env = { ...process.env, PGPASSWORD: decodeURIComponent(u.password || '') };
    this.psql = process.env.PSQL_BIN || 'psql';
  }
  on() {}
  query(text, params = []) {
    let sql = text.replace(/\$(\d+)/g, (_, n) => lit(params[+n - 1]));
    const wrap = /^\s*(select|with)\b/i.test(sql) || /\breturning\b/i.test(sql);
    if (wrap) sql = `WITH q AS (${sql.replace(/;\s*$/, '')}) SELECT coalesce(json_agg(q),'[]'::json) FROM q`;
    return new Promise((resolve, reject) => {
      const p = spawn(this.psql, [...this.args, '-c', sql], { env: this.env });
      let out = '', err = '';
      p.stdout.on('data', (d) => (out += d));
      p.stderr.on('data', (d) => (err += d));
      p.on('close', (code) => {
        if (code) {
          const e = new Error(err.trim().split('\n')[0] || 'psql failed');
          const m = /duplicate key|already exists/.test(err); if (m) e.code = /already exists/.test(err) ? '42P07' : '23505';
          return reject(e);
        }
        let rows = [];
        if (wrap) { try { rows = JSON.parse(out.trim() || '[]'); } catch { rows = []; } }
        resolve({ rows, rowCount: rows.length });
      });
    });
  }
  async end() {}
}
export default { Pool };
