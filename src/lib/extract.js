// Client-side file reading for the question studio: txt/md/csv, docx, xlsx, pdf, images. Nothing is uploaded except the text/images the admin chooses to send to AI.
async function inflateRaw(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const w = ds.writable.getWriter(); w.write(bytes); w.close();
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}
async function unzip(buf) {
  const u = new Uint8Array(buf), dv = new DataView(buf);
  let e = u.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Not a valid Office file');
  const n = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  const files = {};
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u.subarray(p + 46, p + 46 + nl));
    const ds = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    const data = u.subarray(ds, ds + csz);
    files[name] = async () => new TextDecoder().decode(method === 0 ? data : await inflateRaw(data));
    p += 46 + nl + el + cl;
  }
  return files;
}
const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

async function docxText(buf) {
  const f = await unzip(buf);
  if (!f['word/document.xml']) throw new Error('This .docx has no readable text');
  const xml = await f['word/document.xml']();
  return xml.split(/<\/w:p>/).map((p) => unxml(p.replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n').replace(/<[^>]+>/g, ''))).join('\n');
}
async function xlsxRows(buf) {
  const f = await unzip(buf);
  const ss = [];
  if (f['xl/sharedStrings.xml']) {
    const x = await f['xl/sharedStrings.xml']();
    for (const m of x.matchAll(/<si>([\s\S]*?)<\/si>/g)) ss.push(unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
  }
  const name = Object.keys(f).filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort()[0];
  if (!name) throw new Error('No sheet found');
  const x = await f[name]();
  const rows = [];
  for (const r of x.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const c of r[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      let col = 0; for (const ch of c[1]) col = col * 26 + ch.charCodeAt(0) - 64; col--;
      const t = /t="(\w+)"/.exec(c[2])?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(c[3] || '')?.[1];
      const is = /<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/.exec(c[3] || '')?.[1];
      row[col] = t === 's' ? ss[+v] : is !== undefined ? unxml(is) : v !== undefined ? unxml(v) : '';
    }
    rows.push(Array.from(row, (x) => x ?? ''));
  }
  return rows;
}
function csvRows(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
/** Spreadsheet with columns like: Question | A | B | C | D | Answer | Explanation | Section */
export function tableToQuestions(rows) {
  if (!rows.length) return [];
  const h = rows[0].map((x) => String(x || '').trim().toLowerCase());
  const find = (...names) => h.findIndex((x) => names.some((n) => x === n || x.startsWith(n)));
  const qi = find('question', 'q', 'প্রশ্ন');
  if (qi < 0) return [];
  const opt = [find('option a', 'a', 'opt a', 'ক'), find('option b', 'b', 'opt b', 'খ'), find('option c', 'c', 'opt c', 'গ'), find('option d', 'd', 'opt d', 'ঘ'), find('option e', 'e')].filter((i) => i >= 0);
  const ai = find('answer', 'correct', 'ans', 'উত্তর'), ei = find('explanation', 'ব্যাখ্যা'), si = find('section', 'subject', 'category');
  return rows.slice(1).filter((r) => String(r[qi] || '').trim()).map((r) => {
    const options = opt.map((i) => String(r[i] ?? '').trim()).filter(Boolean);
    let answer = null; const a = String(r[ai] ?? '').trim();
    if (a) {
      if (/^[A-Fa-f]$/.test(a)) answer = a.toUpperCase().charCodeAt(0) - 65;
      else if (/^[1-6]$/.test(a)) answer = +a - 1;
      else { const k = options.findIndex((o) => o.toLowerCase() === a.toLowerCase()); answer = k >= 0 ? k : null; }
    }
    return { section: String(r[si] || '').trim() || 'General', text: String(r[qi]).trim(), options, answer, explanation: String(r[ei] || '').trim() };
  }).filter((q) => q.options.length >= 2);
}

async function pdfText(buf) {
  const pdfjs = await import('pdfjs-dist/build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/assets/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  let out = '';
  for (let i = 1; i <= Math.min(doc.numPages, 60); i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    let y = null;
    for (const it of tc.items) {
      if (y !== null && Math.abs(it.transform[5] - y) > 4) out += '\n';
      out += it.str + (it.hasEOL ? '\n' : ' ');
      y = it.transform[5];
    }
    out += '\n';
  }
  return out;
}
function imageData(file) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => rej(new Error('Could not read that image'));
    img.src = URL.createObjectURL(file);
  });
}

/** -> { kind:'text', text } | { kind:'questions', questions } | { kind:'image', image } */
export async function readFile(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (file.size > 15 * 1024 * 1024) throw new Error('File is too large (max 15 MB)');
  if (/^image\//.test(file.type) || ['png', 'jpg', 'jpeg', 'webp'].includes(ext)) return { kind: 'image', image: await imageData(file) };
  if (ext === 'pdf') return { kind: 'text', text: await pdfText(await file.arrayBuffer()) };
  if (ext === 'docx') return { kind: 'text', text: await docxText(await file.arrayBuffer()) };
  if (ext === 'xlsx') {
    const rows = await xlsxRows(await file.arrayBuffer());
    const qs = tableToQuestions(rows);
    return qs.length ? { kind: 'questions', questions: qs } : { kind: 'text', text: rows.map((r) => r.join(' | ')).join('\n') };
  }
  if (ext === 'csv' || ext === 'tsv') {
    const t = await file.text();
    const qs = tableToQuestions(csvRows(t));
    return qs.length ? { kind: 'questions', questions: qs } : { kind: 'text', text: t };
  }
  if (['txt', 'md', 'text', ''].includes(ext) || file.type.startsWith('text/')) return { kind: 'text', text: await file.text() };
  throw new Error(`.${ext} files are not supported. Use PDF, Word (.docx), Excel (.xlsx), CSV, text or an image.`);
}
