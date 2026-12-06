// Games Master → Pack up: collect every placed item, route by route, then clear
// the live teams so the game is ready to run again.
import { useState } from 'react';
import { downloadText } from '../components/Qr';
import { gm, liveHunt, update, useDB, useOpenGame } from '../shared/store';
import { Link } from 'react-router-dom';
import { GmPage } from './GmShell';
import { RouteItems } from './RouteItems';
import { useWide } from '../components/useWide';
import { useOrgLinks } from '../play/GameRoutes';

export function PackUp() {
  const O = useOrgLinks();
  const wide = useWide(760);
  const db = useDB();
  const game = useOpenGame();
  const hunt = liveHunt(db);
  const stopName = (id: string | null) => (id ? hunt.stops.find((s) => s.id === id)?.name ?? '?' : 'Join');
  const routes = [...new Set(db.setup.map((i) => i.route))];
  const collected = db.setup.filter((i) => i.collectedAt).length;
  const live = db.teams.filter((t) => t.session === 'live').length;
  const owner = game.cloud?.role === 'owner';
  const [resetting, setResetting] = useState(false);
  const toggle = (id: string) => update((d) => {
    const it = d.setup.find((x) => x.id === id);
    if (it) it.collectedAt = it.collectedAt ? undefined : Date.now();
  });
  const list = () => {
    const lines = routes.flatMap((r) => [`## ${r} route`, ...db.setup.filter((i) => i.route === r).map((i) => `- [${i.collectedAt ? 'x' : ' '}] ${i.item} (${i.code}) · ${stopName(i.stopId)} · ${i.spot}${i.gps ? ` · GPS ${i.gps.lat.toFixed(5)},${i.gps.lng.toFixed(5)}` : ''}`), '']);
    downloadText('pack-up-list.md', `# ${hunt.title}: pack-up list\n\n${lines.join('\n')}`, 'text/markdown');
  };
  const clearLive = async () => {
    if (!confirm(`Remove all ${live} live team${live === 1 ? '' : 's'}, their players and every live event (scores, hints, messages, waves)? Phones that joined are signed out. The hunt, setup plan and test mode are kept.`)) return;
    setResetting(true);
    const err = await gm.resetLive(!!game.cloud);
    setResetting(false);
    if (err) alert(err);
  };
  return (
    <GmPage title="Pack up" actions={<button className="ghost dark" onClick={list}>Download pack-up list</button>}>
      <div className="stats">
        <div className="card stat"><span>Collected</span><span className="num">{collected} <small>of {db.setup.length}</small></span></div>
        <div className="card stat"><span>Still out</span><span className="num">{db.setup.length - collected}</span></div>
      </div>
      <div className="row wrap" style={{ gap: 8 }}>
        <Link to={O.gm('pack-up/walk')} className="primary-sm">Open the pack-up walk</Link>
        <span className="small muted" style={{ lineHeight: 1.45 }}>Item by item, route by route: the spot, its photo and a map link, then tick it off.</span>
      </div>
      {!wide && <RouteItems mode="packup" />}
      {wide && routes.map((r) => {
        const items = db.setup.filter((i) => i.route === r);
        return (
          <section key={r} className="card flush r16">
            <div className="spread" style={{ padding: '14px 16px 6px' }}>
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>{r} route</h2>
              <span className="small muted">{items.filter((i) => i.collectedAt).length} of {items.length} collected</span>
            </div>
            <div className="scroll-x">
              <table>
                <thead><tr><th>Collected</th><th>Item</th><th>Checkpoint</th><th>Where it is</th></tr></thead>
                <tbody>
                  {items.map((i) => (
                    <tr key={i.id}>
                      <td><input type="checkbox" aria-label={`Collected ${i.item}`} checked={!!i.collectedAt} onChange={() => toggle(i.id)} style={{ width: 20, height: 20, accentColor: 'var(--green)' }} /></td>
                      <td><b style={{ fontWeight: 600 }}>{i.item}</b> <span className="small muted">{i.code}</span></td>
                      <td className="nowrap">{stopName(i.stopId)}</td>
                      <td>{i.spot}{i.gps && <div className="small muted">GPS {i.gps.lat.toFixed(5)}, {i.gps.lng.toFixed(5)}</div>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
      {owner && (
        <section className="card r16" style={{ gap: 8 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>Ready to run it again</h2>
          <span className="small muted" style={{ lineHeight: 1.45 }}>Clearing removes this game’s live teams, players and progress ({live} team{live === 1 ? '' : 's'} now). {game.cloud ? 'Their final standings are kept under Past runs on the console.' : 'They can’t be brought back.'} To run it for another group straight away, use Start a new run on the console after ending the hunt.</span>
          <div><button className="mini" style={{ color: 'var(--error)' }} disabled={resetting || !live} onClick={clearLive}>{resetting ? 'Clearing…' : 'Clear live teams & progress…'}</button></div>
        </section>
      )}
    </GmPage>
  );
}
