// Problems players reported: a game's own on its console, every game's in Site settings.
import { useEffect, useState } from 'react';
import { api } from '../shared/api';
import { REPORT_DAYS, type PlayerReport } from '../shared/reports';

const LOOK_EVERY_MS = 60_000;

/** `slug`: one game's, shown only once there is one. Without: every game's. */
export function Reports({ slug }: { slug?: string }) {
  const [list, setList] = useState<PlayerReport[] | null>(null);
  const [error, setError] = useState('');
  const load = () => (slug ? api.reports(slug) : api.siteReports()).then((r) => { setList(r.reports); setError(''); }, (e) => setError((e as Error).message));
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), LOOK_EVERY_MS);
    return () => clearInterval(t);
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = (r: PlayerReport) => (slug ? api.reportDone(slug, r.id) : api.siteReportDone(r.id)).then(load, (e) => { setError((e as Error).message); void load(); });
  const shown = slug ? list?.filter((r) => !r.done) : list;
  if (slug && !shown?.length) return null; // nothing to deal with, or can't be reached: the console says so itself
  return (
    <section className="card r16 col" aria-label="Problems reported" style={{ gap: 10, ...(slug ? { border: '2px solid var(--error)' } : {}) }}>
      <h2 style={{ fontSize: 16, fontWeight: 600 }}>{slug ? `${shown!.length} ${shown!.length === 1 ? 'problem' : 'problems'} reported` : 'Problems players reported'}</h2>
      <span className="small muted" style={{ lineHeight: 1.45 }}>{slug ? 'To take a player out of the hunt, use Players beside their team.' : `From every hunt. Their Games Master sees them too, and can remove a player. Each is deleted after ${REPORT_DAYS} days.`}</span>
      {error && <div className="err" role="status">{error}</div>}
      {shown?.length === 0 && <span className="small muted">None.</span>}
      {shown?.map((r) => (
        <div key={r.id} className="col" style={{ gap: 4, borderTop: '1px solid var(--border)', paddingTop: 8, opacity: r.done ? 0.65 : 1 }}>
          <span className="small muted">{new Date(r.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{!slug && ` · ${r.game}`}</span>
          <span style={{ fontSize: 14 }}><b>{r.by}</b>{r.team !== r.by && ` (${r.team})`} reported {r.about ? <b>{r.about}</b> : 'a problem'}{r.text && <>: “{r.text}”</>}</span>
          {r.done ? <span className="small muted">Dealt with by {r.done}</span> : <button className="mini" style={{ alignSelf: 'flex-start' }} onClick={() => void done(r)}>Dealt with</button>}
        </div>
      ))}
    </section>
  );
}
