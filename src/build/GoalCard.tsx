// Builder → Checkpoints: the hunt's goal at a glance. What teams open at the end, with what,
// which checkpoints give the pieces, and whether it all adds up.
import { Link } from 'react-router-dom';
import { goalProblems, goalSummary, huntGoal } from '../shared/goal';
import type { Hunt } from '../shared/types';
import { useOrgLinks } from '../play/GameRoutes';

export function GoalCard({ hunt, onOpenFinale, onOpenStop }: { hunt: Hunt; onOpenFinale: () => void; onOpenStop: (id: string) => void }) {
  const O = useOrgLinks();
  const g = huntGoal(hunt);
  const lines = goalSummary(hunt);
  const problems = goalProblems(hunt);
  const icon = g.kind === 'finish' ? '🏁' : g.lock ? (g.device === 'padlock' ? '🔒' : '🔐') : '📱';
  const head = g.kind === 'finish' ? 'No lock at the end'
    : `${g.lock ? 'Real' : 'On-phone'} ${g.device} · ${g.opensWith === 'word' ? 'letters' : 'digits'}`;
  const chips = g.kind === 'lock' ? g.pieces : g.word?.pieces ?? [];
  return (
    <section className="card r16" aria-label="The hunt’s goal" style={{ gap: 8, padding: '14px 18px' }}>
      <div className="row wrap" style={{ gap: '6px 10px', alignItems: 'center' }}>
        <span aria-hidden style={{ fontSize: 18 }}>{icon}</span>
        <b style={{ fontSize: 15 }}>The goal</b>
        <span className="tag" style={{ textTransform: 'none', letterSpacing: 0 }}>{head}</span>
        {g.code && <span style={{ background: 'var(--ink)', color: 'var(--bg)', borderRadius: 8, padding: '3px 10px', fontWeight: 700, letterSpacing: '.12em', fontSize: 14 }} title={g.opensWith === 'word' ? 'The word that opens it' : 'The code that opens it'}>{g.code}</span>}
        <span className={problems.length ? 'small err' : 'small'} style={problems.length ? undefined : { color: 'var(--green-hover)', fontWeight: 600 }}>{problems.length ? `⚠ ${problems.length === 1 ? '1 thing' : `${problems.length} things`} to fix` : '✓ Adds up'}</span>
        <span className="grow" />
        {g.kind === 'lock'
          ? <button type="button" className="mini" onClick={onOpenFinale}>Change the finale</button>
          : <Link className="mini" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} to={O.build('features')}>Add a cryptex finale</Link>}
        {(g.opensWith === 'word' || g.word || hunt.mysteryWord) && <Link className="mini" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} to={O.build('word')}>Mystery word</Link>}
      </div>
      <div className="small" style={{ lineHeight: 1.5 }}>{lines.join(' ')}</div>
      {chips.length > 0 && (
        <div className="row wrap" style={{ gap: 6 }} aria-label="Where the pieces come from">
          {chips.map((p) => (
            <button key={p.stopId} type="button" className="chip" style={{ padding: '3px 9px' }} title={`Checkpoint ${p.index + 1}: ${hunt.stops[p.index].name}`} onClick={() => onOpenStop(p.stopId)}>
              {p.index + 1} → <b>{p.piece || '?'}</b>
            </button>
          ))}
        </div>
      )}
      {problems.length > 0 && <ul className="small err" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.45 }}>{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
    </section>
  );
}
