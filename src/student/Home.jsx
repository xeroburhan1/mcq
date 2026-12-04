import { useState, useEffect } from 'react';
import { FiClock, FiCalendar, FiHelpCircle, FiArrowRight, FiCheckCircle } from 'react-icons/fi';
import { get } from '../lib/api.js';
import { Link, useApp, useLoad, useTick } from '../lib/app.jsx';
import { fmtDay, fmtRange, fmtDuration, fmtDateTime, countdown, num } from '../lib/time.js';
import { Skeleton, ErrorBox, Empty, PhaseTag } from '../ui/kit.jsx';
import Shell from './Shell.jsx';

function cta(e, now) {
  const my = e.my || { status: 'none' };
  if (e.phase === 'live') {
    if (my.status === 'in_progress') return { label: 'Resume exam', pri: true };
    if (my.status === 'submitted') return { label: 'View submission', note: `Result at ${fmtDateTime(e.releaseAt || e.endAt)}` };
    return { label: 'Start exam', pri: true };
  }
  if (e.phase === 'upcoming') return { label: 'View details' };
  if (e.resultsOpen) return { label: my.status === 'submitted' ? 'View my result' : 'Leaderboard', pri: my.status === 'submitted' };
  if (my.status === 'none') return { label: 'Details', note: 'Exam closed' };
  return { label: 'View submission', note: e.releaseAt ? `Result at ${fmtDateTime(e.releaseAt)}` : 'Result will be announced' };
}
const target = (e) => {
  const my = e.my || {};
  if (e.phase === 'ended' && e.resultsOpen) return `/e/${e.slug}/result`;
  if (my.status === 'submitted') return `/e/${e.slug}/done`;
  if (my.status === 'in_progress') return `/e/${e.slug}/run`;
  return `/e/${e.slug}`;
};

function ExamCard({ e, now }) {
  const c = cta(e, now);
  const left = e.phase === 'live' ? Date.parse(e.endAt) - now : e.phase === 'upcoming' ? Date.parse(e.startAt) - now : 0;
  return (
    <Link to={target(e)} className="card ex stack flat" style={{ gap: 12, paddingLeft: 24 }}>
      <i className={'stripe'} />
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <div className="grow">
          <div className="brand">{e.program || e.brand}</div>
          <h3>{e.title}</h3>
        </div>
        <PhaseTag phase={e.phase} resultsOpen={e.resultsOpen} />
      </div>
      <div className="facts">
        <span><FiCalendar /> {fmtDay(e.startAt)}</span>
        <span><FiClock /> {fmtRange(e.startAt, e.endAt)}</span>
        <span><FiClock /> {fmtDuration(e.durationMin)}</span>
        <span><FiHelpCircle /> {e.questionCount} Qs · +{num(e.correctMark)} / −{num(e.wrongMark)}</span>
      </div>
      <div className="row between">
        <div className="sm">
          {e.phase === 'live' && <>Closes in <span className="timer-chip">{countdown(left)}</span></>}
          {e.phase === 'upcoming' && <>Starts in <span className="timer-chip">{countdown(left)}</span></>}
          {e.phase === 'ended' && e.my?.status === 'submitted' && e.resultsOpen && <span className="pill ok"><FiCheckCircle /> You scored {num(e.my.score)} / {num(e.maxScore)}</span>}
          {c.note && <span className="mute">{c.note}</span>}
        </div>
        <span className={'btn sm ' + (c.pri ? 'pri' : '')}>{c.label} <FiArrowRight /></span>
      </div>
    </Link>
  );
}

export default function Home() {
  const { user, settings, syncClock, now } = useApp();
  const { loading, data, error, reload } = useLoad(async () => { const r = await get('/exams'); syncClock(r.serverNow); return r; }, [user?.id]);
  const [tab, setTab] = useState(null);
  useTick(1000);
  useEffect(() => { const i = setInterval(() => reload(true), 30000); return () => clearInterval(i); }, [reload]);

  const exams = data?.exams || [];
  const groups = {
    live: exams.filter((e) => e.phase === 'live'),
    upcoming: exams.filter((e) => e.phase === 'upcoming'),
    past: exams.filter((e) => e.phase === 'ended').reverse(),
  };
  const active = tab || (groups.live.length ? 'live' : groups.upcoming.length ? 'upcoming' : 'past');
  const T = [['live', 'Ongoing'], ['upcoming', 'Upcoming'], ['past', 'Previous']];

  return (
    <Shell>
      <section className="hero">
        <span className="pill" style={{ marginBottom: 12 }}>{settings.brand}</span>
        <h1>{user ? `Hi ${user.name.split(' ')[0]}, ready for a mock?` : 'Practice like it is the real exam.'}</h1>
        <p>{settings.tagline || 'Timed MCQ tests with negative marking, live results and a leaderboard.'}</p>
        {!user && <div className="row" style={{ marginTop: 18 }}><Link to="/register" className="btn pri">Create free account</Link><Link to="/login" className="btn">Log in</Link></div>}
      </section>
      <div className="tabs" role="tablist" style={{ marginTop: 18 }}>
        {T.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={active === k} className={'tab' + (active === k ? ' on' : '')} onClick={() => setTab(k)}>
            {label}<b>{groups[k].length}</b>
          </button>
        ))}
      </div>
      {loading ? <div style={{ marginTop: 14 }}><Skeleton n={2} /></div>
        : error ? <div style={{ marginTop: 14 }}><ErrorBox error={error} retry={reload} /></div>
        : groups[active].length === 0 ? (
          <Empty title={active === 'live' ? 'No exam is running right now' : active === 'upcoming' ? 'Nothing scheduled yet' : 'No previous exams'}>
            {active !== 'upcoming' && groups.upcoming.length > 0 ? 'Check the Upcoming tab for the next one.' : 'New mock tests will appear here.'}
          </Empty>
        ) : (
          <div className="exams">{groups[active].map((e) => <ExamCard key={e.id} e={e} now={now()} />)}</div>
        )}
    </Shell>
  );
}
