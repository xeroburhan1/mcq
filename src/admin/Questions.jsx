import { useState, useEffect, useRef, useMemo } from 'react';
import { FiZap, FiUpload, FiClipboard, FiPlus, FiTrash2, FiArrowUp, FiArrowDown, FiCopy, FiSave, FiChevronDown, FiChevronUp, FiCheckCircle, FiAlertCircle } from 'react-icons/fi';
import { get, post, put } from '../lib/api.js';
import { useApp, useLoad } from '../lib/app.jsx';
import { readFile } from '../lib/extract.js';
import { Field, Skeleton, ErrorBox, Spinner, Empty } from '../ui/kit.jsx';

const L = 'ABCDEF';
const rid = () => Math.random().toString(36).slice(2, 12);
const newQ = (section = 'General') => ({ _k: rid(), section, text: '', options: ['', '', '', ''], answer: null, explanation: '' });
const wrap = (q) => ({ ...q, _k: q.id || rid() });

function QCard({ q, i, n, open, onToggle, onChange, onMove, onDelete, onDup, sections }) {
  const { flash } = useApp();
  const [busy, setBusy] = useState(false);
  const bad = !q.text.trim() || q.options.some((o) => !o.trim()) || q.answer === null;
  const set = (p) => onChange({ ...q, ...p });
  const explain = async () => {
    if (q.answer === null) return flash('Pick the correct answer first', true);
    setBusy(true);
    try { set({ explanation: (await post('/admin/ai/explain', { text: q.text, options: q.options, answer: q.answer })).explanation }); }
    catch (x) { flash(x.message, true); } finally { setBusy(false); }
  };
  return (
    <div className={'qed' + (bad ? ' bad' : '')}>
      <div className="row between" onClick={onToggle} style={{ cursor: 'pointer' }}>
        <div className="row grow" style={{ flexWrap: 'nowrap', minWidth: 0 }}>
          <span className="pill mute" style={{ flex: 'none' }}>{i + 1}</span>
          <span style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: open ? 'normal' : 'nowrap' }}>{q.text || <i className="mute">Empty question</i>}</span>
        </div>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          {q.aiInferred && <span className="pill warn">AI answer — check</span>}
          {q.answer === null ? <span className="pill bad">No answer</span> : <span className="pill ok">{L[q.answer]}</span>}
          {open ? <FiChevronUp /> : <FiChevronDown />}
        </div>
      </div>
      {open && (
        <div className="stack" style={{ gap: 10 }}>
          <div className="grid2">
            <Field label="Section"><input className="inp" list="secs" value={q.section} onChange={(e) => set({ section: e.target.value })} /><datalist id="secs">{sections.map((s) => <option key={s} value={s} />)}</datalist></Field>
          </div>
          <Field label="Question"><textarea className="inp" value={q.text} onChange={(e) => set({ text: e.target.value })} /></Field>
          <div className="sm" style={{ fontWeight: 700 }}>Options — tap the circle for the correct one</div>
          {q.options.map((o, k) => (
            <div className="oi" key={k}>
              <input type="radio" name={'a' + q._k} checked={q.answer === k} onChange={() => set({ answer: k, aiInferred: false })} aria-label={`Option ${L[k]} is correct`} />
              <b style={{ width: 18 }}>{L[k]}</b>
              <input className="inp" value={o} onChange={(e) => set({ options: q.options.map((x, j) => (j === k ? e.target.value : x)) })} />
              {q.options.length > 2 && <button type="button" className="icon-btn" aria-label="Remove option" onClick={() => set({ options: q.options.filter((_, j) => j !== k), answer: q.answer === null ? null : q.answer === k ? null : q.answer > k ? q.answer - 1 : q.answer })}>✕</button>}
            </div>
          ))}
          {q.options.length < 6 && <button type="button" className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => set({ options: [...q.options, ''] })}><FiPlus /> Add option</button>}
          <Field label="Explanation (shown after results)"><textarea className="inp" style={{ minHeight: 60 }} value={q.explanation} onChange={(e) => set({ explanation: e.target.value })} /></Field>
          <div className="row">
            <button type="button" className="btn sm" onClick={explain} disabled={busy}>{busy ? <Spinner /> : <><FiZap /> AI explanation</>}</button>
            <div className="grow" />
            <button type="button" className="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => onMove(-1)}><FiArrowUp size={15} /></button>
            <button type="button" className="icon-btn" aria-label="Move down" disabled={i === n - 1} onClick={() => onMove(1)}><FiArrowDown size={15} /></button>
            <button type="button" className="icon-btn" aria-label="Duplicate" onClick={onDup}><FiCopy size={15} /></button>
            <button type="button" className="icon-btn" aria-label="Delete" onClick={onDelete}><FiTrash2 size={15} /></button>
          </div>
        </div>
      )}
    </div>
  );
}

