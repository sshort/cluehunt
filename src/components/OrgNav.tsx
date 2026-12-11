// The organiser apps' top bar, the same on every organiser page: the Builder, the Workshop and the
// Games Master, then installing and your account. Inside a game, the Builder and the Games Master
// open that game; Player opens its player app in a new window. The player app (/g/…, /play) has its
// own screens and never shows this bar.
//
// It offers only what you may use (the server checks again): signed out, just Sign in. Signed in,
// any organiser can make games (the Builder) and keep puzzles (the Workshop). In a game, the Builder
// only for its owners and editors; its Games Master for every role (the setup role sees Setup and
// Pack up there). Administration only for site administrators.
import { Link, NavLink, useLocation, useParams } from 'react-router-dom';
import { useOrganiser } from '../auth/organiser';
import { api } from '../shared/api';
import { buildPath, gmPath, joinPath } from '../shared/slug';
import { useOpenGame } from '../shared/store';
import { InstallButton } from './InstallButton';

export function OrgNav() {
  const { who, setWho } = useOrganiser();
  const { slug } = useParams();
  const { pathname } = useLocation();
  const game = useOpenGame();
  const signedIn = !!who && who !== 'offline';
  // With the server out of reach, the games on this device still open: offer the apps.
  const apps = signedIn || who === 'offline';
  const role = slug ? game.cloud?.role : undefined;
  const builderHere = !slug || !game.cloud || role === 'owner' || role === 'editor';
  const builder = slug ? buildPath(slug) : '/build/games';
  const gm = slug ? gmPath(slug, role === 'crew' ? 'setup' : '') : '/gm';
  const on = (prefix: string) => (pathname === prefix || pathname.startsWith(`${prefix}/`) ? 'active' : '');
  return (
    <nav aria-label="Organiser apps" className="org-nav">
      <Link to="/" className="org-brand" title="Cluehunt home">Cluehunt</Link>
      {apps && <>
        {builderHere && <NavLink to={builder} className={() => on('/build')}>Builder</NavLink>}
        {signedIn && <NavLink to="/workshop" className={() => on('/workshop')}>Workshop</NavLink>}
        <NavLink to={gm} className={() => on('/gm')}>{role === 'crew' ? 'Setup' : 'Games Master'}</NavLink>
      </>}
      {/* The player app, in its own window so the organiser page stays put: this game's join page, or any game's. */}
      <a href={slug ? joinPath(slug) : '/play/join'} target="_blank" rel="noopener" title={slug ? 'Open this game’s player app in a new window' : 'Open the player app in a new window'}>Player ↗</a>
      <span className="grow" />
      <InstallButton className="org-install" />
      {signedIn ? <>
        <span className="org-who" title={who.email}>{who.name || who.email}</span>
        <NavLink to="/account/security" className={() => on('/account/security')}>Account</NavLink>
        {who.siteAdmin && <NavLink to="/account/admin" className={() => on('/account/admin')}>Administration</NavLink>}
        <button type="button" className="org-signout" title="Sign out on this device; your other devices stay signed in" onClick={async () => { await api.logout().catch(() => {}); setWho(null); window.location.assign('/build/games'); }}>Sign out</button>
      </> : who === null && <Link to="/build/games">Sign in</Link>}
    </nav>
  );
}
