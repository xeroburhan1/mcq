import { ApiError } from './util.js';
import { getDb } from './db.js';
import { readSession, loadUser } from './auth.js';

const routes = [];

/** register('GET', '/exams/:slug', handler) — handler(ctx) returns JSON-able data or a {__raw} response */
export function route(method, pattern, handler) {
  const keys = [];
  const re = new RegExp(
    '^' +
      pattern.replace(/:([a-zA-Z]+)/g, (_, k) => {
        keys.push(k);
        return '([^/]+)';
      }) +
      '/?$'
  );
  routes.push({ method, re, keys, handler });
}

export function raw(body, { type = 'application/octet-stream', filename, status = 200 } = {}) {
  return { __raw: true, body, type, filename, status };
}

async function readBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'DELETE') return {};
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try { return JSON.parse(req.body); } catch { return {}; }
    }
    if (Buffer.isBuffer(req.body)) {
      try { return JSON.parse(req.body.toString('utf8')); } catch { return {}; }
    }
    return req.body;
  }
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 6 * 1024 * 1024) throw new ApiError(413, 'Request is too large');
    chunks.push(c);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ApiError(400, 'Invalid JSON body');
  }
}

function send(res, status, payload, headers = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(body);
}

export async function handle(req, res) {
  const url = new URL(req.url, 'http://local');
  const path = url.pathname.replace(/^\/api/, '') || '/';
  const method = req.method;
  try {
    let match = null;
    for (const r of routes) {
      if (r.method !== method) continue;
      const m = r.re.exec(path);
      if (m) {
        match = { r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
        break;
      }
    }
    if (!match) throw new ApiError(404, 'Not found');
    const db = await getDb();
    const session = readSession(req);
    const user = session ? await loadUser(db, session) : null;
    const ctx = {
      req,
      res,
      db,
      url,
      query: Object.fromEntries(url.searchParams),
      params: match.params,
      body: await readBody(req),
      session,
      user,
      cookies: [],
      now: Date.now(),
    };
    const out = await match.r.handler(ctx);
    const headers = {};
    if (ctx.cookies.length) headers['Set-Cookie'] = ctx.cookies;
    if (out && out.__raw) {
      const h = {
        'Content-Type': out.type,
        'Cache-Control': 'no-store',
        ...(out.filename ? { 'Content-Disposition': `attachment; filename="${out.filename}"` } : {}),
        ...headers,
      };
      res.writeHead(out.status, h);
      res.end(out.body);
      return;
    }
    send(res, 200, out === undefined ? { ok: true } : out, headers);
  } catch (e) {
    if (e instanceof ApiError) {
      send(res, e.status, { error: e.message, ...e.extra });
    } else {
      console.error('[api error]', method, path, e);
      const msg = /DATABASE_URL|AUTH_SECRET/.test(String(e?.message)) ? e.message : 'Something went wrong on the server';
      send(res, 500, { error: msg });
    }
  }
}
