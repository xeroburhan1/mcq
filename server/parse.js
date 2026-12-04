// Local parser for pasted MCQs (no AI needed). Handles "1.", "Q1)", "প্রশ্ন ১", options A./a)/(a)/ক., and "Answer: B".
const BN = '০১২৩৪৫৬৭৮৯';
const digits = (s) => String(s).replace(/[০-৯]/g, (d) => BN.indexOf(d));
const OPT = /^\s*[\(\[]?\s*([A-Fa-fক-ঙ])\s*[\)\]\.\:]\s*(.+)$/;
const BN_L = { ক: 0, খ: 1, গ: 2, ঘ: 3, ঙ: 4 };
const ANS = /^\s*(?:ans(?:wer)?|correct(?: answer)?|উত্তর|সঠিক উত্তর)\s*[:\-–=]?\s*[\(\[]?\s*([A-Fa-fক-ঙ1-6১-৬])\s*[\)\]\.]?/i;
const QSTART = /^\s*(?:q(?:uestion)?\.?\s*|প্রশ্ন\s*)?[\(\[]?([0-9০-৯]{1,3})\s*[\)\]\.\:\-]\s*(.*)$/i;

const idx = (c) => {
  if (c in BN_L) return BN_L[c];
  if (/[0-9০-৯]/.test(c)) return Number(digits(c)) - 1;
  return c.toUpperCase().charCodeAt(0) - 65;
};

export function parseQuestions(text, defaultSection = 'General') {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const out = [];
  let cur = null;
  let section = defaultSection;
  const flush = () => {
    if (cur && cur.text && cur.options.length >= 2) {
      cur.text = cur.text.trim();
      out.push({ section: cur.section, text: cur.text, options: cur.options.map((o) => o.trim()), answer: cur.answer, explanation: cur.explanation.trim() });
    }
    cur = null;
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const sec = line.match(/^(?:#+|section\s*[:\-]|বিভাগ\s*[:\-])\s*(.+)$/i);
    if (sec) { flush(); section = sec[1].trim().slice(0, 40); continue; }
    const a = line.match(ANS);
    if (a && cur) { const k = idx(a[1]); if (k >= 0 && k < 6) cur.answer = k; continue; }
    const ex = line.match(/^(?:explanation|ব্যাখ্যা|solution)\s*[:\-–]\s*(.*)$/i);
    if (ex && cur) { cur.explanation = ex[1]; cur.inExp = true; continue; }
    const o = line.match(OPT);
    if (o && cur && idx(o[1]) === cur.options.length) { cur.options.push(o[2]); cur.inExp = false; continue; }
    const q = line.match(QSTART);
    if (q && (!cur || cur.options.length >= 2)) { flush(); cur = { section, text: q[2], options: [], answer: null, explanation: '' }; continue; }
    if (cur) {
      if (cur.inExp) cur.explanation += ' ' + line;
      else if (cur.options.length) cur.options[cur.options.length - 1] += ' ' + line;
      else cur.text += ' ' + line;
    } else if (!out.length) {
      cur = { section, text: line, options: [], answer: null, explanation: '' };
    }
  }
  flush();
  return out;
}
