import { useState, useRef } from 'react';
import { FiSearch, FiUserPlus, FiUpload, FiSlash, FiCheck, FiKey, FiTrash2 } from 'react-icons/fi';
import { get, post, put, del } from '../lib/api.js';
import { useApp, useLoad } from '../lib/app.jsx';
import { fmtDate } from '../lib/time.js';
import { readFile } from '../lib/extract.js';
import { Skeleton, ErrorBox, Empty, Sheet, Field, Spinner, Confirm } from '../ui/kit.jsx';

function Parse(text) { // "name, email, phone, batch" per line (or tab separated)
  return text.split('\n').map((l) => l.split(/\t|,/).map((x) => x.trim())).filter((r) => r[0] && r[1]).map(([name, email, phone, batch, password]) => ({ name, email, phone, batch, password }));
}

export default function Students() {
  const { settings, flash } = useApp();
  const [q, setQ] = useState(''), [batch, setBatch] = useState('');
  const { loading, data, error, reload } = useLoad(() => get(`/admin/students?limit=200&q=${encodeURIComponent(q)}&batch=${encodeURIComponent(batch)}`), [q, batch]);
  const [sheet, setSheet] = useState(null); // {type, s}
  const [f, setF] = useState({ name: '', email: '', phone: '', batch: '', password: '' });
  const [text, setText] = useState(''); const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false); const [res, setRes] = useState(null);
  const fileRef = useRef();
  const go = async (fn, ok) => { setBusy(true); try { await fn(); if (ok) flash(ok); reload(true); } catch (x) { flash(x.message, true); } finally { setBusy(false); } };
  const close = () => { setSheet(null); setRes(null); };
  return (
    <div className="stack">
      <div className="row">
        <div style={{ position: 'relative', flex: 1, minWidth: 180 }}><FiSearch style={{ position: 'absolute', left: 14, top: 15, color: 'var(--mute)' }} /><input className="inp" style={{ paddingLeft: 40 }} placeholder="Search name, email, phone" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="inp" style={{ width: 'auto' }} value={batch} onChange={(e) => setBatch(e.target.value)}><option value="">All batches</option>{settings.batches.map((b) => <option key={b}>{b}</option>)}</select>
        <button className="btn sm" onClick={() => setSheet({ type: 'import' })}><FiUpload /> Import</button>
        <button className="btn sm pri" onClick={() => setSheet({ type: 'add' })}><FiUserPlus /> Add</button>
      </div>
      {loading ? <Skeleton n={3} /> : error ? <ErrorBox error={error} retry={reload} /> : !data.students.length ? <Empty title="No students found" /> : (
        <>
          <p className="sm mute">{data.total} student{data.total !== 1 ? 's' : ''}</p>
          <div className="tw"><table><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Batch</th><th>Exams</th><th>Joined</th><th></th></tr></thead>
            <tbody>{data.students.map((s) => (
              <tr key={s.id}><td><b>{s.name}</b>{s.status === 'blocked' && <span className="pill bad" style={{ marginLeft: 6 }}>blocked</span>}</td><td>{s.email}</td><td>{s.phone}</td><td className="mute">{s.batch}</td><td>{s.attempts}</td><td className="mute">{fmtDate(s.createdAt)}</td>
                <td><div className="row" style={{ flexWrap: 'nowrap' }}>
                  <button className="icon-btn" aria-label="Reset password" onClick={() => { setPw(''); setSheet({ type: 'pw', s }); }}><FiKey size={14} /></button>
                  <button className="icon-btn" aria-label={s.status === 'blocked' ? 'Unblock' : 'Block'} onClick={() => go(() => put('/admin/students/' + s.id, { ...s, status: s.status === 'blocked' ? 'active' : 'blocked' }), s.status === 'blocked' ? 'Unblocked' : 'Blocked')}>{s.status === 'blocked' ? <FiCheck size={14} /> : <FiSlash size={14} />}</button>
                  <button className="icon-btn" aria-label="Delete" onClick={() => setSheet({ type: 'del', s })}><FiTrash2 size={14} /></button></div></td></tr>))}</tbody></table></div>
        </>
      )}
      {sheet?.type === 'add' && (
        <Sheet title="Add a student" onClose={close}>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); go(async () => { await post('/admin/students', f); setF({ name: '', email: '', phone: '', batch: '', password: '' }); close(); }, 'Student added'); }}>
            <Field label="Name"><input className="inp" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Email"><input className="inp" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <div className="grid2"><Field label="Phone"><input className="inp" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
              <Field label="Batch"><select className="inp" value={f.batch} onChange={(e) => setF({ ...f, batch: e.target.value })}><option value="">—</option>{settings.batches.map((b) => <option key={b}>{b}</option>)}</select></Field></div>
            <Field label="Password" hint="Min 6 characters. Share it with the student."><input className="inp" required minLength={6} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
            <button className="btn pri" disabled={busy}>{busy ? <Spinner /> : 'Add student'}</button>
          </form>
        </Sheet>
      )}
      {sheet?.type === 'import' && (
        <Sheet title="Import students" onClose={close}>
          <div className="stack">
            <p className="sm mute">One student per line: <b>name, email, phone, batch, password</b> (phone, batch and password are optional if you set a default password below). You can also load a CSV or Excel file.</p>
            <textarea className="inp" style={{ minHeight: 150, fontFamily: 'var(--mono)', fontSize: '.82rem' }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Rahim Uddin, rahim@mail.com, 01711111111, Batch 9" />
            <div className="row"><button className="btn sm ghost" onClick={() => fileRef.current.click()}>Load file…</button>
              <input ref={fileRef} type="file" hidden accept=".csv,.txt,.xlsx" onChange={async (e) => { const fl = e.target.files[0]; if (!fl) return; try { const r = await readFile(fl); setText(r.kind === 'text' ? r.text.replace(/ \| /g, ', ') : ''); } catch (x) { flash(x.message, true); } e.target.value = ''; }} /></div>
            <Field label="Default password" hint="Used when a line has no password."><input className="inp" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
            {res && <div className={res.errors.length ? 'note' : 'okmsg'}>Created {res.created}. {res.errors.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{res.errors.slice(0, 6).map((x) => <li key={x.row}>Line {x.row}: {x.error}</li>)}</ul>}</div>}
            <button className="btn pri" disabled={busy || !Parse(text).length} onClick={() => go(async () => setRes(await post('/admin/students/import', { rows: Parse(text), defaultPassword: pw })))}>{busy ? <Spinner /> : `Import ${Parse(text).length} students`}</button>
          </div>
        </Sheet>
      )}
      {sheet?.type === 'pw' && (
        <Sheet title={`New password for ${sheet.s.name}`} onClose={close}>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); go(async () => { await put('/admin/students/' + sheet.s.id, { ...sheet.s, password: pw }); close(); }, 'Password reset'); }}>
            <Field label="New password" hint="They will be signed out everywhere."><input className="inp" required minLength={6} value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
            <button className="btn pri" disabled={busy}>{busy ? <Spinner /> : 'Reset password'}</button>
          </form>
        </Sheet>
      )}
      {sheet?.type === 'del' && <Confirm danger busy={busy} title="Delete student?" ok="Delete" text={`${sheet.s.name} and all of their exam attempts will be removed.`} onNo={close} onYes={() => go(async () => { await del('/admin/students/' + sheet.s.id); close(); }, 'Student deleted')} />}
    </div>
  );
}
