const TZ = 'Asia/Dhaka';
export const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-GB', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' });
export const fmtDay = (iso) => new Date(iso).toLocaleDateString('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
export const fmtClock = (iso) => new Date(iso).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).replace(' AM', ' AM').replace(' PM', ' PM');
export const fmtRange = (a, b) => {
  const same = fmtDate(a) === fmtDate(b);
  return same ? `${fmtClock(a)} – ${fmtClock(b)}` : `${fmtDay(a)} ${fmtClock(a)} – ${fmtDay(b)} ${fmtClock(b)}`;
};
export const fmtDateTime = (iso) => `${fmtDay(iso)}, ${fmtClock(iso)}`;
export function fmtDuration(min) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} hr ${m} min` : h === 1 ? '1 hour' : `${h} hours`;
}
export const fmtTaken = (s) => { s = Math.max(0, Math.round(s || 0)); const m = Math.floor(s / 60); return `${m}m ${String(s % 60).padStart(2, '0')}s`; };
export function countdown(ms) {
  ms = Math.max(0, ms);
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  if (d) return `${d}d ${h}h ${p(m)}m`;
  if (h) return `${h}:${p(m)}:${p(x)}`;
  return `${p(m)}:${p(x)}`;
}
// datetime-local <-> ISO, always in Dhaka time (UTC+6, no DST)
export const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 6 * 3600e3);
  return d.toISOString().slice(0, 16);
};
export const fromLocalInput = (v) => (v ? new Date(v + ':00+06:00').toISOString() : '');
export const num = (n) => (Math.round(n * 100) / 100).toString();
