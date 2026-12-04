import { route } from '../http.js';
import { requireAdmin, hashPassword, publicUser } from '../auth.js';
import { getSettings, DEFAULT_SETTINGS } from '../db.js';
import { ApiError, uid, nowIso, round2, slugify, str, normEmail, normPhone, isEmail, bool } from '../util.js';
import {
  phase, releaseAt, resultsOpen, t, normalizeExamInput, publishProblems, getQuestions, saveQuestions,
  findExam, getBoard, finalizeAttempt, finalizeExpired, summarize, grade, examSummary,
} from '../exams.js';

const adminExam = async (ctx) => {
  const e = await findExam(ctx.db, ctx.params.id);
  if (!e) throw new ApiError(404, 'Exam not found');
  return e;
};
const view = async (db, e, now) => {
  const attempts = await db.list('attempts', { parent: e.id });
  const ra = releaseAt(e);
  return {
    ...e,
    phase: phase(e, now),
    releaseAt: ra === null ? null : new Date(ra).toISOString(),
    resultsOpen: resultsOpen(e, now),
    started: attempts.length,
    submitted: attempts.filter((a) => a.status === 'submitted').length,
    inProgress: attempts.filter((a) => a.status === 'in_progress').length,
  };
};

// ------------------------------------------------------------ dashboard
route('GET', '/admin/dashboard', async (ctx) => {
  requireAdmin(ctx);
  const { db, now } = ctx;
  const exams = await db.list('exams');
  const users = await db.list('users');
  const students = users.filter((u) => u.role === 'student');
  const list = [];
  let attempts = 0;
  for (const e of exams) {
    const v = await view(db, e, now);
    attempts += v.started;
    list.push(v);
  }
  list.sort((a, b) => t(b.startAt) - t(a.startAt));
  const dayAgo = now - 7 * 864e5;
  return {
    counts: {
      exams: exams.length,
      published: exams.filter((e) => e.status === 'published').length,
      live: list.filter((e) => e.status === 'published' && e.phase === 'live').length,
      upcoming: list.filter((e) => e.status === 'published' && e.phase === 'upcoming').length,
      students: students.length,
      newStudents: students.filter((u) => t(u.createdAt) > dayAgo).length,
      attempts,
    },
    live: list.filter((e) => e.status === 'published' && e.phase === 'live'),
    upcoming: list.filter((e) => e.status === 'published' && e.phase === 'upcoming').reverse().slice(0, 5),
    pendingRelease: list.filter((e) => e.status === 'published' && e.phase === 'ended' && !e.resultsOpen).slice(0, 5),
    recent: list.slice(0, 6),
  };
});

// ------------------------------------------------------------ exams CRUD
route('GET', '/admin/exams', async (ctx) => {
  requireAdmin(ctx);
  const exams = await ctx.db.list('exams');
  const out = [];
  for (const e of exams) out.push(await view(ctx.db, e, ctx.now));
  out.sort((a, b) => t(b.startAt) - t(a.startAt));
  return { exams: out };
});

route('POST', '/admin/exams', async (ctx) => {
  requireAdmin(ctx);
  const input = normalizeExamInput(ctx.body);
  const id = uid();
  const exam = {
    id, slug: slugify(input.title), ...input, status: 'draft', questionCount: 0, sections: [],
    releasedAt: null, createdAt: nowIso(), updatedAt: nowIso(),
  };
  await ctx.db.put('exams', id, exam);
  return { exam: await view(ctx.db, exam, ctx.now) };
});

route('GET', '/admin/exams/:id', async (ctx) => {
  requireAdmin(ctx);
  const e = await adminExam(ctx);
  return { exam: await view(ctx.db, e, ctx.now) };
});

