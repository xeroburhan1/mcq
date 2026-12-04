import { FiPlus, FiFileText, FiUsers, FiActivity, FiCalendar } from 'react-icons/fi';
import { get } from '../lib/api.js';
import { Link, useLoad } from '../lib/app.jsx';
import { fmtRange, fmtDay } from '../lib/time.js';
import { Skeleton, ErrorBox, Empty } from '../ui/kit.jsx';

const Mini = ({ e, note }) => (
  <Link to={`/admin/exams/${e.id}`} className="row between" style={{ padding: '12px 0', borderTop: '1px solid var(--line)' }}>
    <div style={{ minWidth: 0 }}><b>{e.title}</b><div className="xs mute">{fmtDay(e.startAt)} · {fmtRange(e.startAt, e.endAt)}</div></div>
    <span className="pill mute">{note}</span>
  </Link>
);
export default function Dashboard() {
  const { loading, data, error, reload } = useLoad(() => get('/admin/dashboard'), []);
  if (loading) return <Skeleton n={3} />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  const c = data.counts;
  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="row between"><div><h1 style={{ fontSize: '1.6rem' }}>Overview</h1><p className="mute sm">What is happening on your exam portal.</p></div><Link to="/admin/exams/new" className="btn pri"><FiPlus /> New exam</Link></div>
      <div className="stats c4">
        <div className="stat"><b>{c.live}</b><span><FiActivity style={{ verticalAlign: -2 }} /> Live now</span></div>
        <div className="stat"><b>{c.upcoming}</b><span><FiCalendar style={{ verticalAlign: -2 }} /> Upcoming</span></div>
        <div className="stat"><b>{c.students}</b><span><FiUsers style={{ verticalAlign: -2 }} /> Students (+{c.newStudents} this week)</span></div>
        <div className="stat"><b>{c.attempts}</b><span><FiFileText style={{ verticalAlign: -2 }} /> Total attempts</span></div>
      </div>
      {data.live.length > 0 && <div className="card"><h3>Live right now</h3>{data.live.map((e) => <Mini key={e.id} e={e} note={`${e.inProgress} writing · ${e.submitted} done`} />)}</div>}
      {data.pendingRelease.length > 0 && <div className="card"><h3>Waiting for result release</h3>{data.pendingRelease.map((e) => <Mini key={e.id} e={e} note={`${e.submitted} submitted`} />)}</div>}
      <div className="card"><h3>Next up</h3>{data.upcoming.length ? data.upcoming.map((e) => <Mini key={e.id} e={e} note={`${e.questionCount} Qs`} />) : <Empty title="Nothing scheduled">Create an exam to get started.</Empty>}</div>
      <div className="card"><h3>Recent exams</h3>{data.recent.length ? data.recent.map((e) => <Mini key={e.id} e={e} note={e.status === 'draft' ? 'Draft' : e.phase} />) : <Empty title="No exams yet" />}</div>
    </div>
  );
}
