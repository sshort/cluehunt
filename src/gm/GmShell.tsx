// The Games Master app's frame: a dark header and its own tabs. Everything for
// running a game on the day lives here; writing the hunt is the Builder's job.
import { GameBar } from '../build/Games';
import { OrgNav } from '../components/OrgNav';
import type { ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { CopyBadge } from '../components/CloudStatus';
import { Qr } from '../components/Qr';
import { StorageFullNote } from '../components/StorageFull';
import { useOrgLinks } from '../play/GameRoutes';
import { useOpenGame } from '../shared/store';

/** The tabs under every Games Master page. The setup role sees Setup and Pack up only. */
export function GmNav() {
  const O = useOrgLinks();
  const setupOnly = useOpenGame().cloud?.role === 'crew';
  const tab = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : '');
  return (<>
    <nav aria-label="Games Master" className="gm-tabs">
      {!setupOnly && <NavLink end to={O.gm()} className={tab}>Console</NavLink>}
      {!setupOnly && <NavLink to={O.gm('teams')} className={tab}>Teams</NavLink>}
      {!setupOnly && <NavLink to={O.gm('day')} className={tab}>Event day</NavLink>}
      <NavLink to={O.gm('setup')} className={tab}>Setup</NavLink>
      {!setupOnly && <NavLink to={O.gm('rehearsal')} className={tab}>Rehearsal</NavLink>}
      {!setupOnly && <NavLink to={O.gm('test')} className={tab}>Test mode</NavLink>}
      {!setupOnly && <NavLink to={O.gm('print')} className={tab}>Print</NavLink>}
      <NavLink to={O.gm('pack-up')} className={tab}>Pack up</NavLink>
    </nav>
    <StorageFullNote />
  </>);
}

/** A plain Games Master page: header with the game's name, the tabs, then the page. */
export function GmPage({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  const game = useOpenGame();
  return (
    <div className="desk">
      <OrgNav />
      <GameBar app="gm" />
      <header className="desk-header">
        <Link to="/gm" className="desk-title" title="Your games">Games Master</Link>
        <CopyBadge />
        <span style={{ fontSize: 14, color: 'var(--muted)' }}>{game.title} · {title}</span>
        {actions && <div className="row wrap" style={{ marginLeft: 'auto' }}>{actions}</div>}
      </header>
      <GmNav />
      <div className="desk-main">{children}</div>
    </div>
  );
}

/** A phone-sized Games Master page (rehearsal, setup walk): the header and tabs stay on top. */
export function GmPhonePage({ title, children }: { title: string; children: ReactNode }) {
  const game = useOpenGame();
  useLocation(); // re-render (and redraw the QR) when the page's query changes
  return (
    <div className="gm-phone">
      <OrgNav />
      <GameBar app="gm" />
      <header className="desk-header">
        <Link to="/gm" className="desk-title" title="Your games">Games Master</Link>
        <span style={{ fontSize: 14, color: 'var(--muted)' }}>{game.title} · {title}</span>
      </header>
      <GmNav />
      <div className="gm-phone-body">
        {children}
        <aside className="gm-phone-qr">
          <Qr text={location.href} size={132} label="QR code to open this page on your phone" />
          <span className="small muted" style={{ lineHeight: 1.45 }}>Best on your phone, walking the venue. Scan to open this page there (sign in with the same account).</span>
        </aside>
      </div>
    </div>
  );
}
