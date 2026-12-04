// Local / test driver: documents kept in memory and persisted to a JSON file.
// Same interface as the Postgres driver (db-pg.js). Not used on Vercel.
import fs from 'node:fs';
import path from 'node:path';

export default function fileDriver(file) {
  const store = new Map(); // coll -> Map(id -> {parent, data, seq})
  let seq = 0;
  let timer = null;

  const coll = (c) => {
    if (!store.has(c)) store.set(c, new Map());
    return store.get(c);
  };
  const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
  function flush() {
    timer = null;
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const out = {};
    for (const [c, m] of store) out[c] = [...m].map(([id, v]) => ({ id, ...v }));
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(out));
    fs.renameSync(tmp, file);
  }
  const dirty = () => {
    if (!file) return;
    if (!timer) timer = setTimeout(flush, 150);
  };

  return {
    kind: 'file',
    async init() {
      if (file && fs.existsSync(file)) {
        const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
        for (const [c, items] of Object.entries(raw)) {
          const m = coll(c);
          for (const it of items) {
            m.set(it.id, { parent: it.parent || '', data: it.data, seq: it.seq });
            seq = Math.max(seq, it.seq || 0);
          }
        }
      }
    },
    async get(c, id) {
      const v = coll(c).get(id);
      return v ? clone(v.data) : null;
    },
    async list(c, { parent } = {}) {
      return [...coll(c).values()]
        .filter((v) => parent === undefined || v.parent === parent)
        .sort((a, b) => a.seq - b.seq)
        .map((v) => clone(v.data));
    },
    async count(c, { parent } = {}) {
      let n = 0;
      for (const v of coll(c).values()) if (parent === undefined || v.parent === parent) n++;
      return n;
    },
    async put(c, id, data, { parent = '' } = {}) {
      const m = coll(c);
      const prev = m.get(id);
      m.set(id, { parent, data: clone(data), seq: prev ? prev.seq : ++seq });
      dirty();
    },
    async insert(c, id, data, { parent = '' } = {}) {
      const m = coll(c);
      if (m.has(id)) return false;
      m.set(id, { parent, data: clone(data), seq: ++seq });
      dirty();
      return true;
    },
    async patch(c, id, partial, { ifStatus } = {}) {
      const v = coll(c).get(id);
      if (!v) return null;
      if (ifStatus !== undefined && v.data.status !== ifStatus) return null;
      v.data = { ...v.data, ...clone(partial) };
      dirty();
      return clone(v.data);
    },
    async del(c, id) {
      const ok = coll(c).delete(id);
      if (ok) dirty();
      return ok;
    },
    async delMany(c, { parent }) {
      const m = coll(c);
      let n = 0;
      for (const [id, v] of m) if (v.parent === parent) { m.delete(id); n++; }
      if (n) dirty();
      return n;
    },
    async close() {
      if (timer) clearTimeout(timer);
      flush();
    },
  };
}
