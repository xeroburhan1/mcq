import { useState } from 'react';
import { get, put, post, del } from '../lib/api.js';
import { useApp, useLoad } from '../lib/app.jsx';
import { Skeleton, ErrorBox, Field, Spinner } from '../ui/kit.jsx';

export default function SettingsPage() {
  const { flash, user, refresh } = useApp();
  const { loading, data, error, reload } = useLoad(async () => { const [s, a] = await Promise.all([get('/admin/settings'), get('/admin/admins')]); return { ...s, admins: a.admins }; }, []);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState('');
  const [na, setNa] = useState({ name: '', email: '', password: '' });
  const [pw, setPw] = useState({ current: '', next: '' });
  if (loading) return <Skeleton n={3} />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  const s = f || { ...data.settings, batches: data.settings.batches.join('\n'), defaultInstructions: data.settings.defaultInstructions.join('\n') };
  const set = (k) => (e) => setF({ ...s, [k]: e.target.value });
  const run = (k, fn, ok) => async (e) => { e?.preventDefault(); setBusy(k); try { await fn(); flash(ok); } catch (x) { flash(x.message, true); } finally { setBusy(''); } };
  const dot = (ok) => <span className={'pill ' + (ok ? 'ok' : 'mute')}>{ok ? 'Connected' : 'Not set'}</span>;
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="card stack"><h3>Integrations</h3>
        <div className="row between"><span>AI (Groq) — <span className="mute sm">GROQ_API_KEY</span></span>{dot(data.env.ai)}</div>
        <div className="row between"><span>Google Sheets export — <span className="mute sm">GOOGLE_SERVICE_ACCOUNT_JSON</span></span>{dot(data.env.sheets)}</div>
        <div className="row between"><span>Database</span><span className="pill">{data.env.database}</span></div>
        <p className="xs mute">Secrets live in Vercel → Project → Settings → Environment Variables. They are never stored in the app database or sent to the browser.</p>
      </div>
      <form className="card stack" onSubmit={run('s', async () => { await put('/admin/settings', s); setF(null); reload(true); refresh(); }, 'Settings saved')}>
        <h3>Portal</h3>
        <div className="grid2"><Field label="Brand name"><input className="inp" required value={s.brand} onChange={set('brand')} /></Field><Field label="Tagline"><input className="inp" value={s.tagline} onChange={set('tagline')} /></Field></div>
        <Field label="Batches" hint="One per line. Students pick one when they register; exams can be limited to batches."><textarea className="inp" value={s.batches} onChange={set('batches')} /></Field>
        <Field label="Default instructions" hint="One per line. Used by exams that have none of their own."><textarea className="inp" value={s.defaultInstructions} onChange={set('defaultInstructions')} /></Field>
        <div className="grid2"><Field label="Support contact" hint="Shown in the footer"><input className="inp" value={s.supportContact} onChange={set('supportContact')} /></Field>
          <Field label="Share Google Sheets with" hint="Your Google email — exports are shared with it automatically"><input className="inp" type="email" value={s.sheetsShareEmail} onChange={set('sheetsShareEmail')} /></Field></div>
        <div className="grid2"><Field label="AI text model" hint="Leave empty for default"><input className="inp" value={s.aiModel} onChange={set('aiModel')} placeholder="llama-3.3-70b-versatile" /></Field>
          <Field label="AI vision model" hint="Used for images"><input className="inp" value={s.aiVisionModel} onChange={set('aiVisionModel')} placeholder="meta-llama/llama-4-scout-17b-16e-instruct" /></Field></div>
        <button className="btn pri" style={{ alignSelf: 'flex-start' }} disabled={busy === 's'}>{busy === 's' ? <Spinner /> : 'Save settings'}</button>
      </form>
      <div className="card stack"><h3>Admins</h3>
        {data.admins.map((a) => <div key={a.id} className="row between"><span><b>{a.name}</b> <span className="mute sm">{a.email}</span></span>{a.id !== user.id && <button className="btn sm danger" onClick={run('d', async () => { await del('/admin/admins/' + a.id); reload(true); }, 'Admin removed')}>Remove</button>}</div>)}
        <form className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }} onSubmit={run('a', async () => { await post('/admin/admins', na); setNa({ name: '', email: '', password: '' }); reload(true); }, 'Admin added')}>
          <div className="grid3"><Field label="Name"><input className="inp" required value={na.name} onChange={(e) => setNa({ ...na, name: e.target.value })} /></Field><Field label="Email"><input className="inp" type="email" required value={na.email} onChange={(e) => setNa({ ...na, email: e.target.value })} /></Field><Field label="Password (8+)"><input className="inp" required minLength={8} value={na.password} onChange={(e) => setNa({ ...na, password: e.target.value })} /></Field></div>
          <button className="btn sm" style={{ alignSelf: 'flex-start' }} disabled={busy === 'a'}>Add admin</button>
        </form>
      </div>
      <form className="card stack" onSubmit={run('p', async () => { await post('/auth/password', pw); setPw({ current: '', next: '' }); }, 'Password changed')}>
        <h3>My password</h3>
        <div className="grid2"><Field label="Current"><input className="inp" type="password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field><Field label="New"><input className="inp" type="password" required minLength={6} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field></div>
        <button className="btn sm" style={{ alignSelf: 'flex-start' }} disabled={busy === 'p'}>Change password</button>
      </form>
    </div>
  );
}
