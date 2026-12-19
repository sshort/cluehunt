// "Checkpoint done": the page between a solved checkpoint and the next clue. It shows
// what the checkpoint was worth, the team's score, any cryptex digit and instruction,
// the leaderboard so far, and the answers this player has given.
import { Link, Navigate } from 'react-router-dom';
import { Celebration } from '../components/Celebration';
import { IconBulb, IconCheck } from '../components/Icons';
import * as E from '../shared/engine';
import { featuresOf } from '../shared/features';
import { teamState, useDB, useMe } from '../shared/store';
import { useGameLinks } from './GameRoutes';
import { PlayShell } from './PlayShell';
import { StandingsList, useStandings } from './Ranks';

export function Done() {
  return (
    <PlayShell>
      <DoneBody />
    </PlayShell>
  );
}

function DoneBody() {
  const L = useGameLinks();
  const db = useDB();
  const me = useMe()!;
  const { hunt, st } = teamState(db, me.team);
  const f = featuresOf(hunt);
  const last = st.solved.at(-1);
  const stop = last && hunt.stops.find((s) => s.id === last.stopId);
  // Solved a checkpoint the Games Master checks: the clue page waits for their approval.
  if (!last || !stop || st.awaiting) return <Navigate to={L.play('clue')} replace />;

  const lines = st.breakdown.filter((b) => b.stopId === stop.id);
  const net = lines.reduce((a, b) => a + b.pts, 0);
  const slots = E.digitSlots(hunt);
  const digit = st.digits.find((d) => d.stop.id === stop.id);
  const letter = st.letters.find((l) => l.stop.id === stop.id);
  const by = last.by && last.by !== me.player.id ? db.players.find((p) => p.id === last.by)?.name : null;
  const next = st.finished ? 'See how you did' : st.index === E.finaleIndex(hunt) ? 'On to the final clue' : 'Next clue';

  return (
    <div className="phone-body" style={{ gap: 14 }}>
      <Celebration id={`${me.team.id}:${me.team.session}:${stop.id}`} big={st.finished} />
      <section className="card r16" style={{ gap: 10, background: 'var(--ink)', color: 'var(--bg)', border: 0 }}>
        <div className="eyebrow" style={{ color: 'var(--brass)' }}>CHECKPOINT {E.stopLabel(hunt, last.index)} OF {hunt.stops.length} DONE</div>
        <h1 className="display" style={{ fontSize: 26 }}>{stop.name}</h1>
        <span className="small" style={{ color: '#C9D0CB' }}>
          {by ? `Solved by ${by}` : 'Solved'}{last.viaGm ? ' with the Games Master’s help' : ''} in {E.fmtDuration(last.timeTakenMs)}.
        </span>
        <div className="col" style={{ gap: 4, fontSize: 14 }}>
          {lines.map((b, i) => (
            <div key={i} className="spread"><span>{b.label}</span><b style={{ color: b.pts < 0 ? '#F4C7B8' : 'var(--brass)' }}>{b.pts > 0 ? '+' : ''}{b.pts}</b></div>
          ))}
          <div className="spread" style={{ borderTop: '1px solid #34413A', paddingTop: 6, fontWeight: 600 }}>
            <span>This checkpoint</span><span>{net > 0 ? '+' : ''}{net} pts</span>
          </div>
          <div className="spread" style={{ fontWeight: 600 }}><span>{me.team.name} total</span><span>{st.score} pts</span></div>
        </div>
        {letter && (
          <div className="spread" style={{ background: '#34413A', borderRadius: 12, padding: '10px 12px' }}>
            <span>{E.finaleOpensWithWord(hunt) ? `Letter ${st.letters.indexOf(letter) + 1} of ${hunt.stops.filter(E.hasLetter).length} for the ${E.lockName(hunt)}` : `${E.mysteryTitle(hunt)}: letter ${st.letters.indexOf(letter) + 1} of ${hunt.stops.filter(E.hasLetter).length}`}</span>
            <b className="display" style={{ fontSize: 24, color: 'var(--brass)' }}>{letter.letter}</b>
          </div>
        )}
        {digit && (
          <div className="spread" style={{ background: '#34413A', borderRadius: 12, padding: '10px 12px' }}>
            <span>Digit {slots.findIndex((s) => s.s.id === stop.id) + 1} of {slots.length} for the {E.lockName(hunt)}</span>
            <b className="display" style={{ fontSize: 24, color: 'var(--brass)' }}>{digit.digit}</b>
          </div>
        )}
      </section>

      {stop.instruction && <div className="note"><IconBulb size={18} style={{ flex: 'none', marginTop: 1 }} />{stop.instruction}</div>}

      <Link to={L.play('clue')} className="btn big">{next}</Link>

      {f.leaderboard && <Standings />}
      <YourAnswers />
    </div>
  );
}

function Standings() {
  const L = useGameLinks();
  const { rows, hidden } = useStandings('teams');
  if (rows.length < 2) return null;
  return (
    <section className="col" style={{ gap: 8 }}>
      <div className="spread" style={{ alignItems: 'baseline' }}>
        <h2 style={{ fontSize: 15, fontWeight: 600 }}>Leaderboard</h2>
        <Link to={L.play('ranks')} className="small">See it all</Link>
      </div>
      <StandingsList rows={rows} hidden={hidden} limit={3} />
    </section>
  );
}

/** Every answer this player has typed (or photo they picked), newest first, right or wrong. */
function YourAnswers() {
  const db = useDB();
  const me = useMe()!;
  const { hunt } = teamState(db, me.team);
  const at = new Map(hunt.stops.map((s, i) => [s.id, { s, i }]));
  const answers = db.events
    .filter((e) => e.playerId === me.player.id && e.session === me.team.session && e.stopId && at.has(e.stopId)
      && ((e.kind === 'solved' && typeof e.data?.input === 'string') || (e.kind === 'wrong' && (typeof e.data?.input === 'string' || e.data?.photo !== undefined))))
    .reverse();
  if (!answers.length) return null;
  return (
    <section className="col" style={{ gap: 8 }}>
      <h2 style={{ fontSize: 15, fontWeight: 600 }}>Your answers</h2>
      <ol className="col" style={{ listStyle: 'none', margin: 0, padding: 0, gap: 6 }}>
        {answers.map((e) => {
          const { s, i } = at.get(e.stopId!)!;
          const right = e.kind === 'solved';
          return (
            <li key={e.id} className="spread" style={{ gap: 10, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, padding: '8px 12px', fontSize: 14 }}>
              <span className="col" style={{ gap: 2 }}>
                <span>{typeof e.data?.input === 'string' ? `“${e.data.input}”` : 'A wrong photo'}</span>
                <span className="small muted">Checkpoint {E.stopLabel(hunt, i)} · {s.name} · {E.fmtClock(e.t)}</span>
              </span>
              {right
                ? <span style={{ color: 'var(--green-hover)', display: 'flex', alignItems: 'center', gap: 4, fontWeight: 600 }}><IconCheck size={16} />Right</span>
                : <span style={{ color: 'var(--error)', fontWeight: 600 }}>Wrong</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
