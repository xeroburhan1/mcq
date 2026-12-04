import fileDriver from './db-file.js';
import pgDriver from './db-pg.js';
import { hashPassword } from './auth.js';
import { uid, nowIso, normEmail } from './util.js';

let dbPromise = null;

export function dbUrl() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL || '';
}

export function getDb() {
  if (!dbPromise) {
    dbPromise = open().catch((e) => {
      dbPromise = null; // allow retry on next request
      throw e;
    });
  }
  return dbPromise;
}

async function open() {
  const url = dbUrl();
  let db;
  if (url) {
    db = await pgDriver(url);
  } else {
    if (process.env.VERCEL) {
      throw new Error('DATABASE_URL is not set. Add a Postgres database (Vercel > Storage > Neon) and redeploy.');
    }
    db = fileDriver(process.env.DATA_FILE || '.data/db.json');
  }
  await db.init();
  await ensureAdmin(db);
  return db;
}

export const DEFAULT_SETTINGS = {
  brand: 'Complexity IT Job Care',
  tagline: 'Mock tests for government IT jobs in Bangladesh',
  batches: ['Batch 9', 'Batch 10', 'Bangladesh Bank AD ICT Special Batch'],
  defaultInstructions: [
    'All questions are optional. You may skip any question.',
    'Final score with negative marking will be calculated after submission.',
  ],
  supportContact: '',
  aiModel: '',
  aiVisionModel: '',
  sheetsShareEmail: '',
};

export async function getSettings(db) {
  const s = await db.get('settings', 'main');
  return { ...DEFAULT_SETTINGS, ...(s || {}) };
}

// Create the first admin from env vars (idempotent). In local dev a default is used.
async function ensureAdmin(db) {
  const users = await db.list('users');
  if (users.some((u) => u.role === 'admin')) return;
  const dev = !process.env.VERCEL && process.env.NODE_ENV !== 'production';
  const email = normEmail(process.env.ADMIN_EMAIL || (dev ? 'admin@example.com' : ''));
  const password = process.env.ADMIN_PASSWORD || (dev ? 'admin12345' : '');
  if (!email || !password) return;
  const id = uid();
  const ok = await db.insert('idents', 'e:' + email, { uid: id });
  if (!ok) return;
  await db.put('users', id, {
    id,
    name: process.env.ADMIN_NAME || 'Admin',
    email,
    phone: '',
    role: 'admin',
    batch: '',
    passHash: await hashPassword(password),
    status: 'active',
    tokenVersion: 1,
    failed: 0,
    lockedUntil: null,
    createdAt: nowIso(),
    lastLoginAt: null,
  });
  console.log(`[setup] admin account created for ${email}`);
}
