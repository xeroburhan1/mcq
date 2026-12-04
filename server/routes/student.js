import { route } from '../http.js';
import { requireUser } from '../auth.js';
import { getSettings } from '../db.js';
import { ApiError, nowIso, round2, uid } from '../util.js';
import {
  phase, releaseAt, resultsOpen, t, findExam, getQuestions, examSummary, studentQuestions,
  finalizeAttempt, finalizeExpired, getBoard, cleanAnswers,
} from '../exams.js';

const GRACE_MS = 10_000; // network slack when accepting the last autosave/submit

const audienceOk = (exam, user) =>
  !exam.audience?.length || user?.role === 'admin' || (user && exam.audience.includes(user.batch));

const attemptId = (examId, userId) => `${examId}:${userId}`;

async function visibleExam(ctx, key) {
  const exam = await findExam(ctx.db, key);
  if (!exam || (exam.status !== 'published' && ctx.user?.role !== 'admin')) throw new ApiError(404, 'Exam not found');
  if (!audienceOk(exam, ctx.user)) {
    throw new ApiError(403, `This exam is only for: ${exam.audience.join(', ')}`, { code: 'audience' });
  }
  return exam;
}

function myState(attempt, now) {
  if (!attempt) return { status: 'none' };
  const expired = attempt.status === 'in_progress' && now > t(attempt.deadlineAt) + 2000;
  return {
    status: attempt.status === 'submitted' || expired ? 'submitted' : 'in_progress',
    startedAt: attempt.startedAt,
    deadlineAt: attempt.deadlineAt,
    submittedAt: attempt.submittedAt || (expired ? attempt.deadlineAt : null),
  };
}

function timing(exam, now) {
  const ra = releaseAt(exam);
  return {
    phase: phase(exam, now),
    releaseAt: ra === null ? null : new Date(ra).toISOString(),
    resultsOpen: resultsOpen(exam, now),
    serverNow: new Date(now).toISOString(),
  };
}

// ------------------------------------------------------------------ list
route('GET', '/exams', async (ctx) => {
  const { db, user, now } = ctx;
  const settings = await getSettings(db);
  const exams = (await db.list('exams')).filter((e) => e.status === 'published' && audienceOk(e, user));
  const out = [];
  for (const e of exams) {
    const base = { ...examSummary(e, settings), ...timing(e, now) };
    let my = { status: 'none' };
    if (user && user.role === 'student') {
      const a = await db.get('attempts', attemptId(e.id, user.id));
      my = myState(a, now);
      if (a && a.status === 'submitted' && base.resultsOpen) my.score = a.score;
    }
    out.push({ ...base, my });
  }
  out.sort((a, b) => t(a.startAt) - t(b.startAt));
  return { exams: out, serverNow: new Date(now).toISOString() };
});

route('GET', '/exams/:slug', async (ctx) => {
  const { db, user, now } = ctx;
  const exam = await visibleExam(ctx, ctx.params.slug);
  const settings = await getSettings(db);
  let my = { status: 'none' };
  if (user && user.role === 'student') my = myState(await db.get('attempts', attemptId(exam.id, user.id)), now);
  return { exam: { ...examSummary(exam, settings), ...timing(exam, now) }, my };
});

