import { lazy, Suspense } from 'react';
import { FiHome, FiFileText, FiUsers, FiSettings, FiLogOut, FiExternalLink } from 'react-icons/fi';
import { post } from '../lib/api.js';
import { Link, useApp, useRouter, match } from '../lib/app.jsx';
import { Logo, ThemeBtn, Spinner, Field } from '../ui/kit.jsx';
import { useState } from 'react';
import Dashboard from './Dashboard.jsx';
import { ExamList } from './Exams.jsx';
import ExamEditor from './ExamEditor.jsx';
import Students from './Students.jsx';
import SettingsPage from './SettingsPage.jsx';

const NAV = [['/admin', 'Home', FiHome], ['/admin/exams', 'Exams', FiFileText], ['/admin/students', 'Students', FiUsers], ['/admin/settings', 'Settings', FiSettings]];

function AdminLogin() {
  const { setUser } = useApp();
  const [f, setF] = useState({ identifier: '', password: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  return (
    <div className="wrap narrow" style={{ padding: '60px 16px' }}>
      <form className="card stack" style={{ gap: 16 }} onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr('');
        try { setUser((await post('/auth/login', { ...f, adminOnly: true })).user); } catch (x) { setErr(x.message); } finally { setBusy(false); }
      }}>
        <Logo sub="Admin panel" />
        <h1 style={{ fontSize: '1.6rem' }}>Admin sign in</h1>
        {err && <div className="err">{err}</div>}
        <Field label="Email"><input className="inp" required autoComplete="username" value={f.identifier} onChange={(e) => setF({ ...f, identifier: e.target.value })} /></Field>
        <Field label="Password"><input className="inp" type="password" required autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        <button className="btn pri block" disabled={busy}>{busy ? <Spinner /> : 'Sign in'}</button>
        <Link to="/" className="center sm mute">← Student site</Link>
      </form>
    </div>
  );
}

export default function Admin() {
  const { user, logout } = useApp();
  const { path } = useRouter();
  if (!user || user.role !== 'admin') {
    if (user) return <div className="wrap narrow" style={{ padding: 60 }}><div className="card center stack"><h2>Admins only</h2><p className="mute">You are signed in as a student.</p><button className="btn" onClick={logout}>Sign out</button></div></div>;
    return <AdminLogin />;
  }
  let p, page, title = 'Dashboard';
  if (path === '/admin') page = <Dashboard />;
  else if (path === '/admin/exams') { page = <ExamList />; title = 'Exams'; }
  else if (path === '/admin/exams/new') { page = <ExamEditor id="new" />; title = 'New exam'; }
  else if ((p = match('/admin/exams/:id', path))) { page = <ExamEditor key={p.id} id={p.id} />; title = 'Exam'; }
  else if (path === '/admin/students') { page = <Students />; title = 'Students'; }
  else if (path === '/admin/settings') { page = <SettingsPage />; title = 'Settings'; }
  else page = <div className="empty"><b>Not found</b></div>;
  const on = (to) => (to === '/admin' ? path === to : path.startsWith(to));
  return (
    <div className="ash">
      <aside className="aside">
        <div style={{ padding: '4px 8px 16px' }}><Logo sub="Admin panel" /></div>
        {NAV.map(([to, label, I]) => <Link key={to} to={to} className={'nl' + (on(to) ? ' on' : '')}><I size={18} /> {label}</Link>)}
        <div className="grow" />
        <Link to="/" className="nl"><FiExternalLink size={18} /> Student site</Link>
        <button className="nl" style={{ border: 0, background: 'none', cursor: 'pointer', color: 'inherit', font: 'inherit', textAlign: 'left' }} onClick={logout}><FiLogOut size={18} /> Sign out</button>
        <div className="row between" style={{ padding: '8px 8px 0' }}><span className="xs mute" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.email}</span><ThemeBtn /></div>
      </aside>
      <div className="amain">
        <div className="abar"><h2 className="grow">{title}</h2><Link to="/" className="icon-btn aside-hide" aria-label="Student site"><FiExternalLink size={16} /></Link><ThemeBtn /><button className="icon-btn" onClick={logout} aria-label="Sign out"><FiLogOut size={16} /></button></div>
        <div className="abody">{page}</div>
      </div>
      <nav className="bnav">
        {NAV.map(([to, label, I]) => <Link key={to} to={to} className={on(to) ? 'on' : ''}><I />{label}</Link>)}
      </nav>
    </div>
  );
}
