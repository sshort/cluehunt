import { Link } from 'react-router-dom';
import { downloadText } from '../components/Qr';
import { liveHunt, update, useDB } from '../shared/store';
import type { SetupStatus } from '../shared/types';
import { BuildHeader } from './Builder';

export const STATUS_LOOK: Record<SetupStatus, [string, string]> = {
  Verified: ['#E4EFE8', '#1F4A36'],
  Placed: ['#F3E6C6', '#5E4210'],
  'Not placed': ['#EFEBE2', '#4A524D'],
  Problem: ['#FBF1EE', '#A3402D'],
};

export function SetupPlan() {
  const db = useDB();
  const hunt = liveHunt(db);
  const stopName = (id: string | null) => (id ? hunt.stops.find((s) => s.id === id)?.name ?? '?' : 'Join');
  const count = (s: SetupStatus) => db.setup.filter((i) => i.status === s).length;
  const routes = [...new Set(db.setup.map((i) => i.route))];

  const sheet = () => {
    const lines = routes.flatMap((r) => [`## ${r} route`, ...db.setup.filter((i) => i.route === r).map((i) => `- [ ] ${i.item} (${i.code}) · ${stopName(i.stopId)} · ${i.spot}`), '']);
    downloadText('placement-sheets.md', `# ${hunt.title}: placement sheets\n\n${lines.join('\n')}`, 'text/markdown');
  };
  const packDown = () => {
    const lines = db.setup.map((i) => `- [ ] ${i.item} (${i.code}) · ${i.spot}${i.gps ? ` · GPS ${i.gps.lat.toFixed(5)},${i.gps.lng.toFixed(5)}` : ''}`);
    downloadText('pack-down.md', `# Pack-down list\n\n${lines.join('\n')}\n`, 'text/markdown');
  };

  return (
    <div className="desk">
      <BuildHeader />
      <div className="desk-main">
        <div className="spread wrap">
          <div className="muted" style={{ fontSize: 14 }}>Setup plan · install window <span style={{ color: 'var(--ink)', fontWeight: 500 }}>{hunt.date} 10:00–13:00</span></div>
          <div className="row wrap">
            <button className="ghost" onClick={sheet}>Print placement sheets</button>
            <button className="ghost" onClick={packDown}>Pack-down list</button>
            <Link to="/setup/walk" className="primary-sm">Open crew walkthrough</Link>
          </div>
        </div>
        <div className="stats">
          <div className="card stat"><span>Verified in place</span><span className="num" style={{ color: 'var(--green-hover)' }}>{count('Verified')} <small>of {db.setup.length}</small></span></div>
          <div className="card stat"><span>Placed, not yet scanned</span><span className="num">{count('Placed')}</span></div>
          <div className="card stat"><span>Not placed yet</span><span className="num">{count('Not placed')}</span></div>
          <div className={`card stat ${count('Problem') ? 'bad' : ''}`}><span>Problems</span><span className="num">{count('Problem')}</span></div>
        </div>

        <div className="split">
          <section className="card flush main">
            <div className="spread wrap" style={{ padding: '16px 16px 8px' }}>
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>What goes where</h2>
              <span className="small muted">Every item has a spot, an owner and a backup</span>
            </div>
            <div className="scroll-x">
              <table>
                <thead><tr><th>Item</th><th>Stop</th><th>Exact spot</th><th>Route</th><th>Status</th></tr></thead>
                <tbody>
                  {db.setup.map((r) => {
                    const [bg, fg] = STATUS_LOOK[r.status];
                    return (
                      <tr key={r.id}>
                        <td><div className="col" style={{ gap: 2 }}><b className="nowrap" style={{ fontWeight: 600 }}>{r.item}</b><span className="small muted">{r.code}</span></div></td>
                        <td className="nowrap">{stopName(r.stopId)}</td>
                        <td style={{ color: 'var(--body)' }}>
                          {r.spot}
                          {r.gps && <div className="small muted">GPS ±{Math.round(r.gps.acc)} m saved{r.photo ? ' · photo' : ''}</div>}
                        </td>
                        <td className="nowrap">{r.route}</td>
                        <td>
                          <select aria-label={`Status of ${r.item}`} value={r.status} onChange={(e) => update((d) => { const it = d.setup.find((x) => x.id === r.id)!; it.status = e.target.value as SetupStatus; if (it.status !== 'Problem') it.problem = undefined; })} style={{ fontSize: 12, fontWeight: 600, padding: '4px 6px', borderRadius: 6, border: 0, background: bg, color: fg }}>
                            {Object.keys(STATUS_LOOK).map((s) => <option key={s}>{s}</option>)}
                          </select>
                          {r.problem && <div className="small" style={{ color: 'var(--error)', marginTop: 2 }}>{r.problem}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <aside className="side">
            <section className="card">
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Kit list</h2>
              <div className="col" style={{ gap: 2, fontSize: 14 }}>
                {db.kit.map((k) => (
                  <label key={k.id} className="row" style={{ gap: 10, minHeight: 32 }}>
                    <input type="checkbox" checked={k.packed} onChange={() => update((d) => { const it = d.kit.find((x) => x.id === k.id)!; it.packed = !it.packed; })} style={{ width: 18, height: 18, accentColor: 'var(--green)' }} />
                    <span className="grow">{k.name}</span><b style={{ fontWeight: 600 }}>×{k.qty}</b>
                  </label>
                ))}
              </div>
              <span className="small muted">{db.kit.filter((k) => k.packed).length} of {db.kit.length} packed</span>
            </section>
            <section className="card">
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Crew routes</h2>
              <div className="col" style={{ fontSize: 14 }}>
                {routes.map((r) => {
                  const items = db.setup.filter((i) => i.route === r);
                  return (
                    <Link key={r} to={`/setup/walk?route=${encodeURIComponent(r)}`} className="spread" style={{ background: 'var(--paper)', borderRadius: 10, padding: '10px 12px', textDecoration: 'none', color: 'var(--ink)' }}>
                      <span><b style={{ fontWeight: 600 }}>{r} route</b> · [NAME]</span>
                      <span>{items.filter((i) => i.status === 'Verified').length} / {items.length}</span>
                    </Link>
                  );
                })}
              </div>
              <div className="small muted" style={{ lineHeight: 1.45 }}>Each route opens the setup walkthrough on the crew member’s phone. Keep the same routes for pack-down.</div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
