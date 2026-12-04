import { route, raw } from '../http.js';
import { requireAdmin } from '../auth.js';
import { ApiError, toCsv, round2 } from '../util.js';
import { findExam, getQuestions, getBoard, phase, finalizeExpired } from '../exams.js';
import { buildXlsx } from '../xlsx.js';
import { createSheet } from '../sheets.js';

const fmtT = (s) => { const m = Math.floor(s / 60); return `${m}m ${String(s % 60).padStart(2, '0')}s`; };
const letter = (k) => (k === null || k === undefined ? '' : String.fromCharCode(65 + k));
const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', hour12: true }) : '');

export async function buildSheets(db, exam, { detailed = true } = {}) {
  const items = await getQuestions(db, exam.id);
  if (phase(exam) === 'ended') await finalizeExpired(db, exam, items);
  const board = await getBoard(db, exam, items);
  const attempts = new Map((await db.list('attempts', { parent: exam.id })).map((a) => [a.userId, a]));
  const users = new Map((await db.list('users')).map((u) => [u.id, u]));
  const secNames = [...new Set(items.map((q) => q.section || 'General'))];

  const head = ['Rank', 'Name', 'Email', 'Phone', 'Batch', 'Score', 'Max', 'Correct', 'Wrong', 'Skipped', 'Negative marks', 'Accuracy %', 'Time taken', 'Submitted at (Dhaka)', 'Auto-submitted', ...secNames.map((s) => `${s} score`)];
  const results = [head, ...board.rows.map((r) => {
    const u = users.get(r.uid) || {};
    const a = attempts.get(r.uid);
    return [r.rank, r.name, u.email || '', u.phone || '', r.batch, r.score, board.stats.maxScore, r.correct, r.wrong, r.skipped, r.negative,
      r.correct + r.wrong ? round2((r.correct / (r.correct + r.wrong)) * 100) : 0, fmtT(r.timeTakenSec), when(r.submittedAt), r.auto ? 'Yes' : 'No',
      ...secNames.map((s) => (a?.sections || []).find((x) => x.name === s)?.score ?? '')];
  })];
  const summary = [['Field', 'Value'],
    ['Exam', exam.title], ['Program', exam.program || ''], ['Window', `${when(exam.startAt)} – ${when(exam.endAt)}`], ['Duration (min)', exam.durationMin],
    ['Questions', items.length], ['Marking', `+${exam.correctMark} correct, -${exam.wrongMark} wrong, ${exam.skipMark} skipped`],
    ['Participants', board.stats.participants], ['Average', board.stats.avg], ['Median', board.stats.median], ['Highest', board.stats.highest], ['Lowest', board.stats.lowest], ['Max score', board.stats.maxScore]];
  const sheets = [{ name: 'Results', rows: results }, { name: 'Summary', rows: summary }];

  const qa = [['No', 'Section', 'Question', 'Correct option', '% correct', 'Skipped', ...items[0]?.options.map((_, i) => `Chose ${letter(i)}`) || []],
    ...items.map((q, i) => { const s = board.qstats[q.id]; return [i + 1, q.section, q.text, `${letter(q.answer)}. ${q.options[q.answer] ?? ''}`, s.total ? Math.round((s.correct / s.total) * 100) : '', s.skipped, ...s.counts]; })];
  sheets.push({ name: 'Question analysis', rows: qa });

  if (detailed) {
    const dh = ['Rank', 'Name', ...items.map((_, i) => `Q${i + 1}`)];
    const key = ['', 'ANSWER KEY', ...items.map((q) => letter(q.answer))];
    const rows = board.rows.map((r) => {
      const a = attempts.get(r.uid);
      return [r.rank, r.name, ...items.map((q) => { const v = a?.answers?.[q.id]; return v === undefined ? '-' : letter(v) + (v === q.answer ? '' : ' ✗'); })];
    });
    sheets.push({ name: 'Answers', rows: [dh, key, ...rows] });
  }
  return { sheets, board };
}

const fname = (e, ext) => `${e.slug || 'exam'}-results.${ext}`;

route('GET', '/admin/exams/:id/export.xlsx', async (ctx) => {
  requireAdmin(ctx);
  const e = await findExam(ctx.db, ctx.params.id);
  if (!e) throw new ApiError(404, 'Exam not found');
  const { sheets } = await buildSheets(ctx.db, e);
  return raw(buildXlsx(sheets), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', filename: fname(e, 'xlsx') });
});

route('GET', '/admin/exams/:id/export.csv', async (ctx) => {
  requireAdmin(ctx);
  const e = await findExam(ctx.db, ctx.params.id);
  if (!e) throw new ApiError(404, 'Exam not found');
  const { sheets } = await buildSheets(ctx.db, e, { detailed: false });
  return raw(toCsv(sheets[0].rows), { type: 'text/csv; charset=utf-8', filename: fname(e, 'csv') });
});

route('POST', '/admin/exams/:id/export/sheets', async (ctx) => {
  requireAdmin(ctx);
  const e = await findExam(ctx.db, ctx.params.id);
  if (!e) throw new ApiError(404, 'Exam not found');
  const { sheets } = await buildSheets(ctx.db, e);
  const { getSettings } = await import('../db.js');
  const settings = await getSettings(ctx.db);
  const share = String(ctx.body.email || settings.sheetsShareEmail || '').trim();
  return await createSheet(`${e.title} — Results`, sheets, share);
});
