import { useState, useEffect } from 'react';
import { FiClock, FiPlay, FiLock, FiCheckCircle } from 'react-icons/fi';
import { get, post } from '../lib/api.js';
import { Link, useApp, useLoad, useRouter, useTick } from '../lib/app.jsx';
import { fmtRange, fmtDay, fmtDuration, fmtDateTime, countdown } from '../lib/time.js';
import { ExamHeader, Skeleton, ErrorBox, Confirm, Spinner } from '../ui/kit.jsx';
import Shell from './Shell.jsx';

export function useExam(slug) {
  const { syncClock, user } = useApp();
  return useLoad(async () => { const r = await get('/exams/' + slug); syncClock(r.exam.serverNow); return r; }, [slug, user?.id]);
}

export default function ExamDetail({ slug }) {
  const { user, now } = useApp();
  const { go } = useRouter();
  const { loading, data, error, reload } = useExam(slug);
  const [ask, setAsk] = useState(false);
  useTick(1000);
  useEffect(() => { const i = setInterval(() => reload(true), 20000); return () => clearInterval(i); }, [reload]);

  if (loading) return <Shell><div style={{ paddingTop: 20 }}><Skeleton n={2} /></div></Shell>;
  if (error) return <Shell><div style={{ paddingTop: 20 }}><ErrorBox error={error} retry={reload} /></div></Shell>;
  const { exam: e, my } = data;
  const t = now();
  const phase = t < Date.parse(e.startAt) ? 'upcoming' : t < Date.parse(e.endAt) ? 'live' : 'ended';
  const login = () => go('/login?next=' + encodeURIComponent('/e/' + slug));

  let action;
  if (my.status === 'in_progress') action = <Link to={`/e/${slug}/run`} className="btn pri block"><FiPlay /> Resume exam</Link>;
  else if (my.status === 'submitted') action = (
    <Link to={phase === 'ended' && e.resultsOpen ? `/e/${slug}/result` : `/e/${slug}/done`} className="btn pri block"><FiCheckCircle /> {e.resultsOpen ? 'View my result' : 'View my submission'}</Link>
  );
  else if (phase === 'live') action = user ? <button className="btn pri block" onClick={() => setAsk(true)}><FiPlay /> Start exam</button> : <button className="btn pri block" onClick={login}>Log in to start</button>;
  else if (phase === 'upcoming') action = <div className="note center"><FiLock style={{ verticalAlign: -2 }} /> Opens in <b className="mono">{countdown(Date.parse(e.startAt) - t)}</b></div>;
  else action = e.resultsOpen ? <Link to={`/e/${slug}/result`} className="btn pri block">View leaderboard</Link> : <div className="note center">This exam has closed. Result at {fmtDateTime(e.releaseAt || e.endAt)}.</div>;

  return (
    <Shell>
      <div className="stack" style={{ paddingTop: 20, gap: 16 }}>
        <ExamHeader exam={e} />
        <div className="card stack" style={{ gap: 12 }}>
          <h3>Schedule</h3>
          <div className="grid2">
            <div><div className="xs mute">Exam window</div><b>{fmtDay(e.startAt)}</b><div>{fmtRange(e.startAt, e.endAt)}</div></div>
            <div><div className="xs mute">Your time limit</div><b>{fmtDuration(e.durationMin)}</b><div className="sm mute">starts when you press Start</div></div>
          </div>
          <div className="sm mute">
            {e.resultMode === 'manual' ? 'Result will be announced by the admin.' : <>Result publishes <b style={{ color: 'var(--ink)' }}>{fmtDateTime(e.releaseAt || e.endAt)}</b>. You will see an overview after you submit, not your score.</>}
          </div>
        </div>
        {e.description && <div className="card"><p style={{ whiteSpace: 'pre-wrap' }}>{e.description}</p></div>}
        <div className="card stack">
          <h3>Rules</h3>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7 }}>
            <li>Correct answer +{e.correctMark}, wrong answer −{e.wrongMark}, skipped {e.skipMark}.</li>
            <li>Your timer runs on the server. If time ends, your answers are submitted automatically.</li>
            <li>Answers save as you go. If your internet drops, keep answering — it syncs when you are back.</li>
            <li>You can attempt this exam only once.</li>
            {e.instructions?.map((x, i) => <li key={i}>{x}</li>)}
          </ul>
        </div>
        {action}
      </div>
      {ask && (
        <Confirm title="Start the exam?" ok="Start now"
          text={`You have ${fmtDuration(Math.min(e.durationMin, Math.max(1, Math.floor((Date.parse(e.endAt) - t) / 60000))))} from the moment you start${Date.parse(e.endAt) - t < e.durationMin * 60000 ? ' (the exam window closes sooner than the full duration)' : ''}. You cannot restart it.`}
          onNo={() => setAsk(false)} onYes={() => go(`/e/${slug}/run`)} />
      )}
    </Shell>
  );
}
