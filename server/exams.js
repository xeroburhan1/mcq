// Core exam rules: timing, validation, grading, finalisation, leaderboard.
import { ApiError, uid, nowIso, round2, str, num, isoDate, bool, shuffled } from './util.js';

export const RESULT_MODES = ['at_end', 'custom', 'manual'];

// ---------------------------------------------------------------- timing
export const t = (iso) => Date.parse(iso);

export function phase(exam, now = Date.now()) {
  if (now < t(exam.startAt)) return 'upcoming';
  if (now < t(exam.endAt)) return 'live';
  return 'ended';
}

/** When students may see results (ms epoch) or null when an admin still has to release them. */
export function releaseAt(exam) {
  if (exam.resultMode === 'custom' && exam.resultAt) return Math.max(t(exam.resultAt), t(exam.endAt));
  if (exam.resultMode === 'manual') return exam.releasedAt ? t(exam.releasedAt) : null;
  return t(exam.endAt);
}
export function resultsOpen(exam, now = Date.now()) {
  const r = releaseAt(exam);
  return r !== null && now >= r;
}

// ---------------------------------------------------------------- validation
export function normalizeExamInput(b) {
  const startAt = isoDate(b.startAt, 'Start time');
  const endAt = isoDate(b.endAt, 'End time');
  if (t(endAt) <= t(startAt)) throw new ApiError(400, 'End time must be after the start time');
  const durationMin = Math.round(num(b.durationMin, { min: 1, max: 600, field: 'Duration' }));
  const resultMode = RESULT_MODES.includes(b.resultMode) ? b.resultMode : 'at_end';
  let resultAt = null;
  if (resultMode === 'custom') {
    resultAt = isoDate(b.resultAt, 'Result time');
    if (t(resultAt) < t(endAt)) throw new ApiError(400, 'Results cannot be published before the exam window closes');
  }
  const instructions = (Array.isArray(b.instructions) ? b.instructions : [])
    .map((x) => String(x || '').trim())
    .filter(Boolean)
    .slice(0, 12)
    .map((x) => str(x, { max: 300, field: 'Instruction' }));
  const audience = (Array.isArray(b.audience) ? b.audience : [])
    .map((x) => String(x || '').trim())
    .filter(Boolean)
    .slice(0, 30);
  return {
    title: str(b.title, { required: true, max: 120, field: 'Exam title' }),
    program: str(b.program, { max: 160, field: 'Program / batch name' }),
    description: str(b.description, { max: 2000, field: 'Description' }),
    instructions,
    startAt,
    endAt,
    durationMin,
    correctMark: round2(num(b.correctMark, { min: 0, max: 100, def: 1, field: 'Correct mark' })),
    wrongMark: round2(num(b.wrongMark, { min: 0, max: 100, def: 0.25, field: 'Negative mark' })),
    skipMark: round2(num(b.skipMark, { min: -10, max: 10, def: 0, field: 'Skipped mark' })),
    resultMode,
    resultAt,
    shuffleQuestions: bool(b.shuffleQuestions, false),
    shuffleOptions: bool(b.shuffleOptions, false),
    audience,
  };
}

export function normalizeQuestion(q, i = 0) {
  const text = str(q.text, { required: true, max: 3000, field: `Question ${i + 1}` });
  const cleaned = (Array.isArray(q.options) ? q.options : []).map((o) =>
    str(o ?? '', { max: 600, field: `Option in question ${i + 1}` })
  );
  if (cleaned.length < 2 || cleaned.length > 6) throw new ApiError(400, `Question ${i + 1} needs 2 to 6 options`);
  if (cleaned.some((o) => !o)) throw new ApiError(400, `Question ${i + 1} has an empty option`);
  let answer = q.answer;
  if (answer === '' || answer === undefined) answer = null;
  if (answer !== null) {
    answer = Number(answer);
    if (!Number.isInteger(answer) || answer < 0 || answer >= cleaned.length) {
      throw new ApiError(400, `Question ${i + 1} has an invalid correct answer`);
    }
  }
  return {
    id: typeof q.id === 'string' && /^[a-z0-9]{6,20}$/.test(q.id) ? q.id : uid(),
    section: str(q.section, { max: 40, field: 'Section' }) || 'General',
    text,
    options: cleaned,
    answer,
    explanation: str(q.explanation, { max: 3000, field: 'Explanation' }),
  };
}

