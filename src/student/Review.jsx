import { useState, useMemo } from 'react';
import { get } from '../lib/api.js';
import { Link, useLoad, useApp, useRouter } from '../lib/app.jsx';
import { num } from '../lib/time.js';
import { Skeleton, ErrorBox } from '../ui/kit.jsx';
import Shell from './Shell.jsx';

const L = 'ABCDEF';
export default function Review({ slug }) {
  const { user } = useApp();
  const { go } = useRouter();
  const { loading, data, error, reload } = useLoad(() => get(`/exams/${slug}/review`), [slug, user?.id]);
  const [f, setF] = useState('all');
  const counts = useMemo(() => {
    const c = { all: 0, correct: 0, wrong: 0, skipped: 0 };
    (data?.questions || []).forEach((q) => { c.all++; c[q.status]++; });
    return c;
  }, [data]);
  if (!user) { go('/login?next=' + encodeURIComponent(`/e/${slug}/review`), { replace: true }); return null; }
  if (loading) return <Shell><div style={{ paddingTop: 20 }}><Skeleton n={3} /></div></Shell>;
  if (error) return <Shell><div style={{ paddingTop: 20 }}><ErrorBox error={error} retry={reload} /></div><Link to={`/e/${slug}/result`} className="btn block">Back</Link></Shell>;
  const list = data.questions.filter((q) => f === 'all' || q.status === f);
  return (
    <Shell>
      <div className="stack" style={{ paddingTop: 20, gap: 14 }}>
        <div className="row between"><div><h1 style={{ fontSize: '1.5rem' }}>My answers</h1><p className="mute sm">{data.exam.title} · {num(data.score)} marks</p></div><Link to={`/e/${slug}/result`} className="btn sm">← Result</Link></div>
        <div className="tabs">
          {[['all', 'All'], ['correct', 'Correct'], ['wrong', 'Wrong'], ['skipped', 'Skipped']].map(([k, n]) => (
            <button key={k} className={'tab' + (f === k ? ' on' : '')} onClick={() => setF(k)}>{n}<b>{counts[k]}</b></button>
          ))}
        </div>
        {list.map((q) => (
          <div className="card q stack" key={q.id} style={{ gap: 0 }}>
            <div className="no">
              <span className="pill mute">Q{q.no}{q.section ? ` · ${q.section}` : ''}</span>
              <span className={'pill ' + (q.status === 'correct' ? 'ok' : q.status === 'wrong' ? 'bad' : 'warn')}>
                {q.status === 'correct' ? `+${num(data.exam.correctMark)}` : q.status === 'wrong' ? `−${num(data.exam.wrongMark)}` : 'Skipped'}
              </span>
            </div>
            <div className="txt">{q.text}</div>
            <div className="opts">
              {q.options.map((o, i) => {
                const right = o.k === q.correctK, mine = o.k === q.myK;
                return (
                  <div key={o.k} className={'opt' + (right ? ' right' : mine ? ' wrong' : '')} style={{ cursor: 'default' }}>
                    <span className="l">{L[i]}</span><span>{o.text}</span>
                    <span className="tag">{right && mine ? 'Your answer ✓' : right ? 'Correct answer' : mine ? 'Your answer ✗' : ''}</span>
                  </div>
                );
              })}
            </div>
            {q.explanation && <div className="note" style={{ marginTop: 12, background: 'var(--brand-soft)', color: 'var(--ink)' }}><b>Why: </b>{q.explanation}</div>}
            {q.pctCorrect !== null && <p className="xs mute" style={{ marginTop: 10 }}>{q.pctCorrect}% of students answered this correctly</p>}
          </div>
        ))}
        {!list.length && <div className="empty"><b>Nothing here</b></div>}
      </div>
    </Shell>
  );
}