route('PUT', '/admin/exams/:id', async (ctx) => {
  requireAdmin(ctx);
  const e = await adminExam(ctx);
  const input = normalizeExamInput(ctx.body);
  const hasAttempts = (await ctx.db.count('attempts', { parent: e.id })) > 0;
  if (hasAttempts && (input.correctMark !== e.correctMark || input.wrongMark !== e.wrongMark || input.skipMark !== e.skipMark)) {
    // allowed, but needs regrade to take effect on stored scores
    ctx.regradeHint = true;
  }
  const updated = { ...e, ...input, updatedAt: nowIso() };
  await ctx.db.put('exams', e.id, updated);
  await ctx.db.del('boards', e.id);
  return { exam: await view(ctx.db, updated, ctx.now), needsRegrade: !!ctx.regradeHint };
});

route('DELETE', '/admin/exams/:id', async (ctx) => {
  requireAdmin(ctx);
  const e = await adminExam(ctx);
  await ctx.db.delMany('attempts', { parent: e.id });
  await ctx.db.del('qbank', e.id);
  await ctx.db.del('boards', e.id);
  await ctx.db.del('exams', e.id);
  return { ok: true };
});

route('POST', '/admin/exams/:id/duplicate', async (ctx) => {
  requireAdmin(ctx);
  const e = await adminExam(ctx);
  const items = await getQuestions(ctx.db, e.id);
  const id = uid();
  const copy = {
    ...e, id, slug: slugify(e.title), title: `${e.title} (copy)`, status: 'draft', releasedAt: null,
    createdAt: nowIso(), updatedAt: nowIso(),
  };
  await ctx.db.put('exams', id, copy);
  await ctx.db.put('qbank', id, { id, items: items.map((q) => ({ ...q, id: uid() })), updatedAt: nowIso() }, { parent: id });
  return { exam: await view(ctx.db, copy, ctx.now) };
});

route('POST', '/admin/exams/:id/publish', async (ctx) => {
  requireAdmin(ctx);
  const e = await adminExam(ctx);
  const publish = bool(ctx.body.publish, true);
  if (publish) {
    const problems = publishProblems(e, await getQuestions(ctx.db, e.id));
    if (problems.length) throw new ApiError(400, problems.slice(0, 3).join('. '), { problems });
  } else if ((await ctx.db.count('attempts', { parent: e.id })) > 0) {
    throw new ApiError(409, 'Students have already attempted this exam, so it cannot go back to draft');
  }
  const updated = await ctx.db.patch('exams', e.id, { status: publish ? 'published' : 'draft', updatedAt: nowIso() });
  return { exam: await view(ctx.db, updated, ctx.now) };
});

route('POST', '/admin/exams/:id/release', async (ctx) => {
  requireAdmin(ctx);
  const e = await adminExam(ctx);
  const release = bool(ctx.body.release, true);
  if (release && phase(e, ctx.now) !== 'ended') throw new ApiError(400, 'Results can only be released after the exam window has closed');
  const updated = await ctx.db.patch('exams', e.id, {
    resultMode: 'manual', releasedAt: release ? nowIso() : null, updatedAt: nowIso(),
  });
  return { exam: await view(ctx.db, updated, ctx.now) };
});

// ------------------------------------------------------------ questions
route('GET', '/admin/exams/:id/questions', async (ctx) => {
  requireAdmin(ctx);
  const e = await adminExam(ctx);
  return { items: await getQuestions(ctx.db, e.id) };
});

route('PUT', '/admin/exams/:id/questions', async (ctx) => {
  requireAdmin(ctx);
  const e = await adminExam(ctx);
  const { items, exam } = await saveQuestions(ctx.db, e, ctx.body.items);
  const attempts = await ctx.db.count('attempts', { parent: e.id });
  return { items, exam: await view(ctx.db, exam, ctx.now), needsRegrade: attempts > 0 };
});

