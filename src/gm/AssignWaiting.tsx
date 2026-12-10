// The Games Master console's reminder, in a hunt with Builder teams: everyone who has joined
// needs a Builder team before their wave starts (Start wave stays locked till then). Solo players
// are put in a team here, and teams that joined with a code nobody linked get one to play.
import { Link } from 'react-router-dom';
import { unassignedTeams } from '../shared/clueSets';
import * as E from '../shared/engine';
import { isSoloCode, liveHunt, update, useDB } from '../shared/store';
import { useOrgLinks } from '../play/GameRoutes';
import { useTeamMoves } from './teamMoves';

export function AssignWaiting() {
  const db = useDB();
  const O = useOrgLinks();
  const hunt = liveHunt(db);
  const clueSets = hunt.clueSets ?? [];
  const started = E.sessionState(db.events, 'live').wavesStarted;
  const { move, intoNewTeam, moving, error } = useTeamMoves();
  if (!clueSets.length) return null;
  const live = db.teams.filter((t) => t.session === 'live' && !t.bot);
  const waiting = unassignedTeams(hunt, live.filter((t) => !started.has(t.wave) && db.players.some((p) => p.teamId === t.id)));
  if (!waiting.length) return null;
  const names = clueSets.map((s) => s.name).join(' or ');
  const targets = live.filter((t) => !isSoloCode(t.code) && t.clueSetId);
  const builderTeam = (id?: string) => clueSets.find((s) => s.id === id)?.name;
  return (
    <section role="alert" aria-label="Players waiting for a team" style={{ background: 'var(--warn-bg)', color: 'var(--brass-text)', padding: '12px 24px', fontSize: 13, lineHeight: 1.45 }}>
      <div style={{ maxWidth: 1100, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span><b style={{ fontWeight: 700 }}>Put everyone in a team before their wave starts.</b> This hunt’s clues come in team versions ({names}). Someone with no team has no version to play, so their wave can’t start until you choose one.</span>
        {waiting.map((t) => {
          const players = db.players.filter((p) => p.teamId === t.id);
          if (isSoloCode(t.code)) return players.map((p) => (
            <div key={p.id} className="row wrap" style={{ gap: 10, alignItems: 'center', color: 'var(--ink)' }}>
              <span style={{ minWidth: 140 }}><b>{p.name}</b> <span className="muted">· solo · wave {t.wave}</span></span>
              <select className="fld sm" style={{ height: 32, width: 'auto' }} aria-label={`Put ${p.name} in a team`} value="" disabled={!!moving}
                onChange={(e) => { const v = e.target.value; if (v.startsWith('new:')) void intoNewTeam(p, t, v.slice(4)); else if (v) void move(p, v); }}>
                <option value="">{moving === p.id ? 'Moving…' : 'Put in a team…'}</option>
                {targets.length > 0 && <optgroup label="Join a team">{targets.map((x) => <option key={x.id} value={x.id}>{x.name}{builderTeam(x.clueSetId) !== x.name ? ` (plays ${builderTeam(x.clueSetId)})` : ''}{started.has(x.wave) ? ' · already playing' : ''}</option>)}</optgroup>}
                <optgroup label="Start a new team">{clueSets.map((s) => <option key={s.id} value={`new:${s.id}`}>New team: {s.name}</option>)}</optgroup>
              </select>
            </div>
          ));
          return (
            <div key={t.id} className="row wrap" style={{ gap: 10, alignItems: 'center', color: 'var(--ink)' }}>
              <span style={{ minWidth: 140 }}><b>{t.name}</b> <span className="muted">· {players.length} player{players.length === 1 ? '' : 's'} · wave {t.wave}</span></span>
              <select className="fld sm" style={{ height: 32, width: 'auto' }} aria-label={`Which version ${t.name} plays`} value="" onChange={(e) => { const id = e.target.value; if (id) update((d) => { d.teams.find((x) => x.id === t.id)!.clueSetId = id; }); }}>
                <option value="">Plays which version…</option>
                {clueSets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          );
        })}
        {error && <span className="err" role="alert">{error}</span>}
        <Link to={O.gm('teams')} className="small" style={{ color: 'var(--brass-text)', fontWeight: 600 }}>All teams and players →</Link>
      </div>
    </section>
  );
}