// ------------------------------------------------------------------ taking the exam
route('POST', '/exams/:slug/start', async (ctx) => {
  const user = requireUser(ctx);
  if (user.role !== 'student') throw new ApiError(403, 'Admins cannot take exams. Use Preview in the admin panel.');
  const { db, now } = ctx;
  const exam = await visibleExam(ctx, ctx.params.slug);
  const items = await getQuestions(db, exam.id);
  const id = attemptId(exam.id, user.id);
  let attempt = await db.get('attempts', id);

  if (attempt) {
    if (attempt.status === 'in_progress' && now > t(attempt.deadlineAt) + 2000) {
      await finalizeAttempt(db, exam, items, attempt, { at: t(attempt.deadlineAt), auto: true });
      attempt = await db.get('attempts', id);
    }
    if (attempt.status === 'submitted') {
      throw new ApiError(409, 'You have already submitted this exam', { code: 'submitted' });
    }
  } else {
    const ph = phase(exam, now);
    if (ph === 'upcoming') throw new ApiError(403, 'This exam has not started yet', { code: 'upcoming' });
    if (ph === 'ended') throw new ApiError(403, 'This exam has ended', { code: 'ended' });
    if (!items.length) throw new ApiError(400, 'This exam has no questions yet');
    const deadline = Math.min(now + exam.durationMin * 60_000, t(exam.endAt));
    attempt = {
      id, examId: exam.id, userId: user.id, name: user.name, email: user.email, phone: user.phone || '', batch: user.batch || '',
      status: 'in_progress', startedAt: new Date(now).toISOString(), deadlineAt: new Date(deadline).toISOString(),
      submittedAt: null, autoSubmitted: false, answers: {}, marked: [], tabSwitches: 0, seed: uid(), total: items.length,
    };
    const created = await db.insert('attempts', id, attempt, { parent: exam.id });
    if (!created) attempt = await db.get('attempts', id); // double click / two tabs
  }
  const settings = await getSettings(db);
  return {
    exam: { ...examSummary(exam, settings), ...timing(exam, now) },
    questions: studentQuestions(exam, items, attempt),
    answers: attempt.answers || {},
    marked: attempt.marked || [],
    startedAt: attempt.startedAt,
    deadlineAt: attempt.deadlineAt,
    serverNow: new Date(now).toISOString(),
  };
});

route('POST', '/exams/:slug/save', async (ctx) => {
  const user = requireUser(ctx);
  const { db, now, body } = ctx;
  const exam = await visibleExam(ctx, ctx.params.slug);
  const attempt = await db.get('attempts', attemptId(exam.id, user.id));
  if (!attempt) throw new ApiError(404, 'Start the exam first');
  if (attempt.status !== 'in_progress') throw new ApiError(409, 'Exam already submitted', { code: 'submitted' });
  if (now > t(attempt.deadlineAt) + GRACE_MS) throw new ApiError(409, 'Time is up', { code: 'timeup' });
  const answers = {};
  let n = 0;
  for (const [k, v] of Object.entries(body.answers || {})) {
    if (!/^[a-z0-9]{6,20}$/.test(k) || v === null || v === undefined) continue;
    const x = Number(v);
    if (Number.isInteger(x) && x >= 0 && x < 8 && ++n <= 600) answers[k] = x;
  }
  const marked = (Array.isArray(body.marked) ? body.marked : []).filter((k) => /^[a-z0-9]{6,20}$/.test(k)).slice(0, 600);
  const tabSwitches = Math.min(999, Math.max(attempt.tabSwitches || 0, Number(body.tabSwitches) || 0));
  const ok = await db.patch('attempts', attempt.id, { answers, marked, tabSwitches, savedAt: nowIso() }, { ifStatus: 'in_progress' });
  if (!ok) throw new ApiError(409, 'Exam already submitted', { code: 'submitted' });
  return { ok: true, savedAt: nowIso(), serverNow: new Date(now).toISOString() };
});

function overviewOf(exam, attempt, now) {
  const sections = (attempt.sections || []).map((s) => ({ name: s.name, total: s.total, answered: s.total - s.skipped }));
  const answered = sections.reduce((s, x) => s + x.answered, 0);
  const total = sections.reduce((s, x) => s + x.total, 0);
  return {
    total,
    answered,
    left: total - answered,
    marked: (attempt.marked || []).length,
    sections,
    timeTakenSec: attempt.timeTakenSec,
    submittedAt: attempt.submittedAt,
    auto: !!attempt.autoSubmitted,
    tabSwitches: attempt.tabSwitches || 0,
    ...timing(exam, now),
  };
}

