// The Games Master app's frame: a dark header and its own tabs. Everything for
// running a game on the day lives here; writing the hunt is the Builder's job.
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { CopyBadge } from '../components/CloudStatus';
import { useOrgLinks } from '../play/GameRoutes';
import { useOpenGame } from '../shared/store';

/** The tabs under every Games Master page. The setup role sees Setup and Pack up only. */
export function GmNav() {
  const O = useOrgLinks();
  const setupOnly = useOpenGame().cloud?.role === 'crew';
  const tab = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : '');
  return (
    <nav aria-label="Games Master" className="gm-tabs">
      {!setupOnly && <NavLink end to={O.gm()} className={tab}>Console</NavLink>}
      <NavLink to={O.gm('setup')} className={tab}>Setup</NavLink>
      {!setupOnly && <NavLink to={O.gm('rehearsal')} className={tab}>Rehearsal</NavLink>}
      {!setupOnly && <NavLink to={O.gm('test')} className={tab}>Test mode</NavLink>}
      <NavLink to={O.gm('pack-up')} className={tab}>Pack up</NavLink>
      <Link to="/gm" className="gm-switch">Switch game</Link>
    </nav>
  );
}

/** A plain Games Master page: header with the game's name, the tabs, then the page. */
export function GmPage({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  const game = useOpenGame();
  return (
    <div className="desk">
      <header className="desk-header dark">
        <Link to="/gm" className="desk-title" title="Your games">Games Master</Link>
        <CopyBadge dark />
        <span style={{ fontSize: 14, color: '#C9D0CB' }}>{game.title} · {title}</span>
        {actions && <div className="row wrap" style={{ marginLeft: 'auto' }}>{actions}</div>}
      </header>
      <GmNav />
      <div className="desk-main">{children}</div>
    </div>
  );
}
