import { useState, useEffect } from 'react';
import { FiSave, FiEye, FiEyeOff, FiCopy, FiExternalLink, FiCheck } from 'react-icons/fi';
import { get, post, put } from '../lib/api.js';
import { Link, useApp, useLoad, useRouter } from '../lib/app.jsx';
import { toLocalInput, fromLocalInput, fmtDateTime } from '../lib/time.js';
import { Field, Skeleton, ErrorBox, Spinner, ExamHeader, Confirm } from '../ui/kit.jsx';
import { StatusTag } from './Exams.jsx';
import Questions from './Questions.jsx';
import Results from './Results.jsx';

const nextHour = (h = 0) => { const d = new Date(); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1 + h); return d.toISOString(); };
const blank = () => ({
  title: '', program: '', description: '', instructions: [], startAt: nextHour(), endAt: nextHour(2), durationMin: 60,
  correctMark: 1, wrongMark: 0.25, skipMark: 0, resultMode: 'at_end', resultAt: null, shuffleQuestions: true, shuffleOptions: false, audience: [],
});

function Details({ exam, onSaved }) {
  const { settings, flash } = useApp();
  const { go } = useRouter();
  const isNew = !exam.id;
  const [f, setF] = useState(() => ({ ...exam, instructionsText: (exam.instructions || []).join('\n') }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const dt = (k) => (e) => setF({ ...f, [k]: fromLocalInput(e.target.value) });
  const window_ = (Date.parse(f.endAt) - Date.parse(f.startAt)) / 60000;
  const tooLong = f.durationMin > window_ && window_ > 0;

  async function save(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    const body = { ...f, instructions: f.instructionsText.split('\n').map((x) => x.trim()).filter(Boolean) };
    try {
      const r = isNew ? await post('/admin/exams', body) : await put('/admin/exams/' + exam.id, body);
      flash(r.needsRegrade ? 'Saved. Marks changed — run "Regrade" in Results to update scores.' : 'Saved');
      if (isNew) go('/admin/exams/' + r.exam.id + '?tab=questions', { replace: true }); else onSaved(r.exam);
    } catch (x) { setErr(x.message); window.scrollTo({ top: 0, behavior: 'smooth' }); } finally { setBusy(false); }
  }
  const pv = { ...f, brand: settings.brand, questionCount: exam.questionCount || 100, sections: exam.sections || [], instructions: f.instructionsText.split('\n').filter(Boolean) };
  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={save}>
      {err && <div className="err" role="alert">{err}</div>}
      <div className="card stack">
        <h3>Basic info</h3>
        <Field label="Exam title" hint="Example: Mock Test-03"><input className="inp" required maxLength={120} value={f.title} onChange={set('title')} /></Field>
        <Field label="Program / batch line" hint="Shown under the brand. Example: Bangladesh Bank AD ICT Special Batch"><input className="inp" value={f.program} onChange={set('program')} /></Field>
        <Field label="Description (optional)"><textarea className="inp" value={f.description} onChange={set('description')} /></Field>
        <Field label="Instructions" hint="One per line. Leave empty to use the defaults from Settings."><textarea className="inp" value={f.instructionsText} onChange={set('instructionsText')} placeholder={settings.defaultInstructions?.join('\n')} /></Field>
      </div>
      <div className="card stack">
        <h3>Schedule</h3>
        <div className="grid2">
          <Field label="Opens (Dhaka time)"><input className="inp" type="datetime-local" required value={toLocalInput(f.startAt)} onChange={dt('startAt')} /></Field>
          <Field label="Closes (Dhaka time)"><input className="inp" type="datetime-local" required value={toLocalInput(f.endAt)} onChange={dt('endAt')} /></Field>
        </div>
        <Field label="Duration per student (minutes)" hint="Timer starts when the student presses Start."><input className="inp" type="number" min={1} max={600} required value={f.durationMin} onChange={set('durationMin')} /></Field>
        {tooLong && <div className="note">The window is only {Math.round(window_)} minutes, so late starters will get less than {f.durationMin} minutes.</div>}
        {window_ <= 0 && <div className="err">Close time must be after open time.</div>}
      </div>
      <div className="card stack">
        <h3>Marking</h3>
        <div className="grid3">
          <Field label="Correct (+)"><input className="inp" type="number" step="0.01" min={0} value={f.correctMark} onChange={set('correctMark')} /></Field>
          <Field label="Wrong (−)" hint="Negative marking"><input className="inp" type="number" step="0.01" min={0} value={f.wrongMark} onChange={set('wrongMark')} /></Field>
          <Field label="Skipped"><input className="inp" type="number" step="0.01" value={f.skipMark} onChange={set('skipMark')} /></Field>
        </div>
      </div>
      <div className="card stack">
        <h3>Result publishing</h3>
        <div className="seg" role="tablist">
          {[['at_end', 'When exam closes'], ['custom', 'Custom time'], ['manual', 'I will release it']].map(([k, n]) => <button type="button" key={k} className={f.resultMode === k ? 'on' : ''} onClick={() => setF({ ...f, resultMode: k, resultAt: k === 'custom' ? f.resultAt || f.endAt : null })}>{n}</button>)}
        </div>
        {f.resultMode === 'custom' && <Field label="Result time (Dhaka)" hint="Must be at or after the closing time."><input className="inp" type="datetime-local" required value={toLocalInput(f.resultAt)} onChange={dt('resultAt')} /></Field>}
        <p className="sm mute">{f.resultMode === 'at_end' ? `Students see marks and the leaderboard at ${fmtDateTime(f.endAt)}.` : f.resultMode === 'custom' && f.resultAt ? `Students see marks at ${fmtDateTime(f.resultAt)}.` : 'Results stay hidden until you press Release in the Results tab.'}</p>
        <p className="xs mute">Until then students only get an overview (answered / left). Scores are never sent to their browser early.</p>
      </div>
      <div className="card stack">
        <h3>Options</h3>
        <label className="check"><input type="checkbox" checked={f.shuffleQuestions} onChange={set('shuffleQuestions')} /> Shuffle question order for each student</label>
        <label className="check"><input type="checkbox" checked={f.shuffleOptions} onChange={set('shuffleOptions')} /> Shuffle answer options</label>
        {settings.batches.length > 0 && (
          <div><div className="sm" style={{ fontWeight: 700, marginBottom: 6 }}>Visible to batches <span className="mute" style={{ fontWeight: 500 }}>(none selected = everyone)</span></div>
            <div className="row">{settings.batches.map((b) => (
              <label key={b} className="check"><input type="checkbox" checked={f.audience.includes(b)} onChange={(e) => setF({ ...f, audience: e.target.checked ? [...f.audience, b] : f.audience.filter((x) => x !== b) })} /> {b}</label>
            ))}</div></div>
        )}
      </div>
      <div><div className="sm mute" style={{ marginBottom: 8, fontWeight: 700 }}>Student preview</div><ExamHeader exam={pv} /></div>
      <div className="dock" style={{ position: 'sticky', bottom: 64 }}><div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn pri" disabled={busy || window_ <= 0}>{busy ? <Spinner /> : <><FiSave /> {isNew ? 'Create & add questions' : 'Save changes'}</>}</button></div></div>
    </form>
  );
}

export default function ExamEditor({ id }) {
  const { flash, settings } = useApp();
  const { go } = useRouter();
  const [tab, setTab] = useState(() => new URLSearchParams(location.search).get('tab') || 'details');
  const { loading, data, error, reload } = useLoad(() => (id === 'new' ? Promise.resolve({ exam: blank() }) : get('/admin/exams/' + id)), [id]);
  const [exam, setExam] = useState(null);
  const [busy, setBusy] = useState('');
  const [problems, setProblems] = useState(null);
  useEffect(() => { if (data) setExam(data.exam); }, [data]);
  const pick = (t) => { setTab(t); history.replaceState(null, '', location.pathname + (t === 'details' ? '' : '?tab=' + t)); };

  if (loading || !exam) return <Skeleton n={3} />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (id === 'new') return <Details exam={exam} onSaved={() => {}} />;

  const toggle = async () => {
    setBusy('pub'); setProblems(null);
    try { const r = await post(`/admin/exams/${exam.id}/publish`, { publish: exam.status !== 'published' }); setExam(r.exam); flash(r.exam.status === 'published' ? 'Published — students can see it now' : 'Moved back to draft'); }
    catch (x) { if (x.data?.problems) setProblems(x.data.problems); else flash(x.message, true); } finally { setBusy(''); }
  };
  const url = `${location.origin}/e/${exam.slug}`;
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="card stack" style={{ gap: 10 }}>
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <div className="grow"><div className="xs mute">{exam.program}</div><h2>{exam.title}</h2></div><StatusTag e={exam} />
        </div>
        <div className="row">
          <button className={'btn sm ' + (exam.status === 'published' ? '' : 'pri')} disabled={busy === 'pub'} onClick={toggle}>{busy === 'pub' ? <Spinner /> : exam.status === 'published' ? <><FiEyeOff /> Unpublish</> : <><FiEye /> Publish</>}</button>
          {exam.status === 'published' && <>
            <button className="btn sm ghost" onClick={() => { navigator.clipboard?.writeText(url); flash('Link copied'); }}><FiCopy /> Copy link</button>
            <a className="btn sm ghost" href={url} target="_blank" rel="noreferrer"><FiExternalLink /> Open</a></>}
        </div>
        {problems && <div className="err"><b>Fix before publishing:</b><ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{problems.slice(0, 5).map((p) => <li key={p}>{p}</li>)}</ul><button className="btn sm" style={{ marginTop: 8 }} onClick={() => pick('questions')}>Go to questions</button></div>}
      </div>
      <div className="tabs">{[['details', 'Details'], ['questions', `Questions (${exam.questionCount})`], ['results', `Results (${exam.submitted})`]].map(([k, n]) => <button key={k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => pick(k)}>{n}</button>)}</div>
      {tab === 'details' && <Details key={exam.updatedAt} exam={exam} onSaved={setExam} />}
      {tab === 'questions' && <Questions exam={exam} onSaved={setExam} />}
      {tab === 'results' && <Results exam={exam} onChanged={setExam} />}
    </div>
  );
}
