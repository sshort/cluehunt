// Games Master → Past runs: the final standings of earlier runs of this game,
// kept when the Games Master starts a new run for the next group.
import { Fragment, useEffect, useState } from 'react';
import { downloadText } from '../components/Qr';
import { api, type PastRun, type RunResults } from '../shared/api';
import * as E from '../shared/engine';

const when = (t: number) => new Date(t).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** A run's standings as CSV, for a spreadsheet or the prize table. */
export function resultsCsv(r: RunResults): string {
  const cell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const rows = r.teams.map((t, i) => [i + 1, t.name, t.players.join('; '), t.score, `${t.solved} of ${r.stops}`, t.finished ? 'yes' : 'no', t.finishedAt ? E.fmtClock(t.finishedAt) : '', t.elapsedMs == null ? '' : E.fmtDuration(t.elapsedMs), t.hintsUsed, t.wrongTotal ?? '', t.pings ?? '', t.tieBreak ?? '', t.breakdown ? JSON.stringify(t.breakdown) : '']);
  return [['Place', 'Team', 'Players', 'Score', 'Checkpoints solved', 'Finished', 'Finished at', 'Elapsed', 'Hints', 'Wrong answers', 'Pings', 'Tie breaker', 'Score breakdown'], ...rows].map((row) => row.map(cell).join(',')).join('\n') + '\n';
}

export function PastRuns({ slug, refresh }: { slug: string; refresh: number }) {
  const [runs, setRuns] = useState<PastRun[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [openTeam, setOpenTeam] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    api.pastRuns(slug).then((r) => on && setRuns(r.runs), () => on && setRuns([]));
    return () => {
      on = false;
    };
  }, [slug, refresh]);
  if (!runs?.length) return null;
  return (
    <section className="card" aria-label="Past runs">
      <div className="spread"><h2 style={{ fontSize: 16, fontWeight: 600 }}>Past runs</h2><span className="small muted">{runs.length}</span></div>
      {runs.map(({ run, endedAt, results: r }) => {
        const top = r.teams[0];
        return (
          <div key={run} className="col" style={{ gap: 4, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
            <button className="spread" aria-expanded={open === run} onClick={() => setOpen(open === run ? null : run)} style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer', gap: 8 }}>
              <span><b style={{ fontWeight: 600 }}>Run {run}</b> <span className="small muted">· {when(endedAt)}</span></span>
              <span className="small muted">{r.teams.length} team{r.teams.length === 1 ? '' : 's'}</span>
            </button>
            {top && <span className="small">Winner: <b style={{ fontWeight: 600 }}>{top.name}</b> · {top.score} pts</span>}
            {open === run && (
              <>
                <table className="small">
                  <thead><tr><th>#</th><th>Team</th><th>Checkpoints</th><th>Score</th><th>Details</th></tr></thead>
                  <tbody>
                    {r.teams.map((t, i) => (
                      <Fragment key={i}><tr>
                        <td>{i + 1}</td>
                        <td><b style={{ fontWeight: 600 }}>{t.name}</b>{t.players.length > 0 && t.players.join(', ') !== t.name && <div className="muted">{t.players.join(', ')}</div>}</td>
                        <td className="nowrap">{t.finished ? 'Finished' : `${t.solved} of ${r.stops}`}</td>
                        <td style={{ fontWeight: 600 }}>{t.score}</td>
                        <td><button className="mini" aria-expanded={openTeam === `${run}:${i}`} onClick={() => setOpenTeam(openTeam === `${run}:${i}` ? null : `${run}:${i}`)}>Score details</button></td>
                      </tr>
                      {openTeam === `${run}:${i}` && <tr><td colSpan={5}>
                        {t.breakdown ? <div className="col" style={{ gap: 5, padding: 8 }}>
                          <b>{t.elapsedMs == null ? 'No elapsed time' : `${E.fmtDuration(t.elapsedMs)} elapsed`} · {t.hintsUsed} hints · {t.wrongTotal ?? 0} wrong answers · {t.pings ?? 0} pings</b>
                          {t.breakdown.map((b, j) => <div key={j} className="spread"><span>{b.label}</span><b>{b.pts > 0 ? '+' : ''}{b.pts}</b></div>)}
                          <div className="spread" style={{ borderTop: '1px solid var(--border)', paddingTop: 5 }}><b>Total</b><b>{t.score} pts</b></div>
                          <span className="muted">{t.tieBreak}</span>
                        </div> : <span className="muted">Detailed scoring was not saved for this earlier run.</span>}
                      </td></tr>}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
                <button className="mini" style={{ alignSelf: 'flex-start' }} onClick={() => downloadText(`${slug}-run-${run}-results.csv`, resultsCsv(r), 'text/csv')}>Download CSV</button>
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}
