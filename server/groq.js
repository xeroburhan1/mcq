// Thin Groq (OpenAI-compatible) client. Key comes ONLY from the GROQ_API_KEY env var.
import { ApiError } from './util.js';

const BASE = process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1';
export const DEFAULT_TEXT_MODEL = 'llama-3.3-70b-versatile';
export const DEFAULT_VISION_MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct';

export const aiEnabled = () => !!process.env.GROQ_API_KEY;

export async function chatJson({ system, user, images = [], model, visionModel, temperature = 0.3, maxTokens = 7000 }) {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new ApiError(400, 'AI is not set up. Add GROQ_API_KEY in the environment variables.', { code: 'no_ai' });
  const vision = images.length > 0;
  const useModel = vision ? visionModel || process.env.GROQ_VISION_MODEL || DEFAULT_VISION_MODEL : model || process.env.GROQ_MODEL || DEFAULT_TEXT_MODEL;
  const content = vision
    ? [{ type: 'text', text: user }, ...images.slice(0, 5).map((url) => ({ type: 'image_url', image_url: { url } }))]
    : user;
  const body = {
    model: useModel,
    temperature,
    max_tokens: maxTokens,
    response_format: { type: 'json_object' },
    messages: [{ role: 'system', content: system }, { role: 'user', content }],
  };
  let r, j;
  for (let attempt = 0; attempt < 2; attempt++) {
    r = await fetch(`${BASE}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(50_000),
    }).catch((e) => { throw new ApiError(504, 'The AI service did not respond in time. Try fewer questions.'); });
    j = await r.json().catch(() => ({}));
    if (r.status !== 429 && r.status < 500) break;
    await new Promise((res) => setTimeout(res, 1500));
  }
  if (!r.ok) {
    const msg = j.error?.message || `status ${r.status}`;
    if (r.status === 401) throw new ApiError(502, 'The AI key was rejected. Check GROQ_API_KEY.');
    if (r.status === 429) throw new ApiError(429, 'AI rate limit reached. Wait a minute and try again.');
    throw new ApiError(502, 'AI error: ' + msg);
  }
  const text = j.choices?.[0]?.message?.content || '';
  try {
    return JSON.parse(text);
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) { try { return JSON.parse(m[0]); } catch {} }
    throw new ApiError(502, 'The AI returned an unreadable answer. Please try again.');
  }
}
