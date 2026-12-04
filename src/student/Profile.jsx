import { useState } from 'react';
import { get, post } from '../lib/api.js';
import { Link, useApp, useLoad, useRouter } from '../lib/app.jsx';
import { fmtDate, num } from '../lib/time.js';
import { Field, Skeleton, Spinner, Empty } from '../ui/kit.jsx';
import Shell from './Shell.jsx';

export default function Profile() {
  const { user, setUser, settings, flash } = useApp();
  const { go } = useRouter();
  const { loading, data } = useLoad(() => (user ? get('/me/attempts') : Promise.resolve(null)), [user?.id]);
  const [f, setF] = useState({ name: user?.name || '', batch: user?.batch || '' });
  const [pw, setPw] = useState({ current: '', next: '' });
  const [busy, setBusy] = useState('');
  if (!user) { go('/login?next=/me', { replace: true }); return null; }
  const run = (k, fn) => async (e) => { e.preventDefault(); setBusy(k); try { await fn(); } catch (x) { flash(x.message, true); } finally { setBusy(''); } };
  return (
    <Shell>
      <div className="stack" style={{ paddingTop: 20, gap: 16 }}>
        <h1 style={{ fontSize: '1.7rem' }}>My profile</h1>
        <div className="card stack">
          <h3>My exams</h3>
          {loading ? <Skeleton n={1} /> : !data?.attempts.length ? <Empty title="No exams yet">Your attempts will show up here.</Empty> : data.attempts.map((a) => (
            <Link key={a.exam.id} to={a.result || a.exam.resultsOpen ? `/e/${a.exam.slug}/result` : `/e/${a.exam.slug}/done`} className="row between" style={{ padding: '10px 0', borderTop: '1px solid var(--line)' }}>
              <div style={{ minWidth: 0 }}><b>{a.exam.title}</b><div className="xs mute">{fmtDate(a.exam.startAt)}</div></div>
              {a.result ? <span className="pill ok">{num(a.result.score)}/{num(a.result.maxScore)} · #{a.result.rank}</span> : <span className="pill warn">Result pending</span>}
            </Link>
          ))}
        </div>
        <form className="card stack" onSubmit={run('p', async () => { const r = await post('/auth/profile', f); setUser(r.user); flash('Profile updated'); })}>
          <h3>Details</h3>
          <div className="grid2">
            <Field label="Name"><input className="inp" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Batch">
              <select className="inp" value={f.batch} onChange={(e) => setF({ ...f, batch: e.target.value })}>
                <option value="">—</option>{settings.batches.map((b) => <option key={b}>{b}</option>)}
              </select>
            </Field>
          </div>
          <p className="xs mute">{user.email}{user.phone ? ` · ${user.phone}` : ''}</p>
          <button className="btn pri" disabled={busy === 'p'}>{busy === 'p' ? <Spinner /> : 'Save'}</button>
        </form>
        <form className="card stack" onSubmit={run('w', async () => { await post('/auth/password', pw); setPw({ current: '', next: '' }); flash('Password changed'); })}>
          <h3>Change password</h3>
          <div className="grid2">
            <Field label="Current password"><input className="inp" type="password" required autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
            <Field label="New password"><input className="inp" type="password" required minLength={6} autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
          </div>
          <button className="btn" disabled={busy === 'w'}>{busy === 'w' ? <Spinner /> : 'Update password'}</button>
        </form>
      </div>
    </Shell>
  );
}