// ------------------------------------------------------------ results
route('GET', '/admin/exams/:id/results', async (ctx) => {
  requireAdmin(ctx);
  const { db, now } = ctx;
  const e = await adminExam(ctx);
  const items = await getQuestions(db, e.id);
  if (phase(e, now) === 'ended') await finalizeExpired(db, e, items, now);
  const board = await getBoard(db, e, items);
  const attempts = await db.list('attempts', { parent: e.id });
  const inProgress = attempts.filter((a) => a.status === 'in_progress').map((a) => ({
    id: a.id, name: a.name, batch: a.batch, startedAt: a.startedAt, deadlineAt: a.deadlineAt,
    answered: Object.keys(a.answers || {}).length, tabSwitches: a.tabSwitches || 0,
  }));
  const dist = {};
  const max = board.stats.maxScore || 1;
  for (const r of board.rows) {
    const b = Math.max(0, Math.min(9, Math.floor((Math.max(0, r.score) / max) * 10)));
    dist[b] = (dist[b] || 0) + 1;
  }
  const questions = items.map((q, i) => {
    const s = board.qstats[q.id];
    return {
      no: i + 1, id: q.id, section: q.section, text: q.text, options: q.options, answer: q.answer,
      counts: s.counts, skipped: s.skipped, correct: s.correct, total: s.total,
      pctCorrect: s.total ? Math.round((s.correct / s.total) * 100) : null,
    };
  });
  return {
    exam: await view(db, e, now),
    stats: board.stats,
    rows: board.rows,
    inProgress,
    distribution: Array.from({ length: 10 }, (_, i) => ({ from: i * 10, to: (i + 1) * 10, count: dist[i] || 0 })),
    questions,
  };
});

route('GET', '/admin/exams/:id/attempts/:aid', async (ctx) => {
  requireAdmin(ctx);
  const e = await adminExam(ctx);
  const a = await ctx.db.get('attempts', ctx.params.aid);
  if (!a || a.examId !== e.id) throw new ApiError(404, 'Attempt not found');
  const items = await getQuestions(ctx.db, e.id);
  return {
    attempt: { ...a, answers: undefined },
    questions: items.map((q, i) => {
      const mine = a.answers?.[q.id];
      return {
        no: i + 1, section: q.section, text: q.text, options: q.options, correct: q.answer,
        mine: mine === undefined ? null : mine,
        status: mine === undefined ? 'skipped' : mine === q.answer ? 'correct' : 'wrong',
      };
    }),
  };
});

route('POST', '/admin/exams/:id/regrade', async (ctx) => {
  requireAdmin(ctx);
  const { db } = ctx;
  const e = await adminExam(ctx);
  const items = await getQuestions(db, e.id);
  const attempts = await db.list('attempts', { parent: e.id });
  let n = 0;
  for (const a of attempts) {
    if (a.status !== 'submitted') continue;
    const g = grade(e, items, a.answers || {});
    await db.patch('attempts', a.id, {
      score: g.score, correct: g.correct, wrong: g.wrong, skipped: g.skipped, negative: g.negative, sections: g.sections, gradedAt: nowIso(),
    });
    n++;
  }
  await db.del('boards', e.id);
  return { ok: true, regraded: n };
});

route('POST', '/admin/exams/:id/finalize', async (ctx) => {
  requireAdmin(ctx);
  const { db } = ctx;
  const e = await adminExam(ctx);
  const items = await getQuestions(db, e.id);
  const attempts = await db.list('attempts', { parent: e.id });
  let n = 0;
  for (const a of attempts) {
    if (a.status === 'in_progress') { await finalizeAttempt(db, e, items, a, { at: ctx.now, auto: true }); n++; }
  }
  return { ok: true, finalized: n };
});

route('DELETE', '/admin/exams/:id/attempts/:aid', async (ctx) => {
  requireAdmin(ctx);
  const e = await adminExam(ctx);
  const a = await ctx.db.get('attempts', ctx.params.aid);
  if (!a || a.examId !== e.id) throw new ApiError(404, 'Attempt not found');
  await ctx.db.del('attempts', a.id);
  await ctx.db.del('boards', e.id);
  return { ok: true };
});

// ------------------------------------------------------------ students
const studentRow = async (db, u) => {
  const attempts = (await db.list('attempts')).filter((a) => a.userId === u.id);
  return { ...publicUser(u), status: u.status, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt, attempts: attempts.length };
};

