import { route } from '../http.js';
import { requireAdmin } from '../auth.js';
import { getSettings } from '../db.js';
import { ApiError, str, num, rateLimit } from '../util.js';
import { chatJson, aiEnabled, DEFAULT_TEXT_MODEL, DEFAULT_VISION_MODEL } from '../groq.js';
import { parseQuestions } from '../parse.js';

const SYSTEM = `You write high-quality multiple-choice questions for competitive job exams in Bangladesh (Bangladesh Bank, BCS, banks, government ICT posts).
Rules: every question has exactly 4 options (never "all of the above" unless truly needed), exactly one correct option, plausible distractors, no duplicate options, factually correct.
Reply ONLY with JSON: {"questions":[{"section":string,"text":string,"options":[string,string,string,string],"answer":0-3,"explanation":string}]}.
"answer" is the 0-based index of the correct option. Keep explanations to one or two sentences. Write in the language requested.`;

const shape = (list, section, inferred = false) =>
  (Array.isArray(list) ? list : []).map((q) => {
    const options = (Array.isArray(q.options) ? q.options : []).map((o) => String(o ?? '').trim().replace(/^[A-Da-d][\)\.]\s+/, '')).filter(Boolean).slice(0, 6);
    let answer = Number.isInteger(Number(q.answer)) && q.answer !== null && q.answer !== '' ? Number(q.answer) : null;
    if (answer !== null && (answer < 0 || answer >= options.length)) answer = null;
    return { section: String(q.section || section || 'General').slice(0, 40), text: String(q.text || '').trim(), options, answer, explanation: String(q.explanation || '').trim(), aiInferred: inferred && answer !== null };
  }).filter((q) => q.text && q.options.length >= 2);

route('GET', '/admin/ai/status', async (ctx) => {
  requireAdmin(ctx);
  const s = await getSettings(ctx.db);
  return {
    enabled: aiEnabled(),
    model: s.aiModel || process.env.GROQ_MODEL || DEFAULT_TEXT_MODEL,
    visionModel: s.aiVisionModel || process.env.GROQ_VISION_MODEL || DEFAULT_VISION_MODEL,
  };
});

// Parse pasted / extracted text locally (instant, free). Falls back to AI when `useAi` is set or nothing matched.
route('POST', '/admin/ai/parse', async (ctx) => {
  requireAdmin(ctx);
  const text = str(ctx.body.text, { required: true, max: 120_000, field: 'Text' });
  const section = str(ctx.body.section, { max: 40 }) || 'General';
  let questions = parseQuestions(text, section);
  let usedAi = false;
  if ((!questions.length || ctx.body.useAi) && aiEnabled()) {
    rateLimit('ai:' + ctx.user.id, 30, 10 * 60_000);
    const s = await getSettings(ctx.db);
    const j = await chatJson({
      model: s.aiModel,
      system: 'You convert messy exam text into structured multiple-choice questions. Do not invent questions that are not in the text. If an answer key is present use it; otherwise set "answer" to null. Reply ONLY with JSON: {"questions":[{"section":string,"text":string,"options":[string],"answer":number|null,"explanation":string}]}.',
      user: text.slice(0, 24_000),
      temperature: 0,
    });
    questions = shape(j.questions, section);
    usedAi = true;
  }
  return { questions, usedAi, withAnswer: questions.filter((q) => q.answer !== null).length };
});

route('POST', '/admin/ai/questions', async (ctx) => {
  const u = requireAdmin(ctx);
  rateLimit('ai:' + u.id, 30, 10 * 60_000);
  const b = ctx.body;
  const count = Math.round(num(b.count, { min: 1, max: 25, def: 10, field: 'Count' }));
  const topic = str(b.topic, { max: 400, field: 'Topic' });
  const material = str(b.material, { max: 24_000, field: 'Material' });
  const images = (Array.isArray(b.images) ? b.images : []).filter((x) => typeof x === 'string' && x.startsWith('data:image/') && x.length < 4_000_000).slice(0, 3);
  if (!topic && !material && !images.length) throw new ApiError(400, 'Give a topic, paste some material, or attach a file');
  const difficulty = ['easy', 'medium', 'hard', 'mixed'].includes(b.difficulty) ? b.difficulty : 'medium';
  const lang = b.language === 'bn' ? 'Bangla' : 'English';
  const section = str(b.section, { max: 40 }) || 'General';
  const s = await getSettings(ctx.db);
  const prompt = [
    `Create exactly ${count} multiple-choice questions.`,
    topic && `Topic: ${topic}`,
    `Difficulty: ${difficulty}. Language: ${lang}. Section label: "${section}".`,
    material && `Base the questions ONLY on this material:\n"""\n${material}\n"""`,
    images.length && 'Base the questions on the attached image(s).',
  ].filter(Boolean).join('\n');
  const j = await chatJson({ model: s.aiModel, visionModel: s.aiVisionModel, system: SYSTEM, user: prompt, images, temperature: 0.5 });
  const questions = shape(j.questions, section).slice(0, count);
  if (!questions.length) throw new ApiError(502, 'The AI did not produce usable questions. Try again or change the topic.');
  return { questions };
});

// Fill missing answers (flagged aiInferred so the admin double-checks them)
route('POST', '/admin/ai/answers', async (ctx) => {
  const u = requireAdmin(ctx);
  rateLimit('ai:' + u.id, 30, 10 * 60_000);
  const items = (Array.isArray(ctx.body.items) ? ctx.body.items : []).slice(0, 30).map((q, i) => ({ i, text: String(q.text || ''), options: q.options || [] }));
  if (!items.length) throw new ApiError(400, 'Nothing to answer');
  const s = await getSettings(ctx.db);
  const j = await chatJson({
    model: s.aiModel, temperature: 0,
    system: 'You answer multiple-choice questions. Reply ONLY with JSON {"answers":[{"i":number,"answer":0-based option index or null if unsure,"explanation":string}]}.',
    user: JSON.stringify(items),
  });
  return { answers: (j.answers || []).filter((a) => Number.isInteger(a.i)).map((a) => ({ i: a.i, answer: Number.isInteger(a.answer) ? a.answer : null, explanation: String(a.explanation || '') })) };
});

route('POST', '/admin/ai/explain', async (ctx) => {
  const u = requireAdmin(ctx);
  rateLimit('ai:' + u.id, 60, 10 * 60_000);
  const s = await getSettings(ctx.db);
  const j = await chatJson({
    model: s.aiModel, temperature: 0.2,
    system: 'You write short, correct explanations for exam answers. Reply ONLY with JSON {"explanation":string} (max two sentences, same language as the question).',
    user: JSON.stringify({ question: str(ctx.body.text, { max: 3000 }), options: ctx.body.options, correctIndex: ctx.body.answer }),
  });
  return { explanation: String(j.explanation || '').trim() };
});