route('POST', '/exams/:slug/submit', async (ctx) => {
  const user = requireUser(ctx);
  const { db, now, body } = ctx;
  const exam = await visibleExam(ctx, ctx.params.slug);
  const items = await getQuestions(db, exam.id);
  let attempt = await db.get('attempts', attemptId(exam.id, user.id));
  if (!attempt) throw new ApiError(404, 'You have not started this exam');
  if (attempt.status === 'in_progress') {
    const late = now > t(attempt.deadlineAt) + GRACE_MS;
    if (!late && body.answers) {
      const answers = cleanAnswers(body.answers, items);
      const marked = (Array.isArray(body.marked) ? body.marked : []).filter((k) => items.some((q) => q.id === k));
      attempt = await db.patch('attempts', attempt.id, {
        answers, marked, tabSwitches: Math.min(999, Math.max(attempt.tabSwitches || 0, Number(body.tabSwitches) || 0)),
      }, { ifStatus: 'in_progress' }) || attempt;
    }
    const auto = now >= t(attempt.deadlineAt) - 3000 || !!body.auto;
    attempt = await finalizeAttempt(db, exam, items, attempt, { at: now, auto });
  }
  return { overview: overviewOf(exam, attempt, now) };
});

route('GET', '/exams/:slug/overview', async (ctx) => {
  const user = requireUser(ctx);
  const { db, now } = ctx;
  const exam = await visibleExam(ctx, ctx.params.slug);
  let attempt = await db.get('attempts', attemptId(exam.id, user.id));
  if (!attempt) throw new ApiError(404, 'You did not take this exam');
  if (attempt.status === 'in_progress') {
    if (now > t(attempt.deadlineAt) + 2000) {
      attempt = await finalizeAttempt(db, exam, await getQuestions(db, exam.id), attempt, { at: t(attempt.deadlineAt), auto: true });
    } else throw new ApiError(409, 'Your exam is still in progress', { code: 'in_progress' });
  }
  const settings = await getSettings(db);
  return { exam: { ...examSummary(exam, settings), ...timing(exam, now) }, overview: overviewOf(exam, attempt, now) };
});

// ------------------------------------------------------------------ results
function lockedPayload(exam, settings, my, now) {
  return { locked: true, exam: { ...examSummary(exam, settings), ...timing(exam, now) }, my };
}

route('GET', '/exams/:slug/result', async (ctx) => {
  const { db, user, now } = ctx;
  const exam = await visibleExam(ctx, ctx.params.slug);
  const settings = await getSettings(db);
  const attempt = user ? await db.get('attempts', attemptId(exam.id, user.id)) : null;
  const my = myState(attempt, now);
  if (!resultsOpen(exam, now)) return lockedPayload(exam, settings, my, now);

  const items = await getQuestions(db, exam.id);
  const board = await getBoard(db, exam, items);
  let me = null;
  if (user) {
    const row = board.rows.find((r) => r.uid === user.id);
    if (row) {
      const full = await db.get('attempts', attemptId(exam.id, user.id));
      const n = board.rows.length;
      me = {
        rank: row.rank,
        participants: n,
        score: row.score,
        maxScore: board.stats.maxScore,
        correct: row.correct,
        wrong: row.wrong,
        skipped: row.skipped,
        negative: row.negative,
        accuracy: row.correct + row.wrong ? round2((row.correct / (row.correct + row.wrong)) * 100) : 0,
        timeTakenSec: row.timeTakenSec,
        percentile: n > 1 ? round2(((n - row.rank) / (n - 1)) * 100) : 100,
        sections: full?.sections || [],
        submittedAt: row.submittedAt,
        auto: row.auto,
      };
    }
  }
  const strip = (r) => ({ rank: r.rank, name: r.name, batch: r.batch, score: r.score, correct: r.correct, wrong: r.wrong, skipped: r.skipped, timeTakenSec: r.timeTakenSec, me: !!user && r.uid === user.id });
  return {
    locked: false,
    exam: { ...examSummary(exam, settings), ...timing(exam, now) },
    my,
    me,
    stats: board.stats,
    total: board.rows.length,
    top: board.rows.slice(0, 20).map(strip),
  };
});

