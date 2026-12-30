// The top of every page inside a game, the same in the Builder and the Games Master.
// Wide: the organiser bar, then one row (back to your games, the game's name, one status, its
// buttons), then the tabs. Narrow (the Builder's phone layout): one dark row (back, name and status,
// the main button, a menu holding everything else) and the tabs, which slide sideways.
// The name opens the game picker.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { NewGameDialog } from '../build/Games';
import { api, type ServerGame } from '../shared/api';
import { sortGames } from '../shared/gameList';
import { shortStatus, type StatusPart } from '../shared/headerStatus';
import { buildPath, gmPath } from '../shared/slug';
import { useDB, useGames, useOpenGame } from '../shared/store';
import { InstallButton } from './InstallButton';
import { OrgNav, OrgSwitcher, useAppLinks } from './OrgNav';
import { useWide } from './useWide';

type App = 'build' | 'gm';

export function GameHeader({ app, status, statusTitle, primary, tools, actions, issues = 0, tabs }: {
  app: App;
  status: StatusPart[];
  statusTitle?: string;
  /** The one button that stays in the bar on a phone. */
  primary?: ReactNode;
  /** More buttons: beside it when wide, in the menu on a phone. */
  tools?: ReactNode;
  /** This page's own buttons: in the bar when wide, in a row under the tabs on a phone. */
  actions?: ReactNode;
  issues?: number;
  tabs: ReactNode;
}) {
  const wide = useWide();
  const game = useOpenGame();
  const draftTitle = useDB().draft.title;
  const name = (app === 'build' ? draftTitle : game.title) || 'Untitled hunt';
  const [open, setOpen] = useState<'' | 'games' | 'menu'>('');
  const [creating, setCreating] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const nameBtn = useRef<HTMLButtonElement>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  useEffect(() => setOpen(''), [pathname, wide]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(''); };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen('');
      (open === 'menu' ? menuBtn : nameBtn).current?.focus();
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const home = app === 'gm' ? '/gm' : '/build/games';
  const parts = wide ? status : shortStatus(status);
  const line = (
    <span className="gh-status" role={app === 'build' ? 'status' : undefined} title={statusTitle}>
      {parts.map((p, i) => <span key={i}>{i > 0 && ' · '}<span className={`gh-${p.tone}`}>{p.tone === 'ok' && app === 'build' ? '✓ ' : ''}{p.text}</span></span>)}
    </span>
  );
  const picker = open === 'games' && <GamePicker app={app} home={home} onClose={() => setOpen('')} onNew={() => { setOpen(''); setCreating(true); }} />;
  const nameButton = (
    <button ref={nameBtn} type="button" className="gh-name" aria-expanded={open === 'games'} title={`${name}: switch game`} onClick={() => setOpen(open === 'games' ? '' : 'games')}>
      <span>{name}</span>{wide && <small aria-hidden>▾</small>}
    </button>
  );

  return (
    <header className={`game-header ${wide ? 'wide' : 'narrow'}`}>
      {wide ? <>
        <OrgNav />
        <div className="gh-bar" ref={box}>
          <Link to={home} className="gh-back">← Your games</Link>
          <span className="gh-pick">{nameButton}{picker}</span>
          {line}
          <span className="gh-actions">{actions}{tools}{primary}</span>
        </div>
      </> : (
        <div className="gh-bar" ref={box}>
          <Link to={home} className="gh-icon" aria-label="Your games">←</Link>
          <span className="gh-who">{nameButton}{line}</span>
          {primary}
          <button ref={menuBtn} type="button" className="gh-icon" aria-label={issues ? `Menu, ${issues} ${issues === 1 ? 'issue' : 'issues'}` : 'Menu'} aria-expanded={open === 'menu'} onClick={() => setOpen(open === 'menu' ? '' : 'menu')}>
            {open === 'menu' ? '✕' : '☰'}{issues > 0 && open !== 'menu' && <span className="gh-dot" aria-hidden />}
          </button>
          {picker}
          {open === 'menu' && <PhoneMenu app={app} home={home} tools={tools} issues={issues} onClose={() => setOpen('')} onSwitch={() => setOpen('games')} />}
        </div>
      )}
      {tabs}
      {!wide && actions && <div className="gh-page-actions">{actions}</div>}
      {creating && <NewGameDialog onClose={() => setCreating(false)} />}
    </header>
  );
}

