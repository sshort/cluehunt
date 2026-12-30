// Every placed item, route by route, as a phone-friendly list: the same list for setup
// and pack up. Tap an item to open the walk at it; pack up ticks items off here too.
import { Link } from 'react-router-dom';
import * as E from '../shared/engine';
import { liveHunt, update, useDB } from '../shared/store';
import { itemDone, itemPicture, type WalkMode } from '../tools/SetupWalk';
import { useOrgLinks } from '../play/GameRoutes';
import type { SetupStatus } from '../shared/types';

export const STATUS_LOOK: Record<SetupStatus, [string, string]> = {
  Verified: ['#E4EFE8', '#1F4A36'],
  Placed: ['#F3E6C6', '#5E4210'],
  'Not placed': ['#EFEBE2', '#4A524D'],
  Problem: ['#FBF1EE', '#A3402D'],
};

export function RouteItems({ mode }: { mode: WalkMode }) {
  const O = useOrgLinks();
  const db = useDB();
  const hunt = liveHunt(db);
  const packup = mode === 'packup';
  const walk = O.gm(packup ? 'pack-up' : 'setup');
  const routes = [...new Set(db.setup.map((i) => i.route))];
  const toggle = (id: string) => update((d) => {
    const it = d.setup.find((x) => x.id === id);
    if (it) it.collectedAt = it.collectedAt ? undefined : Date.now();
  });

  return (
    <>
      {routes.map((r) => {
        const items = db.setup.filter((i) => i.route === r);
        return (
          <section key={r} className="card flush r16" aria-label={`${r} route`}>
            <div className="spread" style={{ padding: '14px 14px 8px', gap: 8 }}>
              <div className="col" style={{ gap: 2 }}>
                <h2 style={{ fontSize: 16, fontWeight: 600 }}>{r} route</h2>
                <span className="small muted">{items.filter((i) => itemDone(i, mode)).length} of {items.length} {packup ? 'collected' : 'set up'}</span>
              </div>
              <Link to={`${walk}?route=${encodeURIComponent(r)}`} className="primary-sm">Walk this route</Link>
            </div>
            <div className="col" style={{ gap: 0 }}>
              {items.map((i) => {
                const stop = hunt.stops.find((s) => s.id === i.stopId);
                const pic = itemPicture(db, i);
                const [bg, fg] = STATUS_LOOK[i.status];
                const signal = E.signalAt(i);
                return (
                  <div key={i.id} className="row" style={{ gap: 10, padding: '10px 14px', borderTop: '1px solid var(--line)', alignItems: 'center' }}>
                    <Link to={`${walk}?route=${encodeURIComponent(r)}&item=${i.id}`} className="row grow" style={{ gap: 10, minWidth: 0, textDecoration: 'none', color: 'var(--ink)' }}>
                      {pic ? <img src={pic.src} alt="" style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 8, flex: 'none' }} />
                        : <span style={{ width: 48, height: 48, borderRadius: 8, background: 'var(--paper)', flex: 'none' }} />}
                      <span className="col" style={{ gap: 1, minWidth: 0 }}>
                        <b style={{ fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{stop?.name ?? 'Join'}</b>
                        <span className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.item} · {i.code}</span>
                        <span className="small" style={{ color: 'var(--body)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.spot}</span>
                        {!packup && i.problem && <span className="small" style={{ color: 'var(--error)' }}>{i.problem}</span>}
                      </span>
                    </Link>
                    {packup ? (
                      <input type="checkbox" aria-label={`Collected ${i.item} at ${stop?.name ?? 'Join'}`} checked={!!i.collectedAt} onChange={() => toggle(i.id)} style={{ width: 24, height: 24, accentColor: 'var(--green)', flex: 'none' }} />
                    ) : (
                      <span className="col" style={{ gap: 3, alignItems: 'flex-end', flex: 'none' }}>
                        <span style={{ fontSize: 11, fontWeight: 600, padding: '3px 7px', borderRadius: 6, background: bg, color: fg }}>{i.status}</span>
                        {E.gpsRequired(hunt, i) && !E.gpsDone(i) && <span className="small" style={{ color: 'var(--brass-text)' }}>GPS needed</span>}
                        {signal && signal.level !== 'good' && <span className="small" style={{ color: 'var(--brass-text)' }}>{signal.level === 'none' ? 'No signal' : 'Weak signal'}</span>}
                        {itemDone(i, mode) && <span className="small" style={{ color: 'var(--green-hover)' }}>✓ done</span>}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}
