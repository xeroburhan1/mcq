import { useEffect } from 'react';
import { FiCheck, FiSun, FiMoon, FiAlertTriangle } from 'react-icons/fi';
import { useApp } from '../lib/app.jsx';

export const Logo = ({ sub }) => {
  const { settings } = useApp();
  const parts = settings.brand.split(' ');
  return (
    <span className="logo">
      <i><FiCheck size={18} strokeWidth={3.5} /></i>
      <span>{parts.slice(0, 1).join(' ')} <span style={{ color: 'var(--brand)' }}>{parts.slice(1).join(' ')}</span>{sub && <small>{sub}</small>}</span>
    </span>
  );
};

export const Spinner = () => <span className="spin" aria-label="Loading" />;
export const Skeleton = ({ n = 3 }) => <div className="stack">{Array.from({ length: n }, (_, i) => <div key={i} className="skel" />)}</div>;
export const Empty = ({ title, children }) => <div className="empty"><b>{title}</b>{children}</div>;
export const ErrorBox = ({ error, retry }) => (
  <div className="card center stack" style={{ alignItems: 'center' }}>
    <FiAlertTriangle size={28} color="var(--coral)" />
    <b>{error?.message || 'Something went wrong'}</b>
    {retry && <button className="btn sm" onClick={() => retry()}>Try again</button>}
  </div>
);

export const ThemeBtn = () => {
  const { theme, setTheme } = useApp();
  const dark = theme === 'dark' || (!theme && matchMedia('(prefers-color-scheme: dark)').matches);
  return (
    <button className="icon-btn" aria-label="Toggle dark mode" onClick={() => setTheme(dark ? 'light' : 'dark')}>
      {dark ? <FiSun size={17} /> : <FiMoon size={17} />}
    </button>
  );
};

export function Sheet({ title, onClose, children }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [onClose]);
  return (
    <div className="sheet-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="row between" style={{ marginBottom: 14 }}>
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ title, text, ok = 'Confirm', danger, onYes, onNo, busy }) {
  return (
    <Sheet title={title} onClose={onNo}>
      <p className="mute" style={{ marginBottom: 18 }}>{text}</p>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn ghost" onClick={onNo}>Cancel</button>
        <button className={'btn ' + (danger ? 'danger' : 'pri')} disabled={busy} onClick={onYes}>{busy ? <Spinner /> : ok}</button>
      </div>
    </Sheet>
  );
}

export const Field = ({ label, hint, children }) => (
  <label className="f">{label}{children}{hint && <small>{hint}</small>}</label>
);

export const PhaseTag = ({ phase, resultsOpen }) => {
  if (phase === 'live') return <span className="pill live">LIVE NOW</span>;
  if (phase === 'upcoming') return <span className="pill">Upcoming</span>;
  return resultsOpen ? <span className="pill ok">Result out</span> : <span className="pill warn">Result pending</span>;
};

// The header block used on every exam (matches the format the batch uses)
export function ExamHeader({ exam, compact }) {
  const sections = exam.sections || [];
  return (
    <div className="hdr">
      <div className="k">{exam.brand}{exam.program ? ` | ${exam.program}` : ''}</div>
      <h1>{exam.title}</h1>
      <div className="meta">
        <span>Total Questions: <em>{exam.questionCount}</em>{sections.length > 1 && sections.map((s) => <span key={s.name}> | {s.name}: <em>{s.count}</em></span>)}</span>
      </div>
      <div className="marks">
        <span className="p">Correct: +{exam.correctMark}</span>
        <span className="n">Wrong: −{exam.wrongMark}</span>
        <span>Skipped: {exam.skipMark}</span>
      </div>
      {!compact && exam.instructions?.map((t, i) => <p key={i} style={{ marginTop: i ? 4 : 14, opacity: .85, fontSize: '.9rem' }}>{t}</p>)}
    </div>
  );
}
