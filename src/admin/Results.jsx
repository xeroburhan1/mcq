import { useState } from 'react';
import { FiDownload, FiRefreshCw, FiUnlock, FiLock, FiTable, FiTrash2, FiCheckSquare } from 'react-icons/fi';
import { get, post, del } from '../lib/api.js';
import { useApp, useLoad } from '../lib/app.jsx';
import { fmtDateTime, fmtTaken, num } from '../lib/time.js';
import { Skeleton, ErrorBox, Empty, Spinner, Sheet, Confirm } from '../ui/kit.jsx';

const L = 'ABCDEF';

function AttemptSheet({ exam, row, onClose, onDeleted }) {
  const { flash } = useApp();
  const { loading, data, error } = useLoad(() => get(`/admin/exams/${exam.id}/attempts/${row.attemptId}`), [row.attemptId]);
  const [ask, setAsk] = useState(false);
  return (
    <Sheet title={row.name} onClose={onClose}>
      <p className="sm mute" style={{ marginBottom: 12 }}>Rank #{row.rank} · {num(row.score)} marks · ✓{row.correct} ✗{row.wrong} skipped {row.skipped}{data?.attempt.tabSwitches ? ` · left tab ${data.attempt.tabSwitches}×` : ''}</p>
      {loading ? <Skeleton n={2} /> : error ? <ErrorBox error={error} /> : (
        <div className="stack" style={{ gap: 8 }}>
          {data.questions.map((q) => (
            <div key={q.no} className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start', padding: '8px 0', borderTop: '1px solid var(--line)' }}>
              <span className={'pill ' + (q.status === 'correct' ? 'ok' : q.status === 'wrong' ? 'bad' : 'warn')} style={{ flex: 'none' }}>{q.no}</span>
              <div className="sm" style={{ minWidth: 0 }}><div style={{ fontWeight: 700 }}>{q.text}</div>
                <div className="mute">Chose: {q.mine === null ? '—' : `${L[q.mine]}. ${q.options[q.mine]}`}{q.status === 'wrong' && <> · Correct: {L[q.correct]}. {q.options[q.correct]}</>}</div></div>
            </div>
          ))}
        </div>
      )}
      <button className="btn danger block" style={{ marginTop: 16 }} onClick={() => setAsk(true)}><FiTrash2 /> Delete this attempt (lets the student retake)</button>
      {ask && <Confirm danger title="Delete attempt?" ok="Delete" text="The student's answers and score are removed. If the exam is still open they can start again." onNo={() => setAsk(false)} onYes={async () => { try { await del(`/admin/exams/${exam.id}/attempts/${row.attemptId}`); flash('Attempt deleted'); onDeleted(); } catch (x) { flash(x.message, true); } }} />}
    </Sheet>
  );
}