export function summarize(items) {
  const map = new Map();
  for (const q of items) map.set(q.section || 'General', (map.get(q.section || 'General') || 0) + 1);
  return { questionCount: items.length, sections: [...map].map(([name, count]) => ({ name, count })) };
}

export function publishProblems(exam, items) {
  const out = [];
  if (!items.length) out.push('Add at least one question');
  items.forEach((q, i) => {
    if (q.answer === null || q.answer === undefined) out.push(`Question ${i + 1} has no correct answer selected`);
  });
  if (t(exam.endAt) <= t(exam.startAt)) out.push('End time must be after the start time');
  return out;
}

// ---------------------------------------------------------------- data access
export async function getQuestions(db, examId) {
  const doc = await db.get('qbank', examId);
  return doc ? doc.items : [];
}
export async function saveQuestions(db, exam, rawItems) {
  if (!Array.isArray(rawItems)) throw new ApiError(400, 'Questions must be a list');
  if (rawItems.length > 500) throw new ApiError(400, 'An exam can have at most 500 questions');
  const items = rawItems.map((q, i) => normalizeQuestion(q, i));
  const seen = new Set();
  for (const q of items) {
    if (seen.has(q.id)) q.id = uid();
    seen.add(q.id);
  }
  await db.put('qbank', exam.id, { id: exam.id, items, updatedAt: nowIso() }, { parent: exam.id });
  const s = summarize(items);
  const updated = { ...exam, ...s, updatedAt: nowIso() };
  await db.put('exams', exam.id, updated);
  await db.del('boards', exam.id);
  return { items, exam: updated };
}

export async function findExam(db, key) {
  let e = await db.get('exams', key);
  if (e) return e;
  const all = await db.list('exams');
  return all.find((x) => x.slug === key) || null;
}

// ---------------------------------------------------------------- grading
export function cleanAnswers(raw, items) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  const byId = new Map(items.map((q) => [q.id, q]));
  for (const [qid, v] of Object.entries(raw)) {
    const q = byId.get(qid);
    if (!q || v === null || v === undefined || v === '') continue;
    const n = Number(v);
    if (Number.isInteger(n) && n >= 0 && n < q.options.length) out[qid] = n;
  }
  return out;
}

export function grade(exam, items, answers) {
  let correct = 0, wrong = 0, skipped = 0;
  const secs = new Map();
  for (const q of items) {
    const name = q.section || 'General';
    if (!secs.has(name)) secs.set(name, { name, total: 0, correct: 0, wrong: 0, skipped: 0, score: 0, max: 0 });
    const s = secs.get(name);
    s.total++;
    s.max += exam.correctMark;
    const a = answers[q.id];
    if (a === undefined || a === null) {
      skipped++; s.skipped++; s.score += exam.skipMark;
    } else if (a === q.answer) {
      correct++; s.correct++; s.score += exam.correctMark;
    } else {
      wrong++; s.wrong++; s.score -= exam.wrongMark;
    }
  }
  const score = round2(correct * exam.correctMark - wrong * exam.wrongMark + skipped * exam.skipMark);
  const sections = [...secs.values()].map((s) => ({ ...s, score: round2(s.score), max: round2(s.max) }));
  return { score, correct, wrong, skipped, negative: round2(wrong * exam.wrongMark), maxScore: round2(items.length * exam.correctMark), sections };
}

export async function finalizeAttempt(db, exam, items, attempt, { at = Date.now(), auto = false } = {}) {
  const answers = attempt.answers || {};
  const g = grade(exam, items, answers);
  const submittedMs = Math.min(at, t(attempt.deadlineAt));
  const timeTakenSec = Math.max(0, Math.round((submittedMs - t(attempt.startedAt)) / 1000));
  const patch = {
    status: 'submitted',
    submittedAt: new Date(submittedMs).toISOString(),
    autoSubmitted: !!auto,
    score: g.score,
    correct: g.correct,
    wrong: g.wrong,
    skipped: g.skipped,
    negative: g.negative,
    sections: g.sections,
    timeTakenSec,
    gradedAt: nowIso(),
  };
  const updated = await db.patch('attempts', attempt.id, patch, { ifStatus: 'in_progress' });
  await db.del('boards', exam.id);
  return updated || (await db.get('attempts', attempt.id));
}

