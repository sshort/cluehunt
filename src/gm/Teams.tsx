import { useState } from 'react';
import { Link } from 'react-router-dom';
import { featuresOf } from '../shared/features';
import * as E from '../shared/engine';
import { liveHunt, uid, update, useDB } from '../shared/store';
import { useOrgLinks } from '../play/GameRoutes';
import { GmPage } from './GmShell';

/** Teams and their join codes belong to the current run, not the hunt draft. */
export function Teams() {
  const db = useDB();
  const O = useOrgLinks();
  const teamsOn = featuresOf(liveHunt(db)).teams;
  const clueSets = liveHunt(db).clueSets ?? [];
  const started = E.sessionState(db.events, 'live').wavesStarted;
  const [name, setName] = useState('');
  const [wave, setWave] = useState(3);
  const live = db.teams.filter((t) => t.session === 'live' && !t.bot);
  const add = () => {
    if (!name.trim()) return;
    const prefix = name.replace(/^team\s+/i, '').replace(/[^a-z]/gi, '').slice(0, 4).toUpperCase().padEnd(4, 'X');
    const random = Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 32]).join('');
    update((d) => d.teams.push({ id: uid('t'), name: name.trim(), code: `${prefix}-${random}`, wave, session: 'live' }));
    setName('');
  };
  return <GmPage title="Teams" actions={<Link className="ghost dark" to={`${O.gm('print')}?pack=player`}>Print team cards</Link>}>
    <div className="col" style={{ maxWidth: 960, gap: 16 }}>
      {!teamsOn && <div className="note">Teams are switched off in the published hunt. Everyone joins solo; publish a hunt with Teams enabled to use these codes.</div>}
      <section className="card flush r16">
        <div className="spread" style={{ padding: '16px 16px 8px' }}><h2 style={{ fontSize: 16, fontWeight: 600 }}>Teams</h2><span className="small muted">Codes go on the team cards</span></div>
        <div className="scroll-x">
          <table>
            <thead><tr><th>Team</th><th>Code</th><th>Wave</th>{clueSets.length > 0 && <th>Clue set</th>}<th>Players</th></tr></thead>
            <tbody>{live.map((t) => <tr key={t.id}>
              <td><b style={{ fontWeight: 600 }}>{t.name}</b></td>
              <td style={{ letterSpacing: '.06em' }}>{t.code}</td>
              <td><select className="fld sm" style={{ width: 80, height: 34 }} value={t.wave} onChange={(e) => update((d) => { d.teams.find((x) => x.id === t.id)!.wave = +e.target.value; })}>
                {[1, 2, 3, 4].map((w) => <option key={w} value={w}>{w}</option>)}
              </select></td>
              {clueSets.length > 0 && <td><select className="fld sm" value={t.clueSetId ?? ''} disabled={started.has(t.wave)} onChange={(e) => update((d) => { d.teams.find((x) => x.id === t.id)!.clueSetId = e.target.value || undefined; })}>
                <option value="">Needs assignment</option>
                {clueSets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select></td>}
              <td className="muted">{db.players.filter((p) => p.teamId === t.id).map((p) => p.name).join(', ') || '—'}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="row wrap" style={{ padding: 16, gap: 10 }}>
          <input className="fld sm" style={{ flex: '1 1 220px' }} placeholder="Team name, e.g. Team Hawthorn" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <select className="fld sm" style={{ width: 110 }} value={wave} onChange={(e) => setWave(+e.target.value)}>{[1, 2, 3, 4].map((w) => <option key={w} value={w}>Wave {w}</option>)}</select>
          <button className="primary-sm" onClick={add}>Add team</button>
        </div>
      </section>
    </div>
  </GmPage>;
}
