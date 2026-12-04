import { useState, useEffect, useRef, useCallback } from 'react';
import { FiChevronLeft, FiChevronRight, FiFlag, FiGrid, FiSend, FiWifiOff } from 'react-icons/fi';
import { post } from '../lib/api.js';
import { useApp, useRouter } from '../lib/app.jsx';
import { countdown } from '../lib/time.js';
import { Sheet, Spinner, ErrorBox } from '../ui/kit.jsx';

const L = 'ABCDEF';
const bk = (slug, uid) => `cx-run-${slug}-${uid}`;

export default function Run({ slug }) {
  const { user, now, syncClock, flash } = useApp();
  const { go } = useRouter();
  const [st, setSt] = useState({ loading: true });
  const [answers, setAnswers] = useState({});
  const [marked, setMarked] = useState([]);
  const [cur, setCur] = useState(0);
  const [palette, setPalette] = useState(false);
  const [review, setReview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [offline, setOffline] = useState(false);
  const [, tick] = useState(0);
  const dirty = useRef(false);
  const tabs = useRef(0);
  const latest = useRef({});
  latest.current = { answers, marked };
  const done = useRef(false);

  useEffect(() => {
    if (!user) { go('/login?next=' + encodeURIComponent(`/e/${slug}/run`), { replace: true }); return; }
    (async () => {
      try {
        const r = await post(`/exams/${slug}/start`);
        syncClock(r.serverNow);
        let a = r.answers || {}, m = r.marked || [];
        try { // merge a newer local backup (e.g. connection dropped before last save)
          const b = JSON.parse(localStorage.getItem(bk(slug, user.id)) || 'null');
          if (b && b.start === r.startedAt) { a = { ...a, ...b.answers }; m = [...new Set([...m, ...b.marked])]; dirty.current = true; }
        } catch {}
        setAnswers(a); setMarked(m);
        setSt({ loading: false, ...r });
      } catch (e) {
        if (e.code === 'submitted') return go(`/e/${slug}/done`, { replace: true });
        setSt({ loading: false, error: e });
      }
    })();
  }, []); // eslint-disable-line

  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(i); }, []);

  const save = useCallback(async () => {
    if (!st.questions || done.current) return;
    const { answers, marked } = latest.current;
    try { localStorage.setItem(bk(slug, user.id), JSON.stringify({ start: st.startedAt, answers, marked })); } catch {}
    try {
      await post(`/exams/${slug}/save`, { answers, marked, tabSwitches: tabs.current });
      dirty.current = false; setOffline(false);
    } catch (e) {
      if (e.code === 'submitted' || e.code === 'timeup') { finish(true); }
      else setOffline(true);
    }
  }, [st.questions]); // eslint-disable-line

  useEffect(() => { // instant local backup + quick debounced server save on every change
    if (!st.questions || !dirty.current) return;
    try { localStorage.setItem(bk(slug, user.id), JSON.stringify({ start: st.startedAt, answers, marked })); } catch {}
    const t = setTimeout(save, 1200);
    return () => clearTimeout(t);
  }, [answers, marked]); // eslint-disable-line

  useEffect(() => {
    if (!st.questions) return;
    const i = setInterval(() => { if (dirty.current || offline) save(); }, 4000);
    return () => clearInterval(i);
  }, [st.questions, save, offline]);

  useEffect(() => {
    const vis = () => { if (document.hidden) { tabs.current++; dirty.current = true; } else save(); };
    const bu = (e) => { if (!done.current) { e.preventDefault(); e.returnValue = ''; } };
    document.addEventListener('visibilitychange', vis);
    addEventListener('beforeunload', bu);
    addEventListener('online', save);
    return () => { document.removeEventListener('visibilitychange', vis); removeEventListener('beforeunload', bu); removeEventListener('online', save); };
  }, [save]);

  async function finish(auto) {
    if (done.current) return;
    done.current = true; setSubmitting(true);
    for (let tries = 0; tries < 6; tries++) {
      try {
        await post(`/exams/${slug}/submit`, { ...latest.current, tabSwitches: tabs.current, auto: !!auto });
        try { localStorage.removeItem(bk(slug, user.id)); } catch {}
        return go(`/e/${slug}/done`, { replace: true });
      } catch (e) {
        if (e.status && e.status < 500 && e.status !== 429) { if (e.code === 'submitted') return go(`/e/${slug}/done`, { replace: true }); break; }
        await new Promise((r) => setTimeout(r, 1500 * (tries + 1)));
      }
    }
    done.current = false; setSubmitting(false);
    flash('Could not submit — check your connection and try again', true);
  }

  if (st.loading) return <div className="wrap center" style={{ paddingTop: 80 }}><Spinner /><p className="mute" style={{ marginTop: 10 }}>Preparing your exam…</p></div>;
  if (st.error) return <div className="wrap narrow" style={{ paddingTop: 40 }}><ErrorBox error={st.error} retry={() => go(`/e/${slug}`)} /><button className="btn block" style={{ marginTop: 12 }} onClick={() => go(`/e/${slug}`)}>Back to exam</button></div>;

  const qs = st.questions, q = qs[cur];
  const left = Date.parse(st.deadlineAt) - now();
  if (left <= 0 && !done.current) setTimeout(() => finish(true), 0);
  const answered = qs.filter((x) => answers[x.id] !== undefined).length;
  const pick = (k) => {
    setAnswers((a) => { const n = { ...a }; if (n[q.id] === k) delete n[q.id]; else n[q.id] = k; return n; });
    dirty.current = true;
  };
  const flag = () => { setMarked((m) => (m.includes(q.id) ? m.filter((x) => x !== q.id) : [...m, q.id])); dirty.current = true; };
  const Palette = () => (
    <div className="pal">
      {qs.map((x, i) => (
        <button key={x.id} className={(answers[x.id] !== undefined ? 'a ' : '') + (marked.includes(x.id) ? 'm ' : '') + (i === cur ? 'cur' : '')} onClick={() => { setCur(i); setPalette(false); }} aria-label={`Question ${i + 1}`}>{i + 1}</button>
      ))}
    </div>
  );

  return (
    <>
      <div className="runbar">
        <div className="wrap">
          <div className="in">
            <div className="grow" style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{st.exam.title}</div>
              <div className="xs" style={{ opacity: .75 }}>{answered}/{qs.length} answered {offline && <span style={{ color: 'var(--lime)' }}><FiWifiOff style={{ verticalAlign: -1 }} /> offline — saving locally</span>}</div>
            </div>
            <div className={'t' + (left < 300000 ? ' low' : '')} aria-live="off">{countdown(left)}</div>
          </div>
          <div className="prog"><i style={{ width: `${(answered / qs.length) * 100}%` }} /></div>
        </div>
      </div>
      <div className="wrap" style={{ paddingTop: 16, paddingBottom: 110 }}>
        <div className="runlayout">
          <div className="card q" key={q.id}>
            <div className="no">
              <span className="pill">Q {cur + 1} of {qs.length}{q.section && qs.some((x) => x.section !== q.section) ? ` · ${q.section}` : ''}</span>
              <button className={'btn sm ' + (marked.includes(q.id) ? 'lime' : 'ghost')} onClick={flag}><FiFlag /> {marked.includes(q.id) ? 'Marked' : 'Mark for review'}</button>
            </div>
            <div className="txt">{q.text}</div>
            <div className="opts" role="radiogroup">
              {q.options.map((o, i) => (
                <button key={o.k} role="radio" aria-checked={answers[q.id] === o.k} className={'opt' + (answers[q.id] === o.k ? ' sel' : '')} onClick={() => pick(o.k)}>
                  <span className="l">{L[i]}</span><span>{o.text}</span>
                </button>
              ))}
            </div>
            {answers[q.id] !== undefined && <button className="btn ghost sm" style={{ marginTop: 12 }} onClick={() => pick(answers[q.id])}>Clear answer (skip)</button>}
          </div>
          <aside className="side card"><h3 style={{ marginBottom: 12 }}>Questions</h3><Palette /><button className="btn pri block" style={{ marginTop: 16 }} onClick={() => setReview(true)}><FiSend /> Finish & submit</button></aside>
        </div>
      </div>
      <div className="dock"><div className="wrap in">
        <button className="btn" disabled={cur === 0} onClick={() => setCur(cur - 1)} aria-label="Previous"><FiChevronLeft /></button>
        <button className="btn ghost hide-d" onClick={() => setPalette(true)}><FiGrid /> {answered}/{qs.length}</button>
        <div className="grow" />
        {cur < qs.length - 1 ? <button className="btn pri" onClick={() => setCur(cur + 1)}>Next <FiChevronRight /></button>
          : <button className="btn lime" onClick={() => setReview(true)}><FiSend /> Finish</button>}
        <button className="btn ghost hide-d" onClick={() => setReview(true)} aria-label="Submit"><FiSend /></button>
      </div></div>
      {palette && <Sheet title="Jump to question" onClose={() => setPalette(false)}><Palette /></Sheet>}
      {review && (
        <Sheet title="Submit your exam?" onClose={() => !submitting && setReview(false)}>
          <div className="stats c3" style={{ marginBottom: 14 }}>
            <div className="stat ok"><b>{answered}</b><span>Answered</span></div>
            <div className="stat warn"><b>{qs.length - answered}</b><span>Not answered</span></div>
            <div className="stat"><b>{marked.length}</b><span>Marked</span></div>
          </div>
          {qs.length - answered > 0 && <div className="note" style={{ marginBottom: 12 }}>You have {qs.length - answered} unanswered question{qs.length - answered > 1 ? 's' : ''}. Skipped questions score {st.exam.skipMark}.</div>}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn ghost" disabled={submitting} onClick={() => setReview(false)}>Keep working</button>
            <button className="btn pri" disabled={submitting} onClick={() => finish(false)}>{submitting ? <Spinner /> : 'Submit now'}</button>
          </div>
        </Sheet>
      )}
    </>
  );
}
