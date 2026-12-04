import test from 'node:test';
import assert from 'node:assert/strict';
import { grade, phase, releaseAt, resultsOpen, normalizeExamInput, normalizeQuestion } from '../server/exams.js';
import { parseQuestions } from '../server/parse.js';
import { buildXlsx } from '../server/xlsx.js';
import { shuffled, normPhone } from '../server/util.js';

const exam = { correctMark: 1, wrongMark: 0.25, skipMark: 0, startAt: '2026-01-01T10:00:00Z', endAt: '2026-01-01T12:00:00Z', resultMode: 'at_end' };
const items = [0, 1, 2, 3].map((i) => ({ id: 'q' + i, section: i < 3 ? 'ICT' : 'Math', options: ['a', 'b', 'c', 'd'], answer: 1 }));

test('marking: +1 correct, -0.25 wrong, skipped 0', () => {
  const g = grade(exam, items, { q0: 1, q1: 1, q2: 0 }); // 2 right, 1 wrong, 1 skipped
  assert.equal(g.score, 1.75); assert.equal(g.negative, 0.25); assert.equal(g.skipped, 1);
  assert.equal(g.sections.find((s) => s.name === 'ICT').score, 1.75);
});
test('result is hidden until the window closes, then opens', () => {
  const t = (s) => Date.parse(s);
  assert.equal(phase(exam, t('2026-01-01T09:00:00Z')), 'upcoming');
  assert.equal(phase(exam, t('2026-01-01T11:00:00Z')), 'live');
  assert.equal(resultsOpen(exam, t('2026-01-01T11:59:59Z')), false);
  assert.equal(resultsOpen(exam, t('2026-01-01T12:00:00Z')), true);
  assert.equal(resultsOpen({ ...exam, resultMode: 'manual' }, t('2026-02-01T00:00:00Z')), false);
  assert.equal(releaseAt({ ...exam, resultMode: 'custom', resultAt: '2026-01-01T11:00:00Z' }), t('2026-01-01T12:00:00Z')); // never before close
});
test('exam input validation', () => {
  assert.throws(() => normalizeExamInput({ title: 'x', startAt: exam.endAt, endAt: exam.startAt, durationMin: 60 }));
  assert.throws(() => normalizeExamInput({ title: 'x', ...exam, durationMin: 60, resultMode: 'custom', resultAt: '2026-01-01T11:00:00Z' }));
  const e = normalizeExamInput({ title: 'T', ...exam, durationMin: 60 });
  assert.equal(e.wrongMark, 0.25);
});
test('question validation', () => {
  assert.throws(() => normalizeQuestion({ text: 'q', options: ['a'], answer: 0 }));
  assert.equal(normalizeQuestion({ text: 'q', options: ['a', 'b'], answer: null }).answer, null);
});
test('parser handles English and Bangla', () => {
  const en = parseQuestions('1. CPU?\nA. x\nB. y\nC. z\nD. w\nAnswer: C\n2. Q two\n(a) 1\n(b) 2\nAnswer: B');
  assert.equal(en.length, 2); assert.equal(en[0].answer, 2); assert.equal(en[1].answer, 1);
  const bn = parseQuestions('১. বাংলাদেশের রাজধানী কোনটি?\nক. ঢাকা\nখ. চট্টগ্রাম\nগ. খুলনা\nঘ. রাজশাহী\nউত্তর: ক');
  assert.equal(bn.length, 1); assert.equal(bn[0].answer, 0); assert.equal(bn[0].options.length, 4);
});
test('seeded shuffle is stable per seed', () => {
  const a = shuffled([1, 2, 3, 4, 5, 6, 7, 8], 'seed1');
  assert.deepEqual(a, shuffled([1, 2, 3, 4, 5, 6, 7, 8], 'seed1'));
  assert.notDeepEqual(a, shuffled([1, 2, 3, 4, 5, 6, 7, 8], 'seed2'));
});
test('xlsx is a zip with the expected parts', () => {
  const b = buildXlsx([{ name: 'Results', rows: [['A', 'B'], [1, 'x & y']] }]);
  assert.equal(b.readUInt32LE(0), 0x04034b50);
  assert.ok(b.includes(Buffer.from('xl/workbook.xml')));
});
test('phone normalisation', () => { assert.equal(normPhone('+880 1711-111111'), '01711111111'); });