route('GET', '/admin/students', async (ctx) => {
  requireAdmin(ctx);
  const { db, query } = ctx;
  const all = (await db.list('users')).filter((u) => u.role === 'student');
  const counts = new Map();
  for (const a of await db.list('attempts')) counts.set(a.userId, (counts.get(a.userId) || 0) + 1);
  const q = String(query.q || '').toLowerCase();
  let rows = all.filter((u) => !q || [u.name, u.email, u.phone, u.batch].some((x) => String(x || '').toLowerCase().includes(q)));
  if (query.batch) rows = rows.filter((u) => u.batch === query.batch);
  rows.sort((a, b) => t(b.createdAt) - t(a.createdAt));
  const total = rows.length;
  const offset = Math.max(0, parseInt(query.offset) || 0);
  const limit = Math.min(200, Math.max(1, parseInt(query.limit) || 50));
  return {
    total,
    students: rows.slice(offset, offset + limit).map((u) => ({
      ...publicUser(u), status: u.status, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt, attempts: counts.get(u.id) || 0,
    })),
  };
});

async function createStudent(db, b, { defaultPassword } = {}) {
  const name = str(b.name, { required: true, max: 80, field: 'Name' });
  const email = normEmail(b.email);
  if (!isEmail(email)) throw new ApiError(400, `Invalid email: ${b.email || '(empty)'}`);
  const phone = normPhone(b.phone);
  const password = String(b.password || defaultPassword || '');
  if (password.length < 6) throw new ApiError(400, 'Password must be at least 6 characters');
  const id = uid();
  if (!(await db.insert('idents', 'e:' + email, { uid: id }))) throw new ApiError(409, `${email} is already registered`);
  if (phone && !(await db.insert('idents', 'p:' + phone, { uid: id }))) {
    await db.del('idents', 'e:' + email);
    throw new ApiError(409, `${phone} is already registered`);
  }
  const u = {
    id, name, email, phone, role: 'student', batch: str(b.batch, { max: 80 }), passHash: await hashPassword(password),
    status: 'active', tokenVersion: 1, failed: 0, lockedUntil: null, createdAt: nowIso(), lastLoginAt: null,
  };
  await db.put('users', id, u);
  return u;
}

route('POST', '/admin/students', async (ctx) => {
  requireAdmin(ctx);
  const u = await createStudent(ctx.db, ctx.body);
  return { student: await studentRow(ctx.db, u) };
});

route('POST', '/admin/students/import', async (ctx) => {
  requireAdmin(ctx);
  const rows = Array.isArray(ctx.body.rows) ? ctx.body.rows.slice(0, 500) : [];
  const defaultPassword = String(ctx.body.defaultPassword || '');
  let created = 0;
  const errors = [];
  for (let i = 0; i < rows.length; i++) {
    try { await createStudent(ctx.db, rows[i], { defaultPassword }); created++; }
    catch (e) { errors.push({ row: i + 1, error: e instanceof ApiError ? e.message : 'Failed' }); }
  }
  return { created, errors };
});

route('PUT', '/admin/students/:id', async (ctx) => {
  requireAdmin(ctx);
  const { db, body } = ctx;
  const u = await db.get('users', ctx.params.id);
  if (!u || u.role !== 'student') throw new ApiError(404, 'Student not found');
  const patch = { name: str(body.name ?? u.name, { required: true, max: 80, field: 'Name' }), batch: str(body.batch ?? u.batch, { max: 80 }) };
  if (body.status === 'active' || body.status === 'blocked') {
    patch.status = body.status;
    if (body.status === 'blocked') patch.tokenVersion = (u.tokenVersion || 1) + 1;
  }
  if (body.password) {
    if (String(body.password).length < 6) throw new ApiError(400, 'Password must be at least 6 characters');
    patch.passHash = await hashPassword(String(body.password));
    patch.tokenVersion = (u.tokenVersion || 1) + 1;
    patch.failed = 0;
    patch.lockedUntil = null;
  }
  const updated = await db.patch('users', u.id, patch);
  return { student: await studentRow(db, updated) };
});

