import crypto from 'node:crypto';

export class ApiError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export const uid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);
export const nowIso = () => new Date().toISOString();
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export function slugify(s) {
  const base = String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${base || 'exam'}-${crypto.randomBytes(2).toString('hex')}`;
}

// ---- deterministic shuffle (per attempt) ----
function hashSeed(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}
export function rngFrom(seed) {
  const next = hashSeed(String(seed));
  let a = next();
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffled(arr, seed) {
  const rnd = rngFrom(seed);
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---- validation helpers ----
export function str(v, { min = 0, max = 500, field = 'Field', required = false } = {}) {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') v = String(v);
  v = v.trim();
  if ((required || min) && v.length < Math.max(min, 1)) throw new ApiError(400, `${field} is required`);
  if (v.length > max) throw new ApiError(400, `${field} is too long (max ${max} characters)`);
  return v;
}
export function num(v, { min = -1e9, max = 1e9, field = 'Number', def } = {}) {
  if (v === undefined || v === null || v === '') {
    if (def !== undefined) return def;
    throw new ApiError(400, `${field} is required`);
  }
  const n = Number(v);
  if (!Number.isFinite(n)) throw new ApiError(400, `${field} must be a number`);
  if (n < min || n > max) throw new ApiError(400, `${field} must be between ${min} and ${max}`);
  return n;
}
export function isoDate(v, field = 'Date') {
  const d = new Date(v);
  if (!v || isNaN(d.getTime())) throw new ApiError(400, `${field} is not a valid date`);
  return d.toISOString();
}
export const bool = (v, def = false) => (v === undefined || v === null ? def : v === true || v === 'true' || v === 1);

export function normEmail(e) {
  return String(e || '').trim().toLowerCase();
}
export function normPhone(p) {
  let s = String(p || '').replace(/[^\d+]/g, '');
  if (s.startsWith('+880')) s = '0' + s.slice(4);
  else if (s.startsWith('880') && s.length >= 12) s = '0' + s.slice(3);
  return s;
}
export const isEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

export function csvEscape(v) {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
export const toCsv = (rows) => '﻿' + rows.map((r) => r.map(csvEscape).join(',')).join('\r\n');

// ---- tiny in-memory rate limiter (per server instance; good enough to slow brute force) ----
const buckets = new Map();
export function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const b = buckets.get(key) || { n: 0, reset: now + windowMs };
  if (now > b.reset) { b.n = 0; b.reset = now + windowMs; }
  b.n++;
  buckets.set(key, b);
  if (buckets.size > 5000) for (const [k, v] of buckets) if (now > v.reset) buckets.delete(k);
  if (b.n > max) throw new ApiError(429, 'Too many attempts. Please wait a few minutes and try again.');
}
export function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'ip').split(',')[0].trim();
}
