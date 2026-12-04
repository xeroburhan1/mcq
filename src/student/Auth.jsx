import { useState } from 'react';
import { post } from '../lib/api.js';
import { Link, useApp, useRouter } from '../lib/app.jsx';
import { Field, Spinner } from '../ui/kit.jsx';
import Shell from './Shell.jsx';

const nextUrl = () => {
  const n = new URLSearchParams(location.search).get('next');
  return n && n.startsWith('/') && !n.startsWith('//') ? n : null;
};

export function AuthPage({ mode }) {
  const { setUser, settings } = useApp();
  const { go } = useRouter();
  const reg = mode === 'register';
  const [f, setF] = useState({ name: '', identifier: '', email: '', phone: '', password: '', batch: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = reg ? await post('/auth/register', f) : await post('/auth/login', { identifier: f.identifier, password: f.password });
      setUser(r.user);
      go(nextUrl() || (r.user.role === 'admin' ? '/admin' : '/'), { replace: true });
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  }
  return (
    <Shell>
      <div className="wrap narrow" style={{ padding: '30px 0' }}>
        <form className="card stack" onSubmit={submit} style={{ gap: 16 }}>
          <div>
            <h1 style={{ fontSize: '1.8rem' }}>{reg ? 'Create your account' : 'Welcome back'}</h1>
            <p className="mute sm" style={{ marginTop: 6 }}>{reg ? 'Takes a minute. You need an account to take an exam.' : 'Log in with your email or phone number.'}</p>
          </div>
          {err && <div className="err" role="alert">{err}</div>}
          {reg ? (
            <>
              <Field label="Full name"><input className="inp" required autoComplete="name" value={f.name} onChange={set('name')} /></Field>
              <div className="grid2">
                <Field label="Email"><input className="inp" type="email" required autoComplete="email" inputMode="email" value={f.email} onChange={set('email')} /></Field>
                <Field label="Phone" hint="Optional — you can log in with it"><input className="inp" type="tel" autoComplete="tel" inputMode="tel" value={f.phone} onChange={set('phone')} placeholder="01XXXXXXXXX" /></Field>
              </div>
              {settings.batches?.length > 0 && (
                <Field label="Your batch">
                  <select className="inp" value={f.batch} onChange={set('batch')}>
                    <option value="">Select batch…</option>
                    {settings.batches.map((b) => <option key={b}>{b}</option>)}
                  </select>
                </Field>
              )}
            </>
          ) : (
            <Field label="Email or phone"><input className="inp" required autoComplete="username" value={f.identifier} onChange={set('identifier')} /></Field>
          )}
          <Field label="Password"><input className="inp" type="password" required minLength={6} autoComplete={reg ? 'new-password' : 'current-password'} value={f.password} onChange={set('password')} /></Field>
          <button className="btn pri block" disabled={busy}>{busy ? <Spinner /> : reg ? 'Create account' : 'Log in'}</button>
          <p className="center sm mute">
            {reg ? <>Already registered? <Link to={'/login' + location.search} style={{ color: 'var(--brand)', fontWeight: 800 }}>Log in</Link></>
              : <>New here? <Link to={'/register' + location.search} style={{ color: 'var(--brand)', fontWeight: 800 }}>Create an account</Link></>}
          </p>
        </form>
      </div>
    </Shell>
  );
}
