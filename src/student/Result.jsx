import { useState, useEffect, useRef } from 'react';
import { FiCheckCircle, FiClock, FiEye, FiSearch, FiAward, FiTrendingUp } from 'react-icons/fi';
import { get } from '../lib/api.js';
import { Link, useApp, useLoad, useRouter, useTick } from '../lib/app.jsx';
import { fmtDateTime, fmtTaken, countdown, num } from '../lib/time.js';
import { ExamHeader, Skeleton, ErrorBox, Empty, Spinner } from '../ui/kit.jsx';
import Shell from './Shell.jsx';

/** After submitting: overview only (answered / left), no score. Flips to the result once it is released. */
export function Done({ slug }) {
  const { user, now, syncClock } = useApp();
  const { go } = useRouter();
  const { loading, data, error, reload } = useLoad(async () => { const r = await get(`/exams/${slug}/overview`); syncClock(r.overview.serverNow); return r; }, [slug]);
  useTick(1000);
  useEffect(() => { if (!user) go('/login?next=' + encodeURIComponent(`/e/${slug}/done`), { replace: true }); }, [user]); // eslint-disable-line
  useEffect(() => { const i = setInterval(() => reload(true), 15000); return () => clearInterval(i); }, [reload]);
  if (loading) return <Shell><div style={{ paddingTop: 20 }}><Skeleton n={2} /></div></Shell>;
  if (error) return <Shell><div style={{ paddingTop: 20 }}><ErrorBox error={error} retry={reload} /></div></Shell>;
  const { exam: e, overview: o } = data;
  const t = now();
  const rel = e.releaseAt ? Date.parse(e.releaseAt) : null;
  const open = rel !== null && t >= rel && t >= Date.parse(e.endAt);
  return (
    <Shell>
      <div className="stack" style={{ paddingTop: 20, gap: 16 }}>
        <div className="card center stack" style={{ alignItems: 'center', padding: 26 }}>
          <FiCheckCircle size={46} color="var(--ok)" />
          <h1 style={{ fontSize: '1.7rem' }}>{o.auto ? 'Time is up — submitted' : 'Exam submitted'}</h1>
          <p className="mute">{e.title}</p>
          <p className="xs mute">Submitted {fmtDateTime(o.submittedAt)} · took {fmtTaken(o.timeTakenSec)}</p>
        </div>
        <div className="stats c4">
          <div className="stat"><b>{o.total}</b><span>Total questions</span></div>
          <div className="stat ok"><b>{o.answered}</b><span>Answered</span></div>
          <div className="stat warn"><b>{o.left}</b><span>Left unanswered</span></div>
          <div className="stat"><b>{o.marked}</b><span>Marked for review</span></div>
        </div>
        {o.sections.length > 1 && (
          <div className="card"><h3 style={{ marginBottom: 6 }}>By section</h3>
            {o.sections.map((s) => (
              <div className="sec" key={s.name}><b>{s.name}</b><span className="mono">{s.answered}/{s.total}</span>
                <div className="meter"><i style={{ width: `${(s.answered / s.total) * 100}%` }} /></div></div>
            ))}
          </div>
        )}
        <div className="card stack" style={{ background: 'var(--brand-soft)', borderColor: 'transparent' }}>
          <h3><FiClock style={{ verticalAlign: -2 }} /> Your score is hidden for now</h3>
          {open ? <Link to={`/e/${slug}/result`} className="btn pri">The result is out — view it</Link>
            : rel === null ? <p className="mute">The admin will announce the result after the exam closes.</p>
            : <p>Result will be published <b>{fmtDateTime(e.releaseAt)}</b> — in <span className="timer-chip">{countdown(rel - t)}</span></p>}
          <p className="sm mute">Marks are calculated with +{e.correctMark} / −{e.wrongMark}. Everyone sees results at the same time.</p>
        </div>
        <Link to="/" className="btn block">Back to all exams</Link>
      </div>
    </Shell>
  );
}

const rkClass = (r) => (r <= 3 ? ' r' + r : '');
function Row({ r }) {
  return (
    <div className={'lbr' + (r.me ? ' me' : '')}>
      <span className={'rk' + rkClass(r.rank)}>{r.rank}</span>
      <div style={{ minWidth: 0 }}><div className="nm">{r.name}{r.me && ' (you)'}</div><div className="xs mute">{r.batch || '—'} · ✓{r.correct} ✗{r.wrong} · {fmtTaken(r.timeTakenSec)}</div></div>
      <div className="sc">{num(r.score)}<small>marks</small></div>
    </div>
  );
}

