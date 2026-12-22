// Builder → Checkpoints: the hunt's goal at a glance. What teams open at the end, with what,
// which checkpoints give the pieces, and whether it all adds up.
import { Link } from 'react-router-dom';
import { goalProblems, goalSummary, huntGoal } from '../shared/goal';
import type { Hunt } from '../shared/types';
import { useOrgLinks } from '../play/GameRoutes';

/** The goal in one line, above the checkpoint editor: what opens it, where its pieces come from, and whether it adds up. */
export function GoalLine({ hunt }: { hunt: Hunt }) {
  const O = useOrgLinks();
  const g = huntGoal(hunt);
  const problems = goalProblems(hunt);
  const pieces = g.kind === 'lock' ? g.pieces : g.word?.pieces ?? [];
  const nums = pieces.map((p) => String(p.index + 1));
  return (
    <section aria-label="The hunt’s goal" className="row wrap" style={{ gap: '4px 14px', fontSize: 13, color: 'var(--body)' }}>
      <b>Goal</b>
      <span>{g.kind === 'finish' ? 'No lock at the end' : <>{g.lock ? 'Real' : 'On-phone'} {g.type.name}{g.code && <> opens with <b style={{ letterSpacing: '.08em' }}>{g.code}</b></>}</>}{nums.length > 0 && `, from checkpoint${nums.length > 1 ? 's' : ''} ${nums.length > 1 ? `${nums.slice(0, -1).join(', ')} and ${nums.at(-1)}` : nums[0]}`}</span>
      {problems.length ? <span className="err" title={problems.join(' ')}>{problems.length === 1 ? problems[0] : `${problems.length} things to fix`}</span> : <span style={{ color: 'var(--green-hover)', fontWeight: 600 }}>Adds up</span>}
      <Link to={O.build('goal')} style={{ fontWeight: 600 }}>Change</Link>
    </section>
  );
}

export function GoalCard({ hunt, onOpenStop }: { hunt: Hunt; onOpenStop: (id: string) => void }) {
  const O = useOrgLinks();
  const g = huntGoal(hunt);
  const lines = goalSummary(hunt);
  const problems = goalProblems(hunt);
  const icon = g.kind === 'finish' ? '🏁' : g.type.icon;
  const head = g.kind === 'finish' ? 'No lock at the end'
    : `${g.lock ? 'Real' : 'On-phone'} ${g.type.name} · ${g.opensWith === 'word' ? 'letters' : 'digits'}`;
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
        <Link className="mini" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} to={O.build('goal')}>Change the goal</Link>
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
