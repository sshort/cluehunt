import { Link } from 'react-router-dom';
import { GoogleMapsPanel } from '../components/GoogleMapsPanel';
import { doorKey, downloadText, joinUrl, Qr, qrSvg, tagUrl } from '../components/Qr';
import { challengeName } from '../shared/challenges';
import * as E from '../shared/engine';
import { tagPath } from '../shared/slug';
import { liveHunt, update, useDB, useOpenGame } from '../shared/store';
import type { SetupItem, SetupStatus, Stop } from '../shared/types';
import { GmPage } from './GmShell';
import { RouteItems, STATUS_LOOK } from './RouteItems';
import { useWide } from '../components/useWide';
import { useOrgLinks } from '../play/GameRoutes';

export { STATUS_LOOK };

export function SetupPlan() {
  const O = useOrgLinks();
  const wide = useWide(760);
  const db = useDB();
  const game = useOpenGame();
  const hunt = liveHunt(db);
  const stopName = (id: string | null) => (id ? hunt.stops.find((s) => s.id === id)?.name ?? '?' : 'Join');
  const count = (s: SetupStatus) => db.setup.filter((i) => i.status === s).length;
  const routes = [...new Set(db.setup.map((i) => i.route))];
  const gpsNeeded = db.setup.filter((i) => E.gpsRequired(hunt, i));
  // The stop's location from the build phase; only the stop's own trigger item is checked against it.
  const planFor = (i: SetupItem) => {
    const ds = db.draft.stops.find((s) => s.id === i.stopId);
    return ds && E.normalizeCode(ds.code) === E.normalizeCode(i.code) ? E.plannedGps(ds) : undefined;
  };
  const gpsConfirmed = gpsNeeded.filter((i) => i.gps && E.gpsDone(i));
  const gpsAwaiting = gpsNeeded.filter((i) => !i.gps && planFor(i));
  const gpsMissing = gpsNeeded.filter((i) => !i.gps && !planFor(i)); // not set anywhere
  const gpsMismatch = db.setup.filter((i) => i.gpsCheck?.outcome === 'mismatch');
  const live = db.versions[db.versions.length - 1]?.hunt;
  const moved = db.draft.stops.filter((s) => {
    const a = E.stopGps(s);
    const b = E.stopGps(live?.stops.find((x) => x.id === s.id));
    return !!a && (a.lat !== b?.lat || a.lng !== b?.lng);
  });
  const gpsFuzzy = gpsNeeded.filter((i) => {
    const r = hunt.stops.find((s) => s.id === i.stopId)?.hotCold.radiusM ?? 30;
    return i.gps && i.gps.acc > r;
  });
  // The link an item's QR / NFC tag carries: only items that are a stop's trigger.
  const linkFor = (i: SetupItem): { stop: Stop; url: string; nfc: boolean; qr: boolean } | null => {
    const stop = hunt.stops.find((s) => s.id === i.stopId);
    // A Mini-game stop is played from the clue: there's no tag to print.
    if (!stop || stop.type === 'Mini-game' || E.normalizeCode(stop.code) !== E.normalizeCode(i.code)) return null;
    return { stop, url: tagUrl(game.slug, stop.code), nfc: stop.type.includes('NFC'), qr: stop.type.includes('QR') || stop.type === 'Hidden cache' || stop.type === 'Lockbox' };
  };
  const tagSheet = () => {
    const cards = db.setup.map((i) => ({ i, l: linkFor(i) })).filter((x) => x.l).map(({ i, l }) => {
      const c = l!.stop.challenge;
      return `<div class="c">${l!.qr ? qrSvg(l!.url, '#1F2A24', '', 160) : '<div class="nq">NFC only</div>'}<b>${i.code}</b><span>${l!.stop.name}</span><code>${l!.url}</code>${l!.nfc ? '<em>NFC: write this URL as a URL record (NTAG213)</em>' : ''}${c ? `<em>Opens: ${challengeName(c.kind)} · ${c.title}</em>` : ''}</div>`;
    });
    const join = joinUrl(game.slug, doorKey(hunt));
    cards.unshift(`<div class="c">${qrSvg(join, '#1F2A24', '', 160)}<b>Join the hunt</b><span>For invitations and team cards</span><code>${join}</code></div>`);
    downloadText('tag-sheet.html', `<!doctype html><meta charset="utf-8"><title>${hunt.title}: QR and NFC tags</title><style>body{font:13px Inter,system-ui,sans-serif;margin:20px}.g{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.c{border:1px dashed #999;padding:10px;display:flex;flex-direction:column;align-items:center;gap:4px;break-inside:avoid;text-align:center}.c svg{width:120px;height:120px}code{font-size:10px;word-break:break-all}em{font-size:11px;color:#555}.nq{width:120px;height:120px;display:flex;align-items:center;justify-content:center;background:#eee}</style><h1>${hunt.title}: QR and NFC tags</h1><div class="g">${cards.join('')}</div>`, 'text/html');
  };
  const gpsCell = (i: (typeof db.setup)[number]) => {
    if (i.gps) return `GPS ${i.gps.lat.toFixed(5)},${i.gps.lng.toFixed(5)}`;
    const p = planFor(i);
    if (p) return `GPS [ ] confirm at the spot (planned ${p.lat.toFixed(5)},${p.lng.toFixed(5)})`;
    if (E.gpsRequired(hunt, i)) return 'GPS [ ] REQUIRED: not set while building, set at the spot';
    return i.gpsSkipped ? 'GPS skipped (indoors)' : 'GPS [ ]';
  };

  const sheet = () => {
    const lines = routes.flatMap((r) => [`## ${r} route`, ...db.setup.filter((i) => i.route === r).map((i) => `- [ ] ${i.item} (${i.code}) · ${stopName(i.stopId)} · ${i.spot} · ${gpsCell(i)}${linkFor(i) ? ` · link ${linkFor(i)!.url}${linkFor(i)!.nfc ? ' (write to NFC)' : ''}${linkFor(i)!.stop.challenge ? ` · opens ${challengeName(linkFor(i)!.stop.challenge!.kind)}` : ''}` : ''}`), '']);
    downloadText('placement-sheets.md', `# ${hunt.title}: placement sheets\n\n${lines.join('\n')}`, 'text/markdown');
  };
  return (
    <GmPage title="Setup">
        <div className="spread wrap">
          <div className="muted" style={{ fontSize: 14 }}>Setup plan · install window <span style={{ color: 'var(--ink)', fontWeight: 500 }}>{hunt.date} 10:00–13:00</span></div>
          <div className="row wrap">
            <button className="ghost" onClick={sheet}>Print placement sheets</button>
            <button className="ghost" onClick={tagSheet}>Print QR &amp; NFC tag sheet</button>
            <Link to={O.gm('setup/walk')} className="primary-sm">Open the setup walk</Link>
          </div>
        </div>
        {gpsMissing.length > 0 && (
          <div className="card stat attn" role="alert" style={{ gap: 6 }}>
            <span>Important: every hot-or-cold checkpoint needs a GPS location</span>
            <span style={{ fontSize: 14, color: 'var(--body)', lineHeight: 1.45 }}>
              These weren’t set on the route walk, so the meter has no real target yet:{' '}
              {gpsMissing.map((i, k) => (
                <span key={i.id}>{k > 0 && ', '}<Link to={`${O.gm('setup/walk')}?route=${encodeURIComponent(i.route)}`}>{stopName(i.stopId)}</Link></span>
              ))}
              . The setup walk asks for each one at its spot.
            </span>
          </div>
        )}
        {gpsMismatch.length > 0 && (
          <div className="card stat attn" role="alert" style={{ gap: 6 }}>
            <span>GPS doesn’t match the plan</span>
            <span style={{ fontSize: 14, color: 'var(--body)', lineHeight: 1.45 }}>
              {gpsMismatch.map((i, k) => (
                <span key={i.id}>{k > 0 && ' · '}<Link to={`${O.gm('setup/walk')}?route=${encodeURIComponent(i.route)}`}>{stopName(i.stopId)}</Link> is {i.gpsCheck?.distM} m from its planned spot</span>
              ))}
              . Choose in the setup walk: keep the new position or move the item and retake.
            </span>
          </div>
        )}
        {moved.length > 0 && (
          <div className="note spread wrap" role="status">
            <span>{moved.length} checkpoint location{moved.length > 1 ? 's have' : ' has'} changed since the last publish ({moved.map((s) => s.name).join(', ')}). Hot or cold uses {moved.length > 1 ? 'them' : 'it'} once the hunt is published again in the Builder.</span>
          </div>
        )}
        {!wide ? (
          <section className="card r16" aria-label="Progress" style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '10px 14px', padding: 14 }}>
            {([['Verified', `${count('Verified')} of ${db.setup.length}`, ''], ['Placed, not scanned', count('Placed'), ''], ['Not placed', count('Not placed'), ''], ['Problems', count('Problem'), count('Problem') ? 'var(--error)' : ''], ['Hot-or-cold GPS', `${gpsConfirmed.length} of ${gpsNeeded.length}`, gpsMissing.length || gpsFuzzy.length || gpsMismatch.length ? 'var(--brass-text)' : '']] as const).map(([l, n, c]) => (
              <span key={l} className="col" style={{ gap: 0 }}><span className="small muted">{l}</span><b style={{ fontSize: 20, color: c || 'var(--ink)' }}>{n}</b></span>
            ))}
          </section>
        ) : (
        <div className="stats">
          <div className="card stat"><span>Verified in place</span><span className="num" style={{ color: 'var(--green-hover)' }}>{count('Verified')} <small>of {db.setup.length}</small></span></div>
          <div className="card stat"><span>Placed, not yet scanned</span><span className="num">{count('Placed')}</span></div>
          <div className="card stat"><span>Not placed yet</span><span className="num">{count('Not placed')}</span></div>
          <div className={`card stat ${gpsMissing.length || gpsFuzzy.length || gpsMismatch.length ? 'attn' : ''}`}><span>Hot-or-cold GPS confirmed on site</span><span className="num">{gpsConfirmed.length} <small>of {gpsNeeded.length}</small></span><span className="small muted">{gpsAwaiting.length} planned, to confirm · {gpsMissing.length} not set{gpsFuzzy.length ? ` · ${gpsFuzzy.length} fuzzy` : ''}</span></div>
          <div className={`card stat ${count('Problem') ? 'bad' : ''}`}><span>Problems</span><span className="num">{count('Problem')}</span></div>
        </div>
        )}

        {!wide && <RouteItems mode="setup" />}
        <div className="split">
          {wide && <section className="card flush main">
            <div className="spread wrap" style={{ padding: '16px 16px 8px' }}>
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>What goes where</h2>
              <span className="small muted">Every item has a spot, an owner and a backup</span>
            </div>
            <div className="scroll-x">
              <table>
                <thead><tr><th>Item</th><th>Checkpoint</th><th>Exact spot</th><th>Link · QR · NFC</th><th>GPS</th><th>Route</th><th>Status</th></tr></thead>
                <tbody>
                  {db.setup.map((r) => {
                    const [bg, fg] = STATUS_LOOK[r.status];
                    return (
                      <tr key={r.id}>
                        <td><div className="col" style={{ gap: 2 }}><b className="nowrap" style={{ fontWeight: 600 }}>{r.item}</b><span className="small muted">{r.code}</span></div></td>
                        <td className="nowrap">{stopName(r.stopId)}</td>
                        <td style={{ color: 'var(--body)' }}>
                          {r.spot}
                          {r.photo && <div className="small muted">Photo saved</div>}
                        </td>
                        <td className="small">
                          {(() => {
                            const l = linkFor(r);
                            if (!l) return <span className="muted">No link</span>;
                            return (
                              <div className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
                                {l.qr && <Qr text={l.url} size={40} label={`QR for ${r.code}`} />}
                                <div className="col" style={{ gap: 2, minWidth: 0 }}>
                                  <a href={l.url} target="_blank" rel="noreferrer" className="nowrap" style={{ fontWeight: 600 }}>{tagPath(game.slug, l.stop.code)}</a>
                                  <span className="muted nowrap">{[l.qr && 'QR', l.nfc && 'NFC'].filter(Boolean).join(' + ')}</span>
                                  {l.stop.challenge && <span className="nowrap" style={{ color: 'var(--brass-text)', fontWeight: 600 }}>Opens {challengeName(l.stop.challenge.kind)}</span>}
                                </div>
                              </div>
                            );
                          })()}
                        </td>
                        <td className="nowrap small">
                          {r.gpsCheck?.outcome === 'mismatch' ? (
                            <span style={{ color: 'var(--brass-text)', fontWeight: 600 }}>{r.gpsCheck.distM} m off plan · decide</span>
                          ) : r.gps ? (
                            <span title={`${r.gps.lat.toFixed(6)}, ${r.gps.lng.toFixed(6)}`} style={{ color: gpsFuzzy.includes(r) ? 'var(--brass-text)' : 'var(--green-hover)', fontWeight: 600 }}>
                              {r.gpsCheck?.outcome === 'confirmed' ? `Confirmed · ${r.gpsCheck.distM} m` : r.gpsCheck?.outcome === 'updated' ? `Moved ${r.gpsCheck.distM} m` : 'Set on site'} · ±{Math.round(r.gps.acc)} m{gpsFuzzy.includes(r) ? ' · retake' : ' ✓'}
                            </span>
                          ) : planFor(r) ? (
                            <span style={{ color: 'var(--brass-text)' }}>Planned ({E.GPS_SOURCE[planFor(r)!.by].toLowerCase()}) · confirm</span>
                          ) : E.gpsRequired(hunt, r) ? (
                            <span style={{ color: 'var(--error)', fontWeight: 600 }}>Required: not set</span>
                          ) : (
                            <span className="muted">{r.gpsSkipped ? 'Skipped' : 'Optional'}</span>
                          )}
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
          </section>}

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
            <section className="card" aria-label="Google Maps">
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Google Maps</h2>
              <GoogleMapsPanel hunt={hunt} compact label={false} />
            </section>
            {wide && <section className="card">
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Setup routes</h2>
              <div className="col" style={{ fontSize: 14 }}>
                {routes.map((r) => {
                  const items = db.setup.filter((i) => i.route === r);
                  return (
                    <Link key={r} to={`${O.gm('setup/walk')}?route=${encodeURIComponent(r)}`} className="spread" style={{ background: 'var(--paper)', borderRadius: 10, padding: '10px 12px', textDecoration: 'none', color: 'var(--ink)' }}>
                      <span><b style={{ fontWeight: 600 }}>{r} route</b></span>
                      <span>{items.filter((i) => i.status === 'Verified').length} / {items.length}</span>
                    </Link>
                  );
                })}
              </div>
              <div className="small muted" style={{ lineHeight: 1.45 }}>Each route opens the setup walk on the phone of whoever places it. Pack up follows the same routes.</div>
            </section>}
          </aside>
        </div>
    </GmPage>
  );
}