export function Result({ slug }) {
  const { user, now, syncClock } = useApp();
  const { go } = useRouter();
  const { loading, data, error, reload } = useLoad(async () => { const r = await get(`/exams/${slug}/result`); syncClock(r.exam.serverNow); return r; }, [slug, user?.id]);
  const [q, setQ] = useState('');
  const [more, setMore] = useState(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef();
  useTick(1000);
  useEffect(() => { if (data?.locked) { const i = setInterval(() => reload(true), 10000); return () => clearInterval(i); } }, [data?.locked, reload]);

  async function search(v) {
    setQ(v); clearTimeout(timer.current);
    if (!v) return setMore(null);
    timer.current = setTimeout(async () => {
      setBusy(true);
      try { setMore(await get(`/exams/${slug}/leaderboard?limit=50&q=${encodeURIComponent(v)}`)); } finally { setBusy(false); }
    }, 300);
  }
  async function loadMore() {
    setBusy(true);
    try {
      const cur = more && !q ? more.rows : data.top;
      const r = await get(`/exams/${slug}/leaderboard?limit=30&offset=${cur.length}`);
      setMore({ total: r.total, rows: [...cur, ...r.rows] });
    } finally { setBusy(false); }
  }

  if (loading) return <Shell><div style={{ paddingTop: 20 }}><Skeleton n={3} /></div></Shell>;
  if (error) return <Shell><div style={{ paddingTop: 20 }}><ErrorBox error={error} retry={reload} /></div></Shell>;
  const e = data.exam;

  if (data.locked) {
    const rel = e.releaseAt ? Date.parse(e.releaseAt) : null;
    return (
      <Shell><div className="stack" style={{ paddingTop: 20 }}>
        <ExamHeader exam={e} compact />
        <div className="card center stack" style={{ alignItems: 'center', padding: 30 }}>
          <FiClock size={40} color="var(--brand)" />
          <h2>Result is not out yet</h2>
          {rel ? <p>Publishes {fmtDateTime(e.releaseAt)}<br /><span className="timer-chip" style={{ fontSize: '1.3rem', display: 'inline-block', marginTop: 8 }}>{countdown(rel - now())}</span></p> : <p className="mute">The admin will announce it soon.</p>}
          {data.my.status === 'submitted' && <Link to={`/e/${slug}/done`} className="btn">See my submission overview</Link>}
        </div>
      </div></Shell>
    );
  }

  const me = data.me, st = data.stats;
  const rows = q ? more?.rows || [] : more?.rows || data.top;
  const total = q ? more?.total ?? 0 : data.total;
  const pct = me ? me.maxScore : 1;
  return (
    <Shell>
      <div className="stack" style={{ paddingTop: 20, gap: 16 }}>
        <ExamHeader exam={e} compact />
        {me ? (
          <>
            <div className="score">
              <div className="rank"><span>Rank</span><b>#{me.rank}</b><span>of {me.participants}</span></div>
              <div className="xs" style={{ fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', opacity: .85 }}>My marks</div>
              <div className="big">{num(me.score)}<small>/ {num(me.maxScore)}</small></div>
              <div className="bar" title="Correct vs wrong">
                <i className="c" style={{ width: `${(me.correct / (me.correct + me.wrong + me.skipped || 1)) * 100}%` }} />
                <i className="w" style={{ width: `${(me.wrong / (me.correct + me.wrong + me.skipped || 1)) * 100}%` }} />
              </div>
            </div>
            <div className="stats c4">
              <div className="stat ok"><b>{me.correct}</b><span>Correct (+{num(me.correct * e.correctMark)})</span></div>
              <div className="stat bad"><b>{me.wrong}</b><span>Wrong (−{num(me.negative)})</span></div>
              <div className="stat warn"><b>{me.skipped}</b><span>Skipped</span></div>
              <div className="stat"><b>{num(me.accuracy)}%</b><span>Accuracy</span></div>
              <div className="stat bad"><b>−{num(me.negative)}</b><span>Negative marking</span></div>
              <div className="stat"><b>{fmtTaken(me.timeTakenSec)}</b><span>Time taken</span></div>
              <div className="stat"><b>{num(me.percentile)}%</b><span>Beat of participants</span></div>
              <div className="stat"><b>{num(st.avg)}</b><span>Class average</span></div>
            </div>
            {me.sections.length > 1 && (
              <div className="card"><h3 style={{ marginBottom: 6 }}>Section-wise</h3>
                {me.sections.map((s) => (
                  <div className="sec" key={s.name}><div><b>{s.name}</b><div className="xs mute">✓{s.correct} ✗{s.wrong} skipped {s.skipped}</div></div><b className="mono">{num(s.score)} / {num(s.max)}</b>
                    <div className="meter"><i style={{ width: `${Math.max(0, (s.score / (s.max || 1)) * 100)}%` }} /></div></div>
                ))}
              </div>
            )}
            <Link to={`/e/${slug}/review`} className="btn lime block"><FiEye /> Detailed view — all my answers</Link>
          </>
        ) : user ? <div className="note">You did not take this exam, so there is no personal result. The leaderboard is below.</div> : <div className="note">Log in to see your own marks and rank.</div>}

        <div className="card">
          <div className="row between" style={{ marginBottom: 6 }}>
            <h2><FiAward style={{ verticalAlign: -3, color: 'var(--brand)' }} /> Leaderboard</h2>
            <span className="pill mute">{data.total} participants</span>
          </div>
          <div className="stats c4" style={{ margin: '12px 0' }}>
            <div className="stat"><b>{num(st.highest)}</b><span>Highest</span></div>
            <div className="stat"><b>{num(st.avg)}</b><span>Average</span></div>
            <div className="stat"><b>{num(st.median)}</b><span>Median</span></div>
            <div className="stat"><b>{num(st.lowest)}</b><span>Lowest</span></div>
          </div>
          <div style={{ position: 'relative', margin: '8px 0' }}>
            <FiSearch style={{ position: 'absolute', left: 14, top: 15, color: 'var(--mute)' }} />
            <input className="inp" style={{ paddingLeft: 40 }} placeholder="Search a name or batch" value={q} onChange={(x) => search(x.target.value)} />
          </div>
          <div className="lb">
            {rows.map((r) => <Row key={r.rank + r.name} r={r} />)}
            {!rows.length && <Empty title={busy ? 'Searching…' : 'No one found'} />}
          </div>
          {!q && rows.length < total && <button className="btn block ghost" style={{ marginTop: 12 }} disabled={busy} onClick={loadMore}>{busy ? <Spinner /> : `Show more (${total - rows.length} left)`}</button>}
        </div>
      </div>
    </Shell>
  );
}
