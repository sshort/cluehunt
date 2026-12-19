import { useState } from 'react';
import { Link } from 'react-router-dom';
import { featuresOf } from '../shared/features';
import * as E from '../shared/engine';
import { gm, isSoloCode, liveHunt, uid, update, useDB } from '../shared/store';
import type { Team } from '../shared/types';
import { useOrgLinks } from '../play/GameRoutes';
import { GmPage } from './GmShell';
import { teamCode, useTeamMoves } from './teamMoves';

/** Teams and their join codes belong to the current run, not the hunt draft. */
export function Teams() {
  const db = useDB();
  const O = useOrgLinks();
  const teamsOn = featuresOf(liveHunt(db)).teams;
  const clueSets = liveHunt(db).clueSets ?? [];
  const started = E.sessionState(db.events, 'live').wavesStarted;
  const wavesOn = E.eventDay(liveHunt(db), db.events).waves;
  const [name, setName] = useState('');
  const [pickedWave, setWave] = useState(1);
  // Waves off: a new team is in the wave running (or the first), so it starts as it joins.
  const wave = wavesOn ? pickedWave : Math.max(1, ...started.keys());
  const { move, intoNewTeam, moving, error, setError } = useTeamMoves();
  const live = db.teams.filter((t) => t.session === 'live' && !t.bot);
  const add = () => {
    if (!name.trim()) return;
    update((d) => d.teams.push({ id: uid('t'), name: name.trim(), code: teamCode(name), wave, session: 'live' }));
    setName('');
  };
  // Printed join codes nobody has used yet in this run: their teams appear when the first player joins.
  const unused = (liveHunt(db).joinCodes ?? []).filter((c) => !db.teams.some((t) => t.session === 'live' && E.normalizeCode(t.code) === E.normalizeCode(c.code)));
  const builderTeam = (id?: string) => clueSets.find((s) => s.id === id)?.name;
  const removeTeam = async (t: Team) => {
    const n = db.players.filter((p) => p.teamId === t.id).length;
    if (!confirm(n
      ? `Remove ${t.name} and its ${n} player${n === 1 ? '' : 's'}? Their phones go back to the join screen. To keep them playing, move them to another team first.`
      : `Remove ${t.name}? Its code ${t.code} stops working${(liveHunt(db).joinCodes ?? []).some((c) => E.normalizeCode(c.code) === E.normalizeCode(t.code)) ? ' until someone joins with it again' : ''}.`)) return;
    setError('');
    const err = await gm.removeTeam(t.id);
    if (err) setError(err);
  };
  return <GmPage title="Teams" actions={<Link className="ghost" to={`${O.gm('print')}?pack=player`}>Print team cards</Link>}>
    <div className="col" style={{ maxWidth: 960, gap: 16 }}>
      {!teamsOn && <div className="note">Teams are switched off in the published hunt. Everyone joins solo; publish a hunt with Teams enabled to use these codes.</div>}
      <section className="card flush r16">
        <div className="spread" style={{ padding: '16px 16px 8px' }}><h2 style={{ fontSize: 16, fontWeight: 600 }}>Teams</h2><span className="small muted">Codes go on the team cards</span></div>
        {clueSets.length > 0 && <p className="small muted" style={{ padding: '0 16px 8px' }}>This hunt has Builder teams with their own clues and pictures. Choose which one each team plays, and put every solo player in a team, {wavesOn ? 'before its wave starts: a wave can’t start until everyone in it has a Builder team.' : 'before the hunt starts: it can’t start until everyone has a Builder team.'}</p>}
        {error && <div className="err" role="alert" style={{ margin: '0 16px 8px' }}>{error}</div>}
        {unused.length > 0 && <p className="small muted" style={{ padding: '0 16px 8px' }}>Printed codes not used yet (each becomes a team when its first player joins): {unused.map((c) => `${c.label} · ${c.code}`).join(', ')}</p>}
        <div className="scroll-x">
          <table>
            <thead><tr><th>Team</th><th>Code</th>{wavesOn && <th>Wave</th>}{clueSets.length > 0 && <th>Plays</th>}<th>Players</th><th></th></tr></thead>
            <tbody>{live.map((t) => <tr key={t.id}>
              <td><b style={{ fontWeight: 600 }}>{t.name}</b>{isSoloCode(t.code) && clueSets.length > 0 && !started.has(t.wave) && <div className="small" style={{ color: 'var(--brass-text)' }}>Joined solo: put them in a team. {wavesOn ? 'Their wave' : 'They'} can’t start until you do.</div>}</td>
              <td style={{ letterSpacing: '.06em' }}>{t.code}</td>
              {wavesOn && <td><select className="fld sm" style={{ width: 80, height: 34 }} value={t.wave} onChange={(e) => update((d) => { d.teams.find((x) => x.id === t.id)!.wave = +e.target.value; })}>
                {[1, 2, 3, 4].map((w) => <option key={w} value={w}>{w}</option>)}
              </select></td>}
              {clueSets.length > 0 && <td><select className="fld sm" value={t.clueSetId ?? ''} disabled={started.has(t.wave)} onChange={(e) => update((d) => { d.teams.find((x) => x.id === t.id)!.clueSetId = e.target.value || undefined; })}>
                <option value="">Choose a Builder team</option>
                {t.clueSetId && !clueSets.some((s) => s.id === t.clueSetId) && <option value={t.clueSetId}>Removed in the Builder: plays the defaults</option>}
                {clueSets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select></td>}
              <td>{(() => {
                const players = db.players.filter((p) => p.teamId === t.id);
                if (!players.length) return <span className="muted">—</span>;
                if (started.has(t.wave)) return <span className="muted">{players.map((p) => p.name).join(', ')}</span>;
                // Any other real team, even one already playing: a player who hasn't started brings no progress.
                const targets = live.filter((x) => x.id !== t.id && !isSoloCode(x.code));
                // Joined solo: also offer each Builder team as a new live team named after it.
                const fresh = isSoloCode(t.code) ? clueSets : [];
                return <div className="col" style={{ gap: 4 }}>{players.map((p) => <div key={p.id} className="row" style={{ gap: 8 }}>
                  <span style={{ minWidth: 90 }}>{p.name}</span>
                  {targets.length + fresh.length > 0 && <select className="fld sm" style={{ height: 30, width: 'auto' }} aria-label={`Move ${p.name} to another team`} value="" disabled={!!moving} onChange={(e) => { const v = e.target.value; if (v.startsWith('new:')) void intoNewTeam(p, t, v.slice(4)); else if (v) void move(p, v); }}>
                    <option value="">{moving === p.id ? 'Moving…' : isSoloCode(t.code) ? 'Put in a team…' : 'Move to…'}</option>
                    {targets.length > 0 && <optgroup label="Teams">{targets.map((x) => <option key={x.id} value={x.id}>{x.name}{builderTeam(x.clueSetId) && builderTeam(x.clueSetId) !== x.name ? ` (plays ${builderTeam(x.clueSetId)})` : ''}</option>)}</optgroup>}
                    {fresh.length > 0 && <optgroup label="New team for a Builder team">{fresh.map((s) => <option key={s.id} value={`new:${s.id}`}>New team: {s.name}</option>)}</optgroup>}
                  </select>}
                </div>)}</div>;
              })()}</td>
              <td>{(() => {
                const playing = started.has(t.wave) && db.players.some((p) => p.teamId === t.id);
                return <button className="mini" style={{ color: playing ? undefined : 'var(--error)' }} disabled={playing} title={playing ? 'It’s playing: remove its players first if they’ve left' : undefined} onClick={() => void removeTeam(t)}>Remove</button>;
              })()}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="row wrap" style={{ padding: 16, gap: 10 }}>
          <input className="fld sm" style={{ flex: '1 1 220px' }} placeholder="Team name, e.g. Team Hawthorn" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          {wavesOn && <select className="fld sm" style={{ width: 110 }} aria-label="Wave" value={pickedWave} onChange={(e) => setWave(+e.target.value)}>{[1, 2, 3, 4].map((w) => <option key={w} value={w}>Wave {w}</option>)}</select>}
          <button className="primary-sm" onClick={add}>Add team</button>
        </div>
      </section>
    </div>
  </GmPage>;
}