export default function Results({ exam, onChanged }) {
  const { flash } = useApp();
  const { loading, data, error, reload } = useLoad(() => get(`/admin/exams/${exam.id}/results`), [exam.id, exam.updatedAt]);
  const [busy, setBusy] = useState('');
  const [sel, setSel] = useState(null);
  const [showQ, setShowQ] = useState(false);
  const [sheetUrl, setSheetUrl] = useState(null);
  const [q, setQ] = useState('');
  if (loading) return <Skeleton n={3} />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  const e = data.exam, st = data.stats;
  const act = (k, fn) => async () => { setBusy(k); try { await fn(); } catch (x) { flash(x.message, true); } finally { setBusy(''); } };
  const release = (r) => act('rel', async () => { const x = await post(`/admin/exams/${exam.id}/release`, { release: r }); onChanged(x.exam); flash(r ? 'Results are now visible to students' : 'Results hidden'); reload(true); });
  const maxC = Math.max(1, ...data.distribution.map((d) => d.count));
  const rows = data.rows.filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()) || (r.batch || '').toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="card stack" style={{ gap: 12 }}>
        <div className="row between"><h3>Result status</h3>{e.resultsOpen ? <span className="pill ok">Visible to students</span> : <span className="pill warn">Hidden</span>}</div>
        <p className="sm mute">{e.resultsOpen ? 'Students can see their marks and the leaderboard.' : e.releaseAt ? `Will be released automatically ${fmtDateTime(e.releaseAt)}.` : 'Waiting for you to release.'}</p>
        <div className="row">
          {e.phase === 'ended' && !e.resultsOpen && <button className="btn sm pri" disabled={busy === 'rel'} onClick={release(true)}><FiUnlock /> Release now</button>}
          {e.phase === 'ended' && e.resultsOpen && <button className="btn sm" disabled={busy === 'rel'} onClick={release(false)}><FiLock /> Hide results</button>}
          {e.phase !== 'ended' && <span className="xs mute">Manual release is available once the exam window closes.</span>}
        </div>
      </div>

      {data.inProgress.length > 0 && (
        <div className="card stack" style={{ gap: 8 }}>
          <div className="row between"><h3>{data.inProgress.length} writing now</h3>
            <button className="btn sm" disabled={busy === 'fin'} onClick={act('fin', async () => { const r = await post(`/admin/exams/${exam.id}/finalize`); flash(`Submitted ${r.finalized} attempts`); reload(true); })}><FiCheckSquare /> Force-submit all</button></div>
          {data.inProgress.slice(0, 8).map((a) => <div key={a.id} className="row between sm"><span>{a.name}</span><span className="mute">{a.answered} answered{a.tabSwitches ? ` · tab left ${a.tabSwitches}×` : ''}</span></div>)}
        </div>
      )}

      {!st.participants ? <Empty title="No submissions yet">Results will appear here as students finish.</Empty> : (
        <>
          <div className="stats c4">
            <div className="stat"><b>{st.participants}</b><span>Participants</span></div>
            <div className="stat"><b>{num(st.avg)}</b><span>Average / {num(st.maxScore)}</span></div>
            <div className="stat ok"><b>{num(st.highest)}</b><span>Highest</span></div>
            <div className="stat bad"><b>{num(st.lowest)}</b><span>Lowest</span></div>
          </div>
          <div className="card stack">
            <h3>Score distribution</h3>
            <div className="hist" role="img" aria-label="Score distribution">{data.distribution.map((d) => <div key={d.from}><span>{d.count || ''}</span><i style={{ height: `${(d.count / maxC) * 80}%` }} /><span>{d.from}%</span></div>)}</div>
          </div>
        </>
      )}

      <div className="card stack" style={{ gap: 12 }}>
        <h3>Export</h3>
        <div className="row">
          <a className="btn sm pri" href={`/api/admin/exams/${exam.id}/export.xlsx`}><FiDownload /> Excel (.xlsx)</a>
          <a className="btn sm" href={`/api/admin/exams/${exam.id}/export.csv`}><FiDownload /> CSV</a>
          <button className="btn sm" disabled={busy === 'gs'} onClick={act('gs', async () => { const r = await post(`/admin/exams/${exam.id}/export/sheets`, {}); setSheetUrl(r); })}>{busy === 'gs' ? <Spinner /> : <><FiTable /> Google Sheet</>}</button>
          <button className="btn sm ghost" disabled={busy === 'rg'} onClick={act('rg', async () => { const r = await post(`/admin/exams/${exam.id}/regrade`); flash(`Regraded ${r.regraded} attempts`); reload(true); })}>{busy === 'rg' ? <Spinner /> : <><FiRefreshCw /> Regrade</>}</button>
        </div>
        <p className="xs mute">The Excel file has Results, Summary, Question analysis and a per-student Answers grid. Regrade after changing an answer key or marks.</p>
        {sheetUrl && <div className="okmsg">Sheet created. <a href={sheetUrl.url} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>Open it</a>{sheetUrl.shared ? ` — shared with ${sheetUrl.sharedWith}.` : `. It belongs to the service account ${sheetUrl.serviceAccount}; add your email in Settings → "Share Google Sheets with" to get edit access automatically.`}</div>}
      </div>

      {st.participants > 0 && (
        <div className="card stack" style={{ gap: 10 }}>
          <div className="row between"><h3>Leaderboard</h3><input className="inp" style={{ maxWidth: 220, minHeight: 38 }} placeholder="Search…" value={q} onChange={(x) => setQ(x.target.value)} /></div>
          <div className="tw"><table>
            <thead><tr><th>#</th><th>Name</th><th>Batch</th><th>Score</th><th>✓</th><th>✗</th><th>Skip</th><th>Neg</th><th>Time</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.attemptId} onClick={() => setSel(r)} style={{ cursor: 'pointer' }}>
                <td><b>{r.rank}</b></td><td>{r.name}{r.auto && <span className="pill warn" style={{ marginLeft: 6 }}>auto</span>}</td><td className="mute">{r.batch}</td>
                <td><b className="mono">{num(r.score)}</b></td><td>{r.correct}</td><td>{r.wrong}</td><td>{r.skipped}</td><td>−{num(r.negative)}</td><td className="mute">{fmtTaken(r.timeTakenSec)}</td>
              </tr>))}</tbody></table></div>
          <p className="xs mute">Tap a row to see that student's answers.</p>
        </div>
      )}

      {data.questions.length > 0 && st.participants > 0 && (
        <div className="card stack" style={{ gap: 8 }}>
          <div className="row between"><h3>Question analysis</h3><button className="btn sm ghost" onClick={() => setShowQ(!showQ)}>{showQ ? 'Hide' : 'Show'}</button></div>
          {showQ && [...data.questions].sort((a, b) => (a.pctCorrect ?? 101) - (b.pctCorrect ?? 101)).map((x) => (
            <div key={x.id} style={{ padding: '10px 0', borderTop: '1px solid var(--line)' }}>
              <div className="row between" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}><span className="sm" style={{ fontWeight: 700 }}>Q{x.no}. {x.text}</span><span className={'pill ' + (x.pctCorrect < 40 ? 'bad' : x.pctCorrect < 70 ? 'warn' : 'ok')} style={{ flex: 'none' }}>{x.pctCorrect}% correct</span></div>
              <div className="xs mute" style={{ marginTop: 4 }}>{x.counts.map((c, k) => <span key={k} style={{ marginRight: 10, fontWeight: k === x.answer ? 800 : 500, color: k === x.answer ? 'var(--ok)' : undefined }}>{L[k]}: {c}</span>)} skipped: {x.skipped}</div>
            </div>
          ))}
        </div>
      )}
      {sel && <AttemptSheet exam={exam} row={sel} onClose={() => setSel(null)} onDeleted={() => { setSel(null); reload(true); }} />}
    </div>
  );
}
