// The Games Master app's frame: the game's header and its own tabs. Everything for
// running a game on the day lives here; writing the hunt is the Builder's job.
import { GameHeader } from '../components/GameHeader';
import { SideTabs } from '../components/SideTabs';
import type { ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Qr } from '../components/Qr';
import { StorageFullNote } from '../components/StorageFull';
import { useOrgLinks } from '../play/GameRoutes';
import { gmStatus, type StatusPart } from '../shared/headerStatus';
import { allTeamStates, useCloudStatus, useDB, useOpenGame } from '../shared/store';

/** The top of every Games Master page: where the run is (or `status`), and the tabs. The setup role sees Setup and Pack up only. */
export function GmHeader({ status, primary, actions }: { status?: StatusPart[]; primary?: ReactNode; actions?: ReactNode }) {
  const O = useOrgLinks();
  const game = useOpenGame();
  const db = useDB();
  const cloud = useCloudStatus();
  const { session } = allTeamStates(db, 'live');
  const setupOnly = game.cloud?.role === 'crew';
  const tab = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : '');
  const run = { published: db.versions.length > 0, started: session.wavesStarted.size > 0, paused: !!session.paused, ended: !!session.ended };
  return (<>
    <GameHeader app="gm" primary={primary} actions={actions} status={status ?? gmStatus(cloud, run, !!game.cloud?.demo)}
      statusTitle={cloud.error ?? (cloud.lastSync ? `Phones that join this hunt show up here. Last synced ${new Date(cloud.lastSync).toLocaleTimeString()}.` : undefined)}
      tabs={<SideTabs label="Games Master" className="tabs">
      {!setupOnly && <NavLink end to={O.gm()} className={tab}>Console</NavLink>}
      {!setupOnly && <NavLink to={O.gm('teams')} className={tab}>Teams</NavLink>}
      {!setupOnly && <NavLink to={O.gm('day')} className={tab}>Event day</NavLink>}
      <NavLink to={O.gm('setup')} className={tab}>Setup</NavLink>
      {!setupOnly && <NavLink to={O.gm('rehearsal')} className={tab}>Rehearsal</NavLink>}
      {!setupOnly && <NavLink to={O.gm('test')} className={tab}>Test mode</NavLink>}
      {!setupOnly && <NavLink to={O.gm('print')} className={tab}>Print</NavLink>}
      <NavLink to={O.gm('pack-up')} className={tab}>Pack up</NavLink>
    </SideTabs>} />
    <StorageFullNote />
  </>);
}

/** A plain Games Master page: the header, then the page. */
export function GmPage({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="desk">
      <GmHeader actions={actions} />
      <div className="desk-main" role="region" aria-label={title}>{children}</div>
    </div>
  );
}

/** A phone-sized Games Master page (rehearsal, setup walk): the header and tabs stay on top. */
export function GmPhonePage({ title, children }: { title: string; children: ReactNode }) {
  useLocation(); // re-render (and redraw the QR) when the page's query changes
  return (
    <div className="gm-phone">
      <GmHeader />
      <div className="gm-phone-body" role="region" aria-label={title}>
        {children}
        <aside className="gm-phone-qr">
          <Qr text={location.href} size={132} label="QR code to open this page on your phone" />
          <span className="small muted" style={{ lineHeight: 1.45 }}>Best on your phone, walking the venue. Scan to open this page there (sign in with the same account).</span>
        </aside>
      </div>
    </div>
  );
}
