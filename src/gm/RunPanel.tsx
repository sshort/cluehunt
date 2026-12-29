// The top of the Games Master's console: where the hunt is (not started, live, paused, ended)
// in big type, the clock, and the one thing to press next, big enough to find on a phone.
import { Link } from 'react-router-dom';
import * as E from '../shared/engine';
import { unassignedTeams } from '../shared/clueSets';
import { useOrgLinks } from '../play/GameRoutes';
import { allTeamStates, gm, isSoloCode, useDB, useNow, useOpenGame, waitingToStart } from '../shared/store';
import { ALONE, ONE_ADULT } from '../shared/young';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Why the next start can't happen yet: teams or solo players still to be given a Builder team. */
function needsTeams(missing: { code: string }[]) {
  if (!missing.length) return 'Wait for a team to join with its team code';
  const solo = missing.filter((t) => isSoloCode(t.code)).length;
  const teams = missing.length - solo;
  return [teams && `${plural(teams, 'team')} need${teams === 1 ? 's' : ''} a Builder team`, solo && `${plural(solo, 'solo player')} need${solo === 1 ? 's' : ''} a team`].filter(Boolean).join(' · ');
}

export function RunPanel({ newRun, resetting }: { newRun: () => void; resetting: boolean }) {
  const O = useOrgLinks();
  const db = useDB();
  const now = useNow(1000);
  const { hunt, session, states } = allTeamStates(db, 'live');
  const day = E.eventDay(hunt, db.events);
  const young = useOpenGame().cloud?.young;
  const started = session.wavesStarted.size > 0;
  const finished = states.filter((s) => s.finished).length;
  const players = db.players.filter((p) => states.some((s) => s.team.id === p.teamId)).length;
  const firstStart = started ? Math.min(...session.wavesStarted.values()) : 0;
  const latest = [...session.wavesStarted.entries()].sort((a, b) => b[0] - a[0])[0];
  const left = latest && day.timeLimitMin && !session.ended ? latest[1] + day.timeLimitMin * 60_000 - now : null;

  // What can start next. Waves on: the next wave with someone in it (wave 1 can always start, even
  // before anyone joins). Waves off: everyone waiting, together.
  let start: { label: string; go: () => void; blocked: string; title?: string } | null = null;
  if (!session.ended) {
    if (day.waves) {
      const waves = [...new Set([...(started ? [] : [1]), ...db.teams.filter((t) => t.session === 'live').map((t) => t.wave)])].sort((a, b) => a - b);
      const next = waves.find((w) => !session.wavesStarted.has(w) && (!hunt.clueSets?.length || db.teams.some((t) => t.session === 'live' && t.wave === w && db.players.some((p) => p.teamId === t.id))));
      if (next !== undefined) {
        const inWave = db.teams.filter((t) => t.session === 'live' && t.wave === next && db.players.some((p) => p.teamId === t.id));
        const missing = unassignedTeams(hunt, inWave);
        const ready = !hunt.clueSets?.length || (inWave.length > 0 && missing.length === 0);
        start = { label: `Start wave ${next}${inWave.length ? ` (${plural(inWave.length, 'team')})` : ''}`, go: () => gm.startWave(next), blocked: ready ? '' : needsTeams(missing) };
      }
    } else {
      const { joined, blocked } = waitingToStart(db);
      const needs = hunt.clueSets?.length ? (!started && !joined && !blocked.length ? needsTeams([]) : blocked.length ? needsTeams(blocked) : '') : '';
      if (!started) start = { label: 'Start the hunt', go: () => gm.startWaiting(), blocked: needs, title: states.length ? undefined : 'Nobody has joined yet. Anyone who joins after this starts straight away.' };
      else if (joined) start = { label: `Start ${plural(joined, 'late team')}`, go: () => gm.startWaiting(), blocked: '' };
      else if (needs) start = { label: 'Start late teams', go: () => undefined, blocked: needs };
    }
  }

  // The young people setting: nobody starts alone, and a second adult is needed (or asked for).
  const oneAdult = !!young && young.adults < 2 && !started && !session.ended;
  const alone = !!young && db.teams.some((t) => t.session === 'live' && isSoloCode(t.code) && !session.wavesStarted.has(t.wave) && db.players.some((p) => p.teamId === t.id));
  const held = !start ? '' : oneAdult && young!.second === 'block' ? ONE_ADULT : alone ? ALONE : '';
  if (start && held) start = { ...start, blocked: held };

  const status = session.ended ? 'ended' : session.paused ? 'paused' : started ? 'live' : 'waiting';
  const word = { ended: 'Ended', paused: 'Paused', live: 'Live', waiting: 'Not started' }[status];
  const clock = started
    ? [`Started ${E.fmtClock(firstStart)}`, session.endedAt ? `ended ${E.fmtClock(session.endedAt)} after ${Math.max(0, Math.round((session.endedAt - firstStart) / 60_000))} min` : `${Math.round((now - firstStart) / 60_000)} min in`, day.waves && latest && latest[0] > 1 ? `wave ${latest[0]} started ${E.fmtClock(latest[1])}` : ''].filter(Boolean).join(' · ')
    : '';
  const facts = status === 'waiting'
    ? states.length
      ? `${plural(states.length, 'team')} · ${plural(players, 'player')} joined. Their phones say “waiting to start” until you press Start.`
      : 'Nobody has joined yet. Show the Join QR. Anyone who joins after you start begins straight away.'
    : status === 'ended'
      ? session.revealed ? `Results revealed. ${plural(finished, 'team')} finished.` : `${plural(finished, 'team')} finished. Reveal results puts the winners on every phone.`
      : [status === 'paused' ? 'Every phone shows the hunt as paused' : '', finished ? `${plural(finished, 'team')} finished` : ''].filter(Boolean).join(' · ');

  const startBtn = start && <button className="run-go brass" onClick={start.go} disabled={!!start.blocked} title={held ? held : start.blocked ? 'Everyone starting needs a team first: put solo players in a team, and choose the version each team plays (Teams).' : start.title}>{start.label}</button>;
  return (
    <section className={`run-panel ${status}`} aria-label="Hunt status">
      <div className="run-info">
        <div className="run-word" role="status"><span className="run-dot" aria-hidden />{word}</div>
        {clock && <div className="run-clock">{clock}{left !== null && <b className={left <= 15 * 60_000 ? 'run-late' : undefined}> · {left > 0 ? `${Math.ceil(left / 60_000)} min left` : 'time’s up'}</b>}</div>}
        {facts && <div className="run-facts">{facts}</div>}
        {start?.blocked && <Link to={held === ONE_ADULT ? O.build('sharing') : O.gm('teams')} className="run-blocked">{start.blocked} →</Link>}
        {oneAdult && young!.second === 'warn' && <Link to={O.build('sharing')} className="run-blocked">Only one adult can run this hunt. Add a second in Builder → Settings → Sharing →</Link>}
      </div>
      <div className="run-actions">
        {status === 'waiting' && startBtn}
        {status === 'live' && <>
          {startBtn}
          <button className="run-btn" onClick={() => gm.pause()}>Pause all</button>
          <button className="run-btn" onClick={() => confirm('End the hunt for everyone?') && gm.end()}>End hunt</button>
        </>}
        {status === 'paused' && <>
          <button className="run-go" onClick={() => gm.resume()}>Resume the hunt</button>
          <button className="run-btn" onClick={() => confirm('End the hunt for everyone?') && gm.end()}>End hunt</button>
        </>}
        {status === 'ended' && <>
          <button className="run-btn" title="Ended by mistake? Every phone carries on where it was." onClick={() => confirm('Undo End hunt?\n\nThe same run carries on: teams keep their progress and phones can play again.') && gm.undoEnd()}>Undo end</button>
          {!session.revealed && <button className="run-go brass" onClick={() => gm.reveal()}>Reveal results</button>}
          <button className={session.revealed ? 'run-go' : 'run-btn'} disabled={resetting} onClick={newRun}>{resetting ? 'Starting…' : 'Start a new run'}</button>
        </>}
      </div>
    </section>
  );
}
