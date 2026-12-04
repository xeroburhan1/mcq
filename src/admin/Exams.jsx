import { useState } from 'react';
import { FiPlus, FiCopy, FiTrash2, FiEdit2, FiBarChart2 } from 'react-icons/fi';
import { get, post, del } from '../lib/api.js';
import { Link, useLoad, useApp, useRouter } from '../lib/app.jsx';
import { fmtRange, fmtDay, fmtDuration } from '../lib/time.js';
import { Skeleton, ErrorBox, Empty, PhaseTag, Confirm } from '../ui/kit.jsx';

export const StatusTag = ({ e }) => e.status === 'draft' ? <span className="pill mute">Draft</span> : <PhaseTag phase={e.phase} resultsOpen={e.resultsOpen} />;

export function ExamList() {
  const { flash } = useApp();
  const { go } = useRouter();
  const { loading, data, error, reload } = useLoad(() => get('/admin/exams'), []);
  const [filter, setFilter] = useState('all');
  const [ask, setAsk] = useState(null);
  const [busy, setBusy] = useState(false);
  if (loading) return <Skeleton n={3} />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  const all = data.exams;
  const f = { all: () => true, draft: (e) => e.status === 'draft', live: (e) => e.status === 'published' && e.phase === 'live', upcoming: (e) => e.status === 'published' && e.phase === 'upcoming', ended: (e) => e.status === 'published' && e.phase === 'ended' };
  const list = all.filter(f[filter]);
  const dup = async (e) => { try { const r = await post(`/admin/exams/${e.id}/duplicate`); flash('Duplicated as draft'); go('/admin/exams/' + r.exam.id); } catch (x) { flash(x.message, true); } };
  const rm = async () => { setBusy(true); try { await del('/admin/exams/' + ask.id); setAsk(null); flash('Exam deleted'); reload(); } catch (x) { flash(x.message, true); } finally { setBusy(false); } };
  return (
    <div className="stack">
      <div className="row between"><div className="tabs grow">{Object.keys(f).map((k) => <button key={k} className={'tab' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)} style={{ textTransform: 'capitalize' }}>{k}<b>{all.filter(f[k]).length}</b></button>)}</div>
        <Link to="/admin/exams/new" className="btn pri"><FiPlus /> New exam</Link></div>
      {!list.length ? <Empty title="No exams here"><Link to="/admin/exams/new" className="btn pri" style={{ marginTop: 12 }}>Create your first exam</Link></Empty> : (
        <div className="exams" style={{ marginTop: 0 }}>
          {list.map((e) => (
            <div key={e.id} className="card stack" style={{ gap: 12 }}>
              <div className="row between" style={{ alignItems: 'flex-start' }}>
                <Link to={`/admin/exams/${e.id}`} className="grow"><div className="xs mute">{e.program}</div><h3>{e.title}</h3></Link>
                <StatusTag e={e} />
              </div>
              <div className="facts"><span>{fmtDay(e.startAt)}</span><span>{fmtRange(e.startAt, e.endAt)}</span><span>{fmtDuration(e.durationMin)}</span><span>{e.questionCount} Qs</span><span>{e.submitted} submitted</span></div>
              <div className="row">
                <Link to={`/admin/exams/${e.id}`} className="btn sm"><FiEdit2 /> Edit</Link>
                <Link to={`/admin/exams/${e.id}?tab=results`} className="btn sm ghost"><FiBarChart2 /> Results</Link>
                <button className="icon-btn" aria-label="Duplicate" onClick={() => dup(e)}><FiCopy size={15} /></button>
                <button className="icon-btn" aria-label="Delete" onClick={() => setAsk(e)}><FiTrash2 size={15} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      {ask && <Confirm danger busy={busy} title="Delete this exam?" ok="Delete" text={`"${ask.title}" and all ${ask.started} student attempts will be permanently removed.`} onNo={() => setAsk(null)} onYes={rm} />}
    </div>
  );
}