route('DELETE', '/admin/students/:id', async (ctx) => {
  requireAdmin(ctx);
  const { db } = ctx;
  const u = await db.get('users', ctx.params.id);
  if (!u || u.role !== 'student') throw new ApiError(404, 'Student not found');
  const attempts = (await db.list('attempts')).filter((a) => a.userId === u.id);
  for (const a of attempts) { await db.del('attempts', a.id); await db.del('boards', a.examId); }
  await db.del('idents', 'e:' + u.email);
  if (u.phone) await db.del('idents', 'p:' + u.phone);
  await db.del('users', u.id);
  return { ok: true };
});

// ------------------------------------------------------------ settings
route('GET', '/admin/settings', async (ctx) => {
  requireAdmin(ctx);
  const s = await getSettings(ctx.db);
  return {
    settings: s,
    env: {
      ai: !!process.env.GROQ_API_KEY,
      sheets: !!process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
      database: ctx.db.kind || 'unknown',
    },
  };
});

route('PUT', '/admin/settings', async (ctx) => {
  requireAdmin(ctx);
  const b = ctx.body;
  const list = (v, max) => (Array.isArray(v) ? v : String(v || '').split('\n')).map((x) => String(x).trim()).filter(Boolean).slice(0, max);
  const s = {
    ...(await getSettings(ctx.db)),
    brand: str(b.brand, { required: true, max: 80, field: 'Brand' }),
    tagline: str(b.tagline, { max: 160 }),
    batches: list(b.batches, 40),
    defaultInstructions: list(b.defaultInstructions, 12),
    supportContact: str(b.supportContact, { max: 160 }),
    aiModel: str(b.aiModel, { max: 80 }),
    aiVisionModel: str(b.aiVisionModel, { max: 80 }),
    sheetsShareEmail: str(b.sheetsShareEmail, { max: 160 }),
  };
  await ctx.db.put('settings', 'main', s);
  return { settings: s };
});

// ------------------------------------------------------------ admin accounts
route('GET', '/admin/admins', async (ctx) => {
  requireAdmin(ctx);
  return { admins: (await ctx.db.list('users')).filter((u) => u.role === 'admin').map(publicUser) };
});

route('POST', '/admin/admins', async (ctx) => {
  requireAdmin(ctx);
  const { db, body } = ctx;
  const email = normEmail(body.email);
  if (!isEmail(email)) throw new ApiError(400, 'Enter a valid email');
  const password = String(body.password || '');
  if (password.length < 8) throw new ApiError(400, 'Admin password must be at least 8 characters');
  const id = uid();
  if (!(await db.insert('idents', 'e:' + email, { uid: id }))) throw new ApiError(409, 'That email is already registered');
  const u = {
    id, name: str(body.name, { required: true, max: 80, field: 'Name' }), email, phone: '', role: 'admin', batch: '',
    passHash: await hashPassword(password), status: 'active', tokenVersion: 1, failed: 0, lockedUntil: null,
    createdAt: nowIso(), lastLoginAt: null,
  };
  await db.put('users', id, u);
  return { admin: publicUser(u) };
});

route('DELETE', '/admin/admins/:id', async (ctx) => {
  const me = requireAdmin(ctx);
  const { db } = ctx;
  if (ctx.params.id === me.id) throw new ApiError(400, 'You cannot remove your own account');
  const u = await db.get('users', ctx.params.id);
  if (!u || u.role !== 'admin') throw new ApiError(404, 'Admin not found');
  await db.del('idents', 'e:' + u.email);
  await db.del('users', u.id);
  return { ok: true };
});

// ------------------------------------------------------------ preview (admin sees exam as a student, no key)
route('GET', '/admin/exams/:id/preview', async (ctx) => {
  requireAdmin(ctx);
  const e = await adminExam(ctx);
  const items = await getQuestions(ctx.db, e.id);
  const settings = await getSettings(ctx.db);
  return {
    exam: examSummary(e, settings),
    questions: items.map((q) => ({ id: q.id, section: q.section, text: q.text, options: q.options.map((text, k) => ({ k, text })) })),
  };
});