function AddPanel({ section, onAdd, ai }) {
  const { flash } = useApp();
  const [mode, setMode] = useState(ai.enabled ? 'ai' : 'file');
  const [busy, setBusy] = useState('');
  const [g, setG] = useState({ topic: '', count: 10, difficulty: 'medium', language: 'en', material: '', section });
  const [text, setText] = useState('');
  const [images, setImages] = useState([]);
  const [useAi, setUseAi] = useState(false);
  const [over, setOver] = useState(false);
  const fileRef = useRef();
  useEffect(() => setG((x) => ({ ...x, section })), [section]);

  const run = async (k, fn) => { setBusy(k); try { await fn(); } catch (x) { flash(x.message, true); } finally { setBusy(''); } };
  const done = (qs, extra = '') => {
    if (!qs.length) return flash('No questions found', true);
    onAdd(qs);
    flash(`Added ${qs.length} question${qs.length > 1 ? 's' : ''}${extra}. Review them below, then Save.`);
  };
  const generate = () => run('gen', async () => done((await post('/admin/ai/questions', { ...g, images })).questions.map((q) => ({ ...q, aiInferred: true }))));
  const parse = () => run('parse', async () => { const r = await post('/admin/ai/parse', { text, section, useAi }); done(r.questions, r.usedAi ? ' (read by AI)' : '');
    if (r.questions.length && r.withAnswer < r.questions.length) flash(`${r.questions.length - r.withAnswer} have no answer yet — use "AI fill answers" or pick them.`); });
  const files = (list) => run('file', async () => {
    for (const f of list) {
      const r = await readFile(f);
      if (r.kind === 'questions') done(r.questions, ` from ${f.name}`);
      else if (r.kind === 'image') { setImages((x) => [...x, r.image].slice(0, 3)); setMode('ai'); flash('Image attached — use "Generate" to create questions from it'); }
      else { setText((t) => (t ? t + '\n\n' : '') + r.text); setMode('paste'); flash(`${f.name} read — check the text and press Extract`); }
    }
  });
  const Tab = ({ k, I, children, off }) => <button type="button" disabled={off} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}><I style={{ verticalAlign: -2 }} /> {children}</button>;
  return (
    <div className="card stack" style={{ gap: 14 }}>
      <div className="row between"><h3>Add questions</h3>
        <div className="seg"><Tab k="ai" I={FiZap}>AI</Tab><Tab k="file" I={FiUpload}>Upload</Tab><Tab k="paste" I={FiClipboard}>Paste</Tab><Tab k="manual" I={FiPlus}>Manual</Tab></div></div>

      {mode === 'ai' && (ai.enabled ? (
        <div className="stack" style={{ gap: 12 }}>
          <Field label="Topic" hint="Example: Computer networks — OSI model and TCP/IP, Bangladesh Bank AD ICT level"><input className="inp" value={g.topic} onChange={(e) => setG({ ...g, topic: e.target.value })} /></Field>
          <div className="grid3">
            <Field label="How many"><input className="inp" type="number" min={1} max={25} value={g.count} onChange={(e) => setG({ ...g, count: e.target.value })} /></Field>
            <Field label="Difficulty"><select className="inp" value={g.difficulty} onChange={(e) => setG({ ...g, difficulty: e.target.value })}>{['easy', 'medium', 'hard', 'mixed'].map((d) => <option key={d}>{d}</option>)}</select></Field>
            <Field label="Language"><select className="inp" value={g.language} onChange={(e) => setG({ ...g, language: e.target.value })}><option value="en">English</option><option value="bn">বাংলা</option></select></Field>
          </div>
          <Field label="Section name"><input className="inp" value={g.section} onChange={(e) => setG({ ...g, section: e.target.value })} /></Field>
          <Field label="Source material (optional)" hint="Paste notes or a chapter; questions will be based only on it."><textarea className="inp" value={g.material} onChange={(e) => setG({ ...g, material: e.target.value })} /></Field>
          {images.length > 0 && <div className="row">{images.map((s, i) => <div key={i} style={{ position: 'relative' }}><img src={s} alt="" style={{ height: 64, borderRadius: 10 }} /><button type="button" className="icon-btn" style={{ position: 'absolute', top: -8, right: -8, width: 24, height: 24 }} onClick={() => setImages(images.filter((_, j) => j !== i))}>✕</button></div>)}</div>}
          <div className="row"><button type="button" className="btn pri" disabled={busy === 'gen'} onClick={generate}>{busy === 'gen' ? <><Spinner /> Writing questions…</> : <><FiZap /> Generate</>}</button>
            <button type="button" className="btn ghost" onClick={() => fileRef.current.click()}>Attach image</button></div>
          <p className="xs mute">AI-written questions can contain mistakes. Answers are marked "AI answer — check" until you confirm them.</p>
        </div>
      ) : <div className="note">AI is not set up. Add <b>GROQ_API_KEY</b> in your Vercel environment variables. You can still upload, paste or type questions.</div>)}

      {mode === 'file' && (
        <div className={'drop' + (over ? ' over' : '')} onClick={() => fileRef.current.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); files([...e.dataTransfer.files]); }}>
          {busy === 'file' ? <Spinner /> : <><FiUpload size={26} /><p style={{ fontWeight: 800, marginTop: 6 }}>Drop a file or tap to choose</p><p className="sm mute">PDF · Word (.docx) · Excel (.xlsx) · CSV · text · image (photo of a question paper)</p></>}
        </div>
      )}
      <input ref={fileRef} type="file" hidden multiple accept=".pdf,.docx,.xlsx,.csv,.tsv,.txt,.md,image/*" onChange={(e) => { files([...e.target.files]); e.target.value = ''; }} />

      {mode === 'paste' && (
        <div className="stack" style={{ gap: 12 }}>
          <Field label="Paste questions" hint={'Format: "1. Question" then "A. option" lines and "Answer: B". Works with Bangla (ক খ গ ঘ) too.'}><textarea className="inp" style={{ minHeight: 180, fontFamily: 'var(--mono)', fontSize: '.85rem' }} value={text} onChange={(e) => setText(e.target.value)} placeholder={'1. What does CPU stand for?\nA. Central Processing Unit\nB. Control Program Unit\nC. Core Process Utility\nD. Computer Power Unit\nAnswer: A'} /></Field>
          {ai.enabled && <label className="check"><input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} /> Messy text? Let AI structure it</label>}
          <div className="row"><button type="button" className="btn pri" disabled={!text.trim() || busy === 'parse'} onClick={parse}>{busy === 'parse' ? <Spinner /> : 'Extract questions'}</button>{text && <button type="button" className="btn ghost" onClick={() => setText('')}>Clear</button>}</div>
        </div>
      )}
      {mode === 'manual' && <button type="button" className="btn" onClick={() => onAdd([newQ(section)], true)}><FiPlus /> Add a blank question</button>}
    </div>
  );
}

