import { useState } from 'react';
import { IconLock } from '../components/Icons';
import * as E from '../shared/engine';
import { allTeamStates, useDB, useFeatures, useMe, useNow } from '../shared/store';
import { FeatureGate, PlayShell } from './PlayShell';

export function Ranks() {
  return (
    <FeatureGate on={useFeatures().leaderboard}>
      <PlayShell>
        <RanksBody />
      </PlayShell>
    </FeatureGate>
  );
}

function hhmm(t: number) {
  return E.fmtClock(t);
}

export interface StandingRow { key: string; rank: number; name: string; meta: string; pts: number; mine: boolean }

/** The leaderboard's rows for this player's session, and whether the top three are hidden for now. */
export function useStandings(view: 'teams' | 'players') {
  const db = useDB();
  const me = useMe()!;
  const now = useNow(5000);
  const { hunt, session, states } = allTeamStates(db, me.team.session);
  const hidden = !session.revealed && hhmm(now) >= hunt.hideTopAfter;

  const teamRows = E.rankTeams(states.filter((s) => s.started || s.team.id === me.team.id), now).map(({ st, rank }) => ({
    key: st.team.id,
    rank,
    name: st.team.name + (st.team.id === me.team.id ? ' (you)' : ''),
    meta: `${st.finished ? 'Finished' : `Checkpoint ${E.stopLabel(hunt, st.index)}`} · ${st.digits.length} digit${st.digits.length === 1 ? '' : 's'} · ${st.hintsUsed} hint${st.hintsUsed === 1 ? '' : 's'}`,
    pts: st.score,
    mine: st.team.id === me.team.id,
  }));
  const playerRows = E.rankPlayers(hunt, db.players, db.teams, db.events, me.team.session).map((r, i) => ({
    key: r.player.id,
    rank: i + 1,
    name: r.player.name + (r.player.id === me.player.id ? ' (you)' : ''),
    meta: `${r.team.name} · ${r.solves} solved · ${r.hints} hint${r.hints === 1 ? '' : 's'}`,
    pts: r.pts,
    mine: r.player.id === me.player.id,
  }));
  return { hunt, session, hidden, rows: view === 'teams' ? teamRows : playerRows };
}

/** Leaderboard rows; with `limit`, the top few plus this player's own row if it's further down. */
export function StandingsList({ rows, hidden, limit }: { rows: StandingRow[]; hidden: boolean; limit?: number }) {
  const shown = limit === undefined ? rows : rows.filter((r, i) => i < limit || r.mine);
  return (
    <ol className="col" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {shown.map((r) => {
        const masked = hidden && r.rank <= 3 && !r.mine;
        return (
          <li key={r.key} style={{ display: 'flex', alignItems: 'center', gap: 12, borderRadius: 12, padding: '10px 12px', background: r.mine ? 'var(--tint)' : '#fff', border: `1px solid ${r.mine ? 'var(--green)' : 'var(--border)'}` }}>
            <span className="display" style={{ width: 28, fontSize: 18, textAlign: 'center' }}>{r.rank}</span>
            <div className="grow col" style={{ gap: 2 }}>
              <span style={{ fontSize: 15, fontWeight: 600 }}>{masked ? 'Hidden until the toast' : r.name}</span>
              <span className="small muted">{masked ? '—' : r.meta}</span>
            </div>
            <span style={{ fontSize: 15, fontWeight: 600 }}>{masked ? '•••' : r.pts}</span>
          </li>
        );
      })}
    </ol>
  );
}

function RanksBody() {
  const [view, setView] = useState<'teams' | 'players'>('teams');
  const { hunt, session, hidden, rows } = useStandings(view);

  return (
    <div className="phone-body">
      <h1 className="display" style={{ fontSize: 26 }}>Leaderboard</h1>
      <div role="group" aria-label="Ranking view" className="segmented">
        <button aria-pressed={view === 'teams'} onClick={() => setView('teams')}>Teams</button>
        <button aria-pressed={view === 'players'} onClick={() => setView('players')}>Players</button>
      </div>
      <div className="small muted">Ranked by points. Fastest time breaks a tie, then fewest hot-or-cold pings. Hints cost points.</div>
      <StandingsList rows={rows} hidden={hidden} />
      <div className="note" style={{ alignItems: 'center' }}>
        <IconLock size={18} />
        {session.revealed ? 'Results revealed. Congratulations to the winners!' : `Top three are hidden after ${hunt.hideTopAfter} and revealed at the toast.`}
      </div>
    </div>
  );
}
