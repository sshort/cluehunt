// /account/support/:id: a support visit (server/visits.ts). A site administrator says why, then reads
// one hunt for an hour. Nothing here is saved on the device or can change the game.
import { acceptedText } from '../shared/seal';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiFailure } from '../shared/api';
import { huntIssues } from '../shared/issues';
import { logStamp, runLogText } from '../shared/runLog';
import type { SupportVisit } from '../shared/supportVisit';
import type { Hunt, Stop } from '../shared/types';
import { Frame } from './Account';
import { useOrganiser } from './organiser';
import { ConfirmStep } from './SecondStep';

const BACK = '/account/admin/games';

/** Only once the second sign-in step is confirmed. */
export function SupportVisitPage() {
  const { who, check } = useOrganiser();
  const step = who && who !== 'offline' ? who.secondStep : undefined;
  if (step === 'done') return <Visit />;
  return <Frame title="Support visit">
    <Link to={BACK} className="small">← Games</Link>
    {who === undefined ? <span className="small muted">Loading…</span> : who === 'offline' ? <div className="err" role="alert">Can’t reach the hunt server right now.</div>
      : step === 'needed' ? <ConfirmStep onDone={check} />
      : <section className="card r16">{step ? <span>Support visits need a passkey. <Link to="/account/security">Add one under Your account</Link>, then come back.</span> : 'Only site administrators can make support visits.'}</section>}
  </Frame>;
}

function Visit() {
  const { id = '' } = useParams();
  const [visit, setVisit] = useState<SupportVisit | null | undefined>(undefined); // null: none open
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [ended, setEnded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [which, setWhich] = useState<'draft' | 'published'>('draft');
  const load = () => api.readVisit(id).then(setVisit, (e) => { setVisit(null); if (!(e instanceof ApiFailure && e.status === 404)) setError((e as Error).message); });
  useEffect(() => { void load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Its hour is up: take the hunt off the screen too.
  useEffect(() => {
    if (!visit) return;
    const t = setTimeout(() => { setVisit(null); setEnded(true); }, Math.max(0, new Date(visit.until).getTime() - Date.now()));
    return () => clearTimeout(t);
  }, [visit]);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const start = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api.startVisit(id, reason.trim()); setEnded(false); setReason(''); await load(); }); };
  const end = () => void run(async () => { await api.endVisit(id); setVisit(null); setEnded(true); });

  if (!visit) return <Frame title="Support visit">
    <Link to={BACK} className="small">← Games</Link>
    {error && <div className="err" role="alert">{error}</div>}
    {ended && <div className="note" role="status">The visit has ended.</div>}
    {visit === undefined ? <span className="small muted">Loading…</span> : <section className="card r16 col" style={{ gap: 10 }}>
      <h2>Open this hunt to help</h2>
      <span className="small muted" style={{ lineHeight: 1.5 }}>You’ll see its clues, answers and diagnostic log for an hour. You can’t change anything. Its organisation’s admins will see that you opened it, and the reason you give.</span>
      <form className="col" onSubmit={start}>
        <label className="lbl">Why do you need to open it?<textarea className="fld" rows={3} required minLength={10} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <button className="btn" disabled={busy || reason.trim().length < 10}>{busy ? 'Opening…' : 'Start the visit'}</button>
      </form>
    </section>}
  </Frame>;

  const hunt = which === 'published' && visit.published ? visit.published.hunt : visit.draft;
  const issues = huntIssues(hunt);
  return <Frame title={visit.title} width={860}>
    <Link to={BACK} className="small">← Games</Link>
    <div className="note spread wrap" role="status" style={{ gap: 10 }}>
      <span className="grow" style={{ minWidth: 200, overflowWrap: 'anywhere' }}><b>Support visit: read-only, until {new Date(visit.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.</b> {visit.org} can see that you opened it, and why: “{visit.reason}”</span>
      <button type="button" className="mini" disabled={busy} onClick={end}>End visit</button>
    </div>
    {error && <div className="err" role="alert">{error}</div>}
    {visit.published && <label className="lbl">Version<select className="fld" value={which} onChange={(e) => setWhich(e.target.value as typeof which)}><option value="draft">Draft, as last saved</option><option value="published">Published version {visit.published.version}, what players have</option></select></label>}
    <section className="card r16 col" aria-label="Issues" style={{ gap: 6 }}>
      <h2>Issues</h2>
      {issues.length ? <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.5 }}>{issues.map((i, n) => <li key={n} className="small">{i.text}</li>)}</ul> : <span className="small muted">The Builder’s checks find nothing wrong.</span>}
    </section>
    <section className="card r16 col" aria-label="Checkpoints" style={{ gap: 0 }}>
      <h2>Checkpoints</h2>
      {hunt.stops.map((s, n) => <Checkpoint key={s.id} n={n + 1} stop={s} />)}
    </section>
    <section className="card r16 col" aria-label="Diagnostic log" style={{ gap: 6 }}>
      <h2>Diagnostic log</h2>
      <div className="col small" style={{ gap: 6, maxHeight: 320, overflowY: 'auto' }}>
        {!visit.log.length && <span className="muted">Nothing yet</span>}
        {visit.log.map((e) => <span key={e.id} style={{ overflowWrap: 'anywhere' }}><span className="muted">{logStamp(e.at)}</span> {runLogText(e)}</span>)}
      </div>
    </section>
    <Raw label="Everything else in this hunt" value={rest(hunt)} />
  </Frame>;
}

/** The hunt without its checkpoints. */
const rest = ({ stops: _, ...h }: Hunt) => h;

function Raw({ label, value }: { label: string; value: unknown }) {
  return <details>
    <summary className="small" style={{ cursor: 'pointer' }}>{label}</summary>
    <pre style={{ fontSize: 12, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: '8px 0 0' }}>{JSON.stringify(value, (_, v) => (typeof v === 'string' && v.startsWith('data:') ? `${v.slice(0, 40)}…` : v), 2)}</pre>
  </details>;
}

function Checkpoint({ n, stop: s }: { n: number; stop: Stop }) {
  const rows: [string, ReactNode][] = [
    ['Clue', s.clue], ['Answer', s.answer && `${acceptedText(s.answer)}${s.answer.prompt ? ` (${s.answer.prompt})` : ''}`], ['Code', s.code],
    ['Instruction', s.instruction], ['Hints', s.hints.filter(Boolean).join(' · ')], ['Hidden', s.findMe], ['Backup spot', s.backupSpot],
    ['Digit', s.digit], ['Letter', s.letter],
  ];
  return <div className="col" style={{ gap: 6, padding: '12px 0', borderTop: '1px solid var(--line)' }}>
    <b style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{n}. {s.name} <span className="small muted">{[s.type, s.location, s.zone].filter(Boolean).join(' · ')}</span></b>
    <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'max-content minmax(0, 1fr)', gap: '4px 12px', fontSize: 14, lineHeight: 1.45 }}>
      {rows.filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt className="muted">{k}</dt><dd style={{ margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{v}</dd></div>)}
    </dl>
    {s.spotPhoto && <img src={s.spotPhoto} alt={`Where ${s.name} is hidden`} style={{ maxWidth: 240, borderRadius: 8 }} />}
    <Raw label="All its settings" value={s} />
  </div>;
}
