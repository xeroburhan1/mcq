import { FiUser, FiLogOut, FiLayers } from 'react-icons/fi';
import { Link, useApp } from '../lib/app.jsx';
import { Logo, ThemeBtn } from '../ui/kit.jsx';

export default function Shell({ children, wide }) {
  const { user, logout, settings } = useApp();
  return (
    <>
      <header className="top">
        <div className="wrap in">
          <Link to="/"><Logo sub="Mock Test Portal" /></Link>
          <nav className="nav">
            {user?.role === 'admin' && <Link to="/admin" className="hide-sm"><FiLayers style={{ verticalAlign: -2 }} /> Admin</Link>}
            {user ? (
              <>
                <Link to="/me" aria-label="My profile"><FiUser style={{ verticalAlign: -2 }} /> <span>{user.name.split(' ')[0]}</span></Link>
                <button onClick={logout} aria-label="Log out"><FiLogOut /></button>
              </>
            ) : (
              <Link to="/login" className="on">Log in</Link>
            )}
            <ThemeBtn />
          </nav>
        </div>
      </header>
      <main className={'wrap' + (wide ? '' : '')} style={{ paddingBottom: 60 }}>{children}</main>
      <footer className="wrap center mute xs" style={{ padding: '10px 16px 40px' }}>
        © {new Date().getFullYear()} {settings.brand}{settings.supportContact ? ` · Help: ${settings.supportContact}` : ''}
      </footer>
    </>
  );
}