export default function Questions({ exam, onSaved }) {
  const { flash } = useApp();
  const { loading, data, error, reload } = useLoad(async () => { const [q, ai] = await Promise.all([get(`/admin/exams/${exam.id}/questions`), get('/admin/ai/status').catch(() => ({ enabled: false }))]); return { q, ai }; }, [exam.id]);
  const [items, setItems] = useState(null);
  const [open, setOpen] = useState(new Set());
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filling, setFilling] = useState(false);
  const [filter, setFilter] = useState('all');
  useEffect(() => { if (data) { setItems(data.q.items.map(wrap)); setDirty(false); } }, [data]);
  useEffect(() => { const f = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } }; addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [dirty]);
  const sections = useMemo(() => [...new Set((items || []).map((q) => q.section))], [items]);
  if (loading || !items) return <Skeleton n={3} />;
  if (error) return <ErrorBox error={error} retry={reload} />;

  const upd = (fn) => { setItems(fn); setDirty(true); };
  const missing = items.filter((q) => q.answer === null).length;
  const save = async () => {
    setSaving(true);
    try {
      const r = await put(`/admin/exams/${exam.id}/questions`, { items: items.map(({ _k, aiInferred, ...q }) => q) });
      setItems(r.items.map(wrap)); setDirty(false); onSaved(r.exam);
      flash(r.needsRegrade ? 'Saved. Students already submitted — run "Regrade" in Results.' : `Saved ${r.items.length} questions`);
    } catch (x) { flash(x.message, true); } finally { setSaving(false); }
  };
  const fill = async () => {
    const idx = items.map((q, i) => (q.answer === null && q.text && q.options.every(Boolean) ? i : -1)).filter((i) => i >= 0).slice(0, 30);
    if (!idx.length) return flash('Nothing to fill');
    setFilling(true);
    try {
      const r = await post('/admin/ai/answers', { items: idx.map((i) => ({ text: items[i].text, options: items[i].options })) });
      upd((list) => list.map((q, i) => { const p = idx.indexOf(i); const a = p >= 0 ? r.answers.find((x) => x.i === p) : null; return a && a.answer !== null ? { ...q, answer: a.answer, aiInferred: true, explanation: q.explanation || a.explanation } : q; }));
      flash('AI filled the answers. Please verify the ones marked "AI answer — check".');
    } catch (x) { flash(x.message, true); } finally { setFilling(false); }
  };
  const shown = items.map((q, i) => ({ q, i })).filter(({ q }) => filter === 'all' || (filter === 'missing' ? q.answer === null : !!q.aiInferred));
  const lastSection = items.length ? items[items.length - 1].section : 'General';
  const toggle = (k) => setOpen((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });

  return (
    <div className="stack" style={{ gap: 14 }}>
      <AddPanel section={lastSection} ai={data.ai} onAdd={(qs, openIt) => { const w = qs.map(wrap); upd((l) => [...l, ...w]); if (openIt) setOpen((s) => new Set([...s, w[0]._k])); }} />
      <div className="row between">
        <div className="row">
          <span className="pill">{items.length} questions</span>
          {missing > 0 ? <span className="pill bad"><FiAlertCircle /> {missing} without answer</span> : items.length > 0 && <span className="pill ok"><FiCheckCircle /> all answered</span>}
        </div>
        <div className="row">
          {missing > 0 && data.ai.enabled && <button className="btn sm" disabled={filling} onClick={fill}>{filling ? <Spinner /> : <><FiZap /> AI fill answers</>}</button>}
          <button className="btn sm ghost" onClick={() => setOpen(open.size ? new Set() : new Set(items.map((q) => q._k)))}>{open.size ? 'Collapse all' : 'Expand all'}</button>
        </div>
      </div>
      {items.length > 0 && <div className="tabs">{[['all', 'All'], ['missing', 'No answer'], ['ai', 'AI answers']].map(([k, n]) => <button key={k} className={'tab' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>{n}</button>)}</div>}
      {!items.length ? <Empty title="No questions yet">Generate with AI, upload a file, paste text, or add one manually above.</Empty> : shown.map(({ q, i }) => (
        <QCard key={q._k} q={q} i={i} n={items.length} sections={sections} open={open.has(q._k)} onToggle={() => toggle(q._k)}
          onChange={(nq) => upd((l) => l.map((x, j) => (j === i ? nq : x)))}
          onMove={(d) => upd((l) => { const a = l.slice(); [a[i], a[i + d]] = [a[i + d], a[i]]; return a; })}
          onDelete={() => upd((l) => l.filter((_, j) => j !== i))}
          onDup={() => upd((l) => { const a = l.slice(); a.splice(i + 1, 0, { ...l[i], _k: rid(), id: undefined }); return a; })} />
      ))}
      <div className="dock" style={{ position: 'sticky', bottom: 64 }}><div className="row between">
        <span className="sm mute">{dirty ? 'Unsaved changes' : 'All saved'}</span>
        <button className="btn pri" disabled={!dirty || saving} onClick={save}>{saving ? <Spinner /> : <><FiSave /> Save questions</>}</button>
      </div></div>
    </div>
  );
}
