// The organiser apps' top bar, the same on every organiser page: the Builder, the Workshop and the
// Games Master, then installing and your account. Inside a game, the Builder and the Games Master
// open that game; Player opens its player app in a new window. The player app (/g/…, /play) has its
// own screens and never shows this bar.
//
// It offers only what you may use (the server checks again): signed out, just Sign in. Signed in,
// any organiser can make games (the Builder) and keep puzzles (the Workshop). In a game, the Builder
// only for its owners and editors; its Games Master for every role (the setup role sees Setup and
// Pack up there). Site settings only for site administrators.
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useParams } from 'react-router-dom';
import { useOrganiser } from '../auth/organiser';
import { api, currentOrg, pickedOrg, type MyOrg, type Organiser } from '../shared/api';
import { buildPath, gmPath, joinPath } from '../shared/slug';
import { useOpenGame } from '../shared/store';
import { signInPath } from '../shared/signIn';
import { InstallButton } from './InstallButton';
import { okToLeave } from './Unsaved';

/** Whether they manage an organisation, and whether they run the site: which of those pages to link to. */
export const managesOrg = (who: Organiser) => !!who.siteAdmin || !!who.orgs?.some((o) => o.role === 'admin');
export const runsSite = (who: Organiser) => !!(who.siteAdmin || who.secondStep);

/** Where the organiser apps' links go from here, and which you may use: for the bar, and a phone's menu (GameHeader.tsx). */
export function useAppLinks() {
  const { who, setWho } = useOrganiser();
  const { slug: routeSlug } = useParams();
  const here = useLocation();
  const game = useOpenGame();
  // On a page whose address names no game (the Workshop, the games lists, Account), the game open in
  // the Builder or the Games Master is still the one their links open.
  const slug = routeSlug ?? (game.cloud ? game.slug : undefined);
  const signedIn = !!who && who !== 'offline';
  // With the server out of reach, the games on this device still open: offer the apps.
  const apps = signedIn || who === 'offline';
  const role = slug ? game.cloud?.role : undefined;
  const canBuild = !game.cloud || role === 'owner' || role === 'editor';
  // Anyone can make games: off a game's own pages, the Builder is there, at the games list if you
  // can't edit the open one.
  const builderHere = !routeSlug || canBuild;
  const builder = slug && canBuild ? buildPath(slug) : '/build/games';
  const gm = slug ? gmPath(slug, role === 'crew' ? 'setup' : '') : '/gm';
  const me = signedIn ? who : null;
  return {
    apps, signedIn, builderHere, builder, gm,
    who: me,
    canBuild: !!slug && canBuild,
    gmName: role === 'crew' ? 'Setup' : 'Games Master',
    /** The player app: this game's join page, or any game's. */
    player: slug ? joinPath(slug) : '/play/join',
    inGame: !!slug,
    organisation: !!me && managesOrg(me),
    siteSettings: !!me && runsSite(me),
    /** Set once we know you're signed out. */
    signIn: who === null ? signInPath(here) : '',
    signOut: async () => {
      if (!okToLeave()) return;
      await api.logout().catch(() => {});
      setWho(null);
      window.location.assign('/build/games');
    },
  };
}

export function OrgNav() {
  const { apps, signedIn, builderHere, builder, gm, who, gmName, player, inGame, signIn, signOut } = useAppLinks();
  const { pathname } = useLocation();
  const on = (prefix: string) => (pathname === prefix || pathname.startsWith(`${prefix}/`) ? 'active' : '');
  return (
    <nav aria-label="Organiser apps" className="org-nav">
      <Link to="/" className="org-brand" title="Cluehunt home">Cluehunt</Link>
      {apps && <>
        {builderHere && <NavLink to={builder} className={() => on('/build')}>Builder</NavLink>}
        {signedIn && <NavLink to="/workshop" className={() => on('/workshop')}>Workshop</NavLink>}
        <NavLink to={gm} className={() => on('/gm')}>{gmName}</NavLink>
      </>}
      {/* The player app, in its own window so the organiser page stays put: this game's join page, or any game's. */}
      <a href={player} target="_blank" rel="noopener" title={inGame ? 'Open this game’s player app in a new window' : 'Open the player app in a new window'}>Player ↗</a>
      <span className="grow" />
      {who && (who.orgs?.length ?? 0) > 1 && <OrgSwitcher orgs={who.orgs!} />}
      {/* Installing as an app: an icon, with its name as a tooltip. */}
      <InstallButton className="org-install" label="" />
      {who ? <AccountMenu who={who} active={on('/account')} onSignOut={() => void signOut()} />
        : signIn && <Link to={signIn}>Sign in</Link>}
    </nav>
  );
}

/** For someone in several organisations: whose games and Workshop to show, and where new games, puzzles and keys go. */
export function OrgSwitcher({ orgs }: { orgs: MyOrg[] }) {
  return (
    <select className="org-switch" aria-label="Organisation" title="Whose games and Workshop you see, and where new games, puzzles and API keys go" value={currentOrg(orgs)!.id}
      onChange={(e) => {
        if (!okToLeave()) return;
        pickedOrg.set(e.target.value);
        // The Organisation page shows the one picked here, not the one its address was opened with.
        if (window.location.pathname.startsWith('/account/organisation')) window.location.assign('/account/organisation');
        else window.location.reload();
      }}>
      {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select>
  );
}

/** Your name, opening a menu: your email, Account, Site settings (site administrators) and Sign out. */
function AccountMenu({ who, active, onSignOut }: { who: Organiser; active: string; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  // Open towards the side with room: on a narrow screen the bar wraps and the button may be on the left.
  const [side, setSide] = useState<'left' | 'right'>('right');
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    // Close on a click elsewhere, or Escape (back to the button).
    const click = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('mousedown', click);
    document.addEventListener('keydown', key);
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => { document.removeEventListener('mousedown', click); document.removeEventListener('keydown', key); };
  }, [open]);
  // Up and down arrows move between the menu's items.
  const arrows = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
  };
  const name = who.name || who.email;
  return (
    <div className="org-account" ref={box}>
      <button ref={button} type="button" className={`org-account-btn ${active}`} aria-haspopup="menu" aria-expanded={open} onClick={() => { const r = button.current?.getBoundingClientRect(); setSide(r && r.right < 240 ? 'left' : 'right'); setOpen(!open); }} title={who.email}>
        {name} <span aria-hidden>▾</span>
      </button>
      {open && (
        <div className={`org-menu ${side}`} role="menu" aria-label="Your account" onKeyDown={arrows}>
          <div className="org-menu-who">{who.name && <b>{who.name}</b>}<span>{who.email}</span></div>
          <Link role="menuitem" to="/account/security">Account</Link>
          {managesOrg(who) && <Link role="menuitem" to="/account/organisation" title="Its people, their roles and invites">Organisation</Link>}
          {runsSite(who) && <Link role="menuitem" to="/account/admin" title="Accounts, the password rule and the messages every game shares">Site settings</Link>}
          <hr />
          <Link role="menuitem" to="/help">Help</Link>
          <Link role="menuitem" to="/about" title="Version, who runs this site, and privacy">About Cluehunt</Link>
          <hr />
          <button role="menuitem" type="button" title="Sign out on this device; your other devices stay signed in" onClick={onSignOut}>Sign out</button>
        </div>
      )}
    </div>
  );
}
