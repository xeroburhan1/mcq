import { route } from '../http.js';
import {
  hashPassword, verifyPassword, signToken, sessionCookie, clearCookie, requireUser, publicUser,
} from '../auth.js';
import { getSettings } from '../db.js';
import { ApiError, uid, nowIso, str, normEmail, normPhone, isEmail, rateLimit, clientIp } from '../util.js';

const LOCK_AFTER = 5;
const LOCK_MIN = 10;

function startSession(ctx, user) {
  const token = signToken({ uid: user.id, role: user.role, tv: user.tokenVersion || 1 });
  ctx.cookies.push(sessionCookie(token, ctx.req));
}

async function findByIdentifier(db, identifier) {
  const raw = String(identifier || '').trim();
  if (!raw) return null;
  const key = raw.includes('@') ? 'e:' + normEmail(raw) : 'p:' + normPhone(raw);
  const ref = await db.get('idents', key);
  return ref ? db.get('users', ref.uid) : null;
}

route('GET', '/settings/public', async ({ db }) => {
  const s = await getSettings(db);
  return { brand: s.brand, tagline: s.tagline, batches: s.batches, supportContact: s.supportContact };
});

route('POST', '/auth/register', async (ctx) => {
  const { db, body, req } = ctx;
  rateLimit('reg:' + clientIp(req), 15, 10 * 60_000);
  const settings = await getSettings(db);
  const name = str(body.name, { min: 2, max: 80, field: 'Name' });
  const email = normEmail(body.email);
  if (!isEmail(email)) throw new ApiError(400, 'Enter a valid email address');
  const phone = normPhone(body.phone);
  if (phone && !/^0\d{9,12}$/.test(phone)) throw new ApiError(400, 'Enter a valid phone number');
  const password = String(body.password || '');
  if (password.length < 6) throw new ApiError(400, 'Password must be at least 6 characters');
  if (password.length > 100) throw new ApiError(400, 'Password is too long');
  const batch = str(body.batch, { max: 80 });
  if (batch && settings.batches.length && !settings.batches.includes(batch)) throw new ApiError(400, 'Choose a batch from the list');

  const id = uid();
  if (!(await db.insert('idents', 'e:' + email, { uid: id }))) throw new ApiError(409, 'An account with this email already exists. Try logging in.');
  if (phone && !(await db.insert('idents', 'p:' + phone, { uid: id }))) {
    await db.del('idents', 'e:' + email);
    throw new ApiError(409, 'An account with this phone number already exists. Try logging in.');
  }
  const user = {
    id, name, email, phone, role: 'student', batch, passHash: await hashPassword(password),
    status: 'active', tokenVersion: 1, failed: 0, lockedUntil: null, createdAt: nowIso(), lastLoginAt: nowIso(),
  };
  await db.put('users', id, user);
  startSession(ctx, user);
  return { user: publicUser(user) };
});

route('POST', '/auth/login', async (ctx) => {
  const { db, body, req } = ctx;
  rateLimit('login:' + clientIp(req), 40, 10 * 60_000);
  const user = await findByIdentifier(db, body.identifier);
  const generic = new ApiError(401, 'Email/phone or password is incorrect');
  if (!user) {
    await hashPassword('timing'); // keep response time similar
    throw generic;
  }
  if (user.status !== 'active') throw new ApiError(403, 'This account has been blocked. Please contact the admin.');
  if (user.lockedUntil && Date.parse(user.lockedUntil) > Date.now()) {
    const mins = Math.ceil((Date.parse(user.lockedUntil) - Date.now()) / 60000);
    throw new ApiError(429, `Too many wrong passwords. Try again in ${mins} minute${mins > 1 ? 's' : ''}.`);
  }
  const ok = await verifyPassword(body.password, user.passHash);
  if (!ok) {
    const failed = (user.failed || 0) + 1;
    await db.patch('users', user.id, failed >= LOCK_AFTER
      ? { failed: 0, lockedUntil: new Date(Date.now() + LOCK_MIN * 60_000).toISOString() }
      : { failed });
    throw generic;
  }
  if (body.adminOnly && user.role !== 'admin') throw new ApiError(403, 'This login is for admins only');
  await db.patch('users', user.id, { failed: 0, lockedUntil: null, lastLoginAt: nowIso() });
  startSession(ctx, user);
  return { user: publicUser(user) };
});

route('POST', '/auth/logout', async (ctx) => {
  ctx.cookies.push(clearCookie());
  return { ok: true };
});

route('GET', '/auth/me', async (ctx) => {
  const settings = await getSettings(ctx.db);
  return {
    user: publicUser(ctx.user),
    settings: { brand: settings.brand, tagline: settings.tagline, batches: settings.batches, supportContact: settings.supportContact },
  };
});

route('POST', '/auth/password', async (ctx) => {
  const user = requireUser(ctx);
  const ok = await verifyPassword(ctx.body.current, user.passHash);
  if (!ok) throw new ApiError(400, 'Current password is incorrect');
  const next = String(ctx.body.next || '');
  if (next.length < 6) throw new ApiError(400, 'New password must be at least 6 characters');
  const tokenVersion = (user.tokenVersion || 1) + 1;
  const updated = await ctx.db.patch('users', user.id, { passHash: await hashPassword(next), tokenVersion });
  startSession(ctx, { ...user, ...updated });
  return { ok: true };
});

route('POST', '/auth/profile', async (ctx) => {
  const user = requireUser(ctx);
  const settings = await getSettings(ctx.db);
  const name = str(ctx.body.name, { min: 2, max: 80, field: 'Name' });
  const batch = str(ctx.body.batch, { max: 80 });
  if (batch && settings.batches.length && !settings.batches.includes(batch)) throw new ApiError(400, 'Choose a batch from the list');
  const updated = await ctx.db.patch('users', user.id, { name, batch });
  return { user: publicUser(updated) };
});
