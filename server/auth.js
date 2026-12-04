import crypto from 'node:crypto';
import { ApiError } from './util.js';

const COOKIE = 'cx_session';
const TTL = 60 * 60 * 24 * 7; // 7 days

// ---------- passwords (scrypt, built into Node) ----------
export function hashPassword(pw) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16);
    crypto.scrypt(String(pw), salt, 32, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) return reject(err);
      resolve(`s1$${salt.toString('base64')}$${key.toString('base64')}`);
    });
  });
}
export function verifyPassword(pw, stored) {
  return new Promise((resolve) => {
    try {
      const [v, saltB64, hashB64] = String(stored || '').split('$');
      if (v !== 's1') return resolve(false);
      const salt = Buffer.from(saltB64, 'base64');
      const hash = Buffer.from(hashB64, 'base64');
      crypto.scrypt(String(pw), salt, hash.length, { N: 16384, r: 8, p: 1 }, (err, key) => {
        if (err) return resolve(false);
        resolve(crypto.timingSafeEqual(key, hash));
      });
    } catch {
      resolve(false);
    }
  });
}

// ---------- signed session token (HS256 JWT) ----------
function secret() {
  const s = process.env.AUTH_SECRET;
  if (s) return s;
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SECRET is not set. Add a long random string in the environment variables.');
  }
  return 'dev-only-secret-change-me';
}
const b64u = (b) => Buffer.from(b).toString('base64url');

export function signToken(payload, ttl = TTL) {
  const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64u(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttl }));
  const sig = crypto.createHmac('sha256', secret()).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}
export function verifyToken(token) {
  try {
    const [h, b, s] = String(token).split('.');
    if (!h || !b || !s) return null;
    const expect = crypto.createHmac('sha256', secret()).update(`${h}.${b}`).digest();
    const got = Buffer.from(s, 'base64url');
    if (got.length !== expect.length || !crypto.timingSafeEqual(got, expect)) return null;
    const payload = JSON.parse(Buffer.from(b, 'base64url').toString());
    if (!payload.exp || payload.exp < Date.now() / 1000) return null;
    return payload;
  } catch {
    return null;
  }
}

// ---------- cookies ----------
export function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
export function sessionCookie(token, req) {
  const secure = req?.headers?.['x-forwarded-proto'] === 'https' || !!process.env.VERCEL;
  return `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${TTL}${secure ? '; Secure' : ''}`;
}
export function clearCookie() {
  return `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;
}
export function readSession(req) {
  const t = parseCookies(req.headers.cookie)[COOKIE];
  return t ? verifyToken(t) : null;
}

export async function loadUser(db, session) {
  if (!session?.uid) return null;
  const u = await db.get('users', session.uid);
  if (!u || u.status !== 'active') return null;
  if ((u.tokenVersion || 1) !== (session.tv || 1)) return null; // password reset / sign-out-everywhere
  return u;
}

export function requireUser(ctx) {
  if (!ctx.user) throw new ApiError(401, 'Please log in to continue', { code: 'auth' });
  return ctx.user;
}
export function requireAdmin(ctx) {
  const u = requireUser(ctx);
  if (u.role !== 'admin') throw new ApiError(403, 'Admin access only', { code: 'forbidden' });
  return u;
}

export function publicUser(u) {
  if (!u) return null;
  return { id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, batch: u.batch };
}