route('GET', '/exams/:slug/leaderboard', async (ctx) => {
  const { db, user, now, query } = ctx;
  const exam = await visibleExam(ctx, ctx.params.slug);
  if (!resultsOpen(exam, now)) throw new ApiError(403, 'Results are not published yet', { code: 'locked' });
  const board = await getBoard(db, exam, await getQuestions(db, exam.id));
  const q = String(query.q || '').trim().toLowerCase();
  let rows = board.rows;
  if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q) || (r.batch || '').toLowerCase().includes(q));
  const offset = Math.max(0, parseInt(query.offset) || 0);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit) || 20));
  return {
    total: rows.length,
    rows: rows.slice(offset, offset + limit).map((r) => ({
      rank: r.rank, name: r.name, batch: r.batch, score: r.score, correct: r.correct, wrong: r.wrong,
      skipped: r.skipped, timeTakenSec: r.timeTakenSec, me: !!user && r.uid === user.id,
    })),
  };
});

route('GET', '/exams/:slug/review', async (ctx) => {
  const user = requireUser(ctx);
  const { db, now } = ctx;
  const exam = await visibleExam(ctx, ctx.params.slug);
  if (!resultsOpen(exam, now)) throw new ApiError(403, 'Results are not published yet', { code: 'locked' });
  const items = await getQuestions(db, exam.id);
  let attempt = await db.get('attempts', attemptId(exam.id, user.id));
  if (!attempt) throw new ApiError(404, 'You did not take this exam');
  if (attempt.status === 'in_progress') attempt = await finalizeAttempt(db, exam, items, attempt, { at: t(attempt.deadlineAt), auto: true });
  const board = await getBoard(db, exam, items);
  const settings = await getSettings(db);
  const order = studentQuestions(exam, items, attempt);
  const byId = new Map(items.map((q) => [q.id, q]));
  const questions = order.map((sq, i) => {
    const q = byId.get(sq.id);
    const mine = attempt.answers?.[q.id];
    const st = board.qstats?.[q.id];
    return {
      no: i + 1,
      id: q.id,
      section: q.section,
      text: q.text,
      options: sq.options,
      correctK: q.answer,
      myK: mine === undefined ? null : mine,
      status: mine === undefined ? 'skipped' : mine === q.answer ? 'correct' : 'wrong',
      explanation: q.explanation,
      pctCorrect: st && st.total ? Math.round((st.correct / st.total) * 100) : null,
    };
  });
  return { exam: { ...examSummary(exam, settings), ...timing(exam, now) }, questions, sections: attempt.sections || [], score: attempt.score };
});

route('GET', '/me/attempts', async (ctx) => {
  const user = requireUser(ctx);
  const { db, now } = ctx;
  const settings = await getSettings(db);
  const exams = (await db.list('exams')).filter((e) => e.status === 'published');
  const out = [];
  for (const e of exams) {
    const a = await db.get('attempts', attemptId(e.id, user.id));
    if (!a) continue;
    const my = myState(a, now);
    const open = resultsOpen(e, now);
    const item = { exam: { ...examSummary(e, settings), ...timing(e, now) }, my };
    if (my.status === 'submitted' && open) {
      const board = await getBoard(db, e, await getQuestions(db, e.id));
      const row = board.rows.find((r) => r.uid === user.id);
      if (row) item.result = { rank: row.rank, participants: board.rows.length, score: row.score, maxScore: board.stats.maxScore, correct: row.correct, wrong: row.wrong, skipped: row.skipped };
    }
    out.push(item);
  }
  out.sort((a, b) => t(b.exam.startAt) - t(a.exam.startAt));
  return { attempts: out };
});