/** Submit every in-progress attempt whose personal deadline has passed. */
export async function finalizeExpired(db, exam, items, now = Date.now()) {
  const attempts = await db.list('attempts', { parent: exam.id });
  let changed = 0;
  for (const a of attempts) {
    if (a.status === 'in_progress' && now > t(a.deadlineAt) + 2000) {
      await finalizeAttempt(db, exam, items, a, { at: t(a.deadlineAt), auto: true });
      changed++;
    }
  }
  return changed;
}

// ---------------------------------------------------------------- leaderboard
function rankSort(a, b) {
  return b.score - a.score || b.correct - a.correct || a.timeTakenSec - b.timeTakenSec || t(a.submittedAt) - t(b.submittedAt);
}

function median(sorted) {
  if (!sorted.length) return 0;
  const m = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
}

/** Build (and cache once the exam window is over) ranked rows + per-question stats. */
export async function getBoard(db, exam, items) {
  if (phase(exam) === 'ended') {
    const cached = await db.get('boards', exam.id);
    if (cached) return cached;
  }
  if (phase(exam) === 'ended') await finalizeExpired(db, exam, items);
  const attempts = (await db.list('attempts', { parent: exam.id })).filter((a) => a.status === 'submitted');
  attempts.sort(rankSort);
  const rows = attempts.map((a, i) => ({
    rank: i + 1,
    uid: a.userId,
    attemptId: a.id,
    name: a.name,
    batch: a.batch || '',
    score: a.score,
    correct: a.correct,
    wrong: a.wrong,
    skipped: a.skipped,
    negative: a.negative ?? round2(a.wrong * exam.wrongMark),
    timeTakenSec: a.timeTakenSec,
    submittedAt: a.submittedAt,
    auto: !!a.autoSubmitted,
  }));
  const scores = rows.map((r) => r.score).sort((x, y) => x - y);
  const stats = {
    participants: rows.length,
    avg: rows.length ? round2(scores.reduce((s, x) => s + x, 0) / rows.length) : 0,
    highest: rows.length ? scores[scores.length - 1] : 0,
    lowest: rows.length ? scores[0] : 0,
    median: round2(median(scores)),
    maxScore: round2(items.length * exam.correctMark),
  };
  // per-question option counts
  const qstats = {};
  for (const q of items) qstats[q.id] = { counts: q.options.map(() => 0), skipped: 0, correct: 0, total: rows.length };
  for (const a of attempts) {
    for (const q of items) {
      const s = qstats[q.id];
      const v = a.answers?.[q.id];
      if (v === undefined || v === null) s.skipped++;
      else {
        s.counts[v]++;
        if (v === q.answer) s.correct++;
      }
    }
  }
  const board = { id: exam.id, builtAt: nowIso(), rows, stats, qstats };
  if (phase(exam) === 'ended') await db.put('boards', exam.id, board, { parent: exam.id });
  return board;
}

// ---------------------------------------------------------------- views
export function examSummary(exam, settings) {
  return {
    id: exam.id,
    slug: exam.slug,
    brand: settings.brand,
    title: exam.title,
    program: exam.program,
    description: exam.description,
    instructions: exam.instructions?.length ? exam.instructions : settings.defaultInstructions,
    startAt: exam.startAt,
    endAt: exam.endAt,
    durationMin: exam.durationMin,
    correctMark: exam.correctMark,
    wrongMark: exam.wrongMark,
    skipMark: exam.skipMark,
    questionCount: exam.questionCount || 0,
    sections: exam.sections || [],
    resultMode: exam.resultMode,
    audience: exam.audience || [],
    shuffleQuestions: !!exam.shuffleQuestions,
    shuffleOptions: !!exam.shuffleOptions,
    maxScore: round2((exam.questionCount || 0) * exam.correctMark),
  };
}

/** Question list for one student: seeded shuffle, answer key removed. Option `k` is the original index. */
export function studentQuestions(exam, items, attempt) {
  let list = items;
  if (exam.shuffleQuestions) list = shuffled(items, attempt.seed + ':q');
  return list.map((q) => {
    let opts = q.options.map((text, k) => ({ k, text }));
    if (exam.shuffleOptions) opts = shuffled(opts, attempt.seed + ':o:' + q.id);
    return { id: q.id, section: q.section || 'General', text: q.text, options: opts };
  });
}