const closeOnLink = (close: () => void) => (e: React.MouseEvent) => { if ((e.target as HTMLElement).closest('a')) close(); };

/** Every game you can open here, from the server; until it answers (or offline), those this device has opened. */
function GamePicker({ app, home, onClose, onNew }: { app: App; home: string; onClose: () => void; onNew: () => void }) {
  const { games: local } = useGames();
  const open = useOpenGame();
  const [mine, setMine] = useState<ServerGame[] | null>(null);
  useEffect(() => {
    let gone = false;
    api.myGames().then((r) => { if (!gone) setMine(r.games); }, () => undefined);
    return () => { gone = true; };
  }, []);
  const usable = (role: string) => app === 'gm' || role === 'owner' || role === 'editor';
  const games: { slug: string; title: string; role: string }[] = mine
    ? sortGames(mine, 'edited')
    : local.flatMap((g) => (g.cloud ? [{ slug: g.slug, title: g.title, role: g.cloud.role }] : []));
  return (
    <div className="gh-panel gh-games" role="group" aria-label="Switch game" onClick={closeOnLink(onClose)}>
      <ul>
        {games.filter((g) => usable(g.role)).map((g) => (
          <li key={g.slug}>
            {/* The setup role's Games Master is Setup. */}
            <Link className="gh-item" aria-current={g.slug === open.slug || undefined} to={app === 'gm' ? gmPath(g.slug, g.role === 'crew' ? 'setup' : '') : buildPath(g.slug)}>
              <span><b>{g.title}</b><small>{g.slug}</small></span>{g.slug === open.slug && <span aria-hidden>✓</span>}
            </Link>
          </li>
        ))}
      </ul>
      <div className="gh-panel-foot">
        <Link className="gh-item" to={home}>All your games…</Link>
        {app === 'build' && <button type="button" className="gh-item" onClick={onNew}>+ New game</button>}
      </div>
    </div>
  );
}

/** A phone's menu: this game's other places and tools, then what the organiser bar has when there's room. */
function PhoneMenu({ app, home, tools, issues, onClose, onSwitch }: { app: App; home: string; tools?: ReactNode; issues: number; onClose: () => void; onSwitch: () => void }) {
  const a = useAppLinks();
  const slug = useOpenGame().slug;
  return (
    <nav className="gh-panel gh-menu" aria-label="Menu" onClick={closeOnLink(onClose)}>
      <h2>This game</h2>
      {app === 'build' ? <Link className="gh-item" to={a.gm}>Games Master <small>run the hunt</small></Link>
        : a.canBuild && <Link className="gh-item" to={a.builder}>Builder <small>write the hunt</small></Link>}
      <a className="gh-item" href={a.player} target="_blank" rel="noopener">Player page ↗</a>
      {tools && <div className="gh-tools">{tools}</div>}
      {issues > 0 && <Link className="gh-item" to={buildPath(slug, 'issues')}>Issues <small>{issues} to sort out</small></Link>}
      <button type="button" className="gh-item" onClick={onSwitch}>Switch game</button>
      <h2>Cluehunt</h2>
      <Link className="gh-item" to={home}>Your games</Link>
      {a.signedIn && <Link className="gh-item" to="/workshop">Workshop</Link>}
      <Link className="gh-item" to="/">Home page</Link>
      <InstallButton className="gh-item gh-install" />
      <Link className="gh-item" to="/help">Help</Link>
      <Link className="gh-item" to="/about">About Cluehunt</Link>
      {a.who ? <>
        <h2>{a.who.name || a.who.email}</h2>
        {(a.who.orgs?.length ?? 0) > 1 && <div className="gh-tools"><OrgSwitcher orgs={a.who.orgs!} /></div>}
        <Link className="gh-item" to="/account/security">Account</Link>
        {a.organisation && <Link className="gh-item" to="/account/organisation">Organisation</Link>}
        {a.siteSettings && <Link className="gh-item" to="/account/admin">Site settings</Link>}
        <button type="button" className="gh-item" onClick={() => void a.signOut()}>Sign out</button>
      </> : a.signIn && <Link className="gh-item" to={a.signIn}>Sign in</Link>}
    </nav>
  );
}
