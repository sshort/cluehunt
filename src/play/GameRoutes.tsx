// Which game a page belongs to (BUILD_PLAN 2.0). Player URLs name their game
// (/g/<slug>/…); older links without one (/play/…, /t/<CODE>) are sent to the
// right game, or to a screen that asks for the game link or a team code.
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { IconQr } from '../components/Icons';
import { InstallButton } from '../components/InstallButton';
import { Scanner } from '../components/Scanner';
import { BUILD_SECTIONS, buildPath, GM_PAGES, gmPath, joinPath, parseGameLink, playPath, tagPath, type PlayScreen } from '../shared/slug';
import { api, ApiFailure } from '../shared/api';
import { followDeviceGame, playCopy, openServerGame, switchGame, useOpenGame, startCloudSync, gameForCode, gameForJoinCode, loadServerGame, openGame, openGameBySlug, pruneMissingPlayCopies, startSync, useGames, useContinuable, useLastPlayed, useTab, wantsServerCopy, type LoadResult } from '../shared/store';
import { Phone } from './PlayShell';
import { usePlayerTheme } from './theme';
import { CloudStatusPill } from '../components/CloudStatus';

/** Links within the game this page belongs to. */
export function useGameLinks() {
  const { slug: param } = useParams();
  const slug = param ?? openGame().slug;
  return {
    slug,
    join: joinPath(slug),
    play: (screen: PlayScreen) => playPath(slug, screen),
    tag: (code: string) => tagPath(slug, code),
  };
}

/**
 * Layout for /g/:slug/…: opens that game in this tab before showing the page,
 * loading it from the hunt server first if this phone doesn't have it, and
 * keeps a server game in step with the other phones while the page is open.
 */
export function GameScope() {
  const { slug = '' } = useParams();
  const tab = useTab();
  const games = useGames();
  const [load, setLoad] = useState<{ slug: string; result: LoadResult | 'loading' } | null>(null);
  const state = load?.slug === slug ? load.result : null;

  useEffect(() => {
    if (!wantsServerCopy(slug)) return;
    let live = true;
    setLoad({ slug, result: 'loading' });
    loadServerGame(slug).then((result) => live && setLoad({ slug, result }));
    return () => {
      live = false;
    };
  }, [slug]);

  const ready = state !== 'loading' && !(state === null && wantsServerCopy(slug));
  useLayoutEffect(() => {
    if (ready) openGameBySlug(slug);
  }, [slug, games, ready]);

  const meta = playCopy(slug);
  useEffect(() => (meta?.server && tab.openId === meta.id ? startSync(meta.id) : undefined), [meta?.id, meta?.server, tab.openId]);

  if (!ready) return <Loading />;
  if (!meta) return <GameNotFound slug={slug} offline={state === 'offline'} />;
  return tab.pinned && meta.id === tab.openId ? <Outlet /> : null;
}

function Loading() {
  const theme = usePlayerTheme(null);
  return (
    <Phone theme={theme}>
      <div className="phone-body" style={{ padding: '28px 24px 20px', justifyContent: 'center', alignItems: 'center' }}>
        <span className="muted" role="status">Loading the hunt…</span>
      </div>
    </Phone>
  );
}

/** An organiser game, once open in this tab: kept in step with the hunt server. */
function OrgSession() {
  const tab = useTab();
  const { active, games } = useGames();
  useLayoutEffect(() => followDeviceGame(), [tab.pinned, active]);
  const ready = !tab.pinned && tab.openId === active;
  const cloud = !!games.find((g) => g.id === active)?.cloud;
  useEffect(() => (ready && cloud ? startCloudSync(active) : undefined), [ready, cloud, active]);
  return ready ? <><Outlet /><CloudStatusPill /></> : null;
}

/** Links to the open game's organiser pages (/build/<slug>/…, /gm/<slug>/…). */
export function useOrgLinks() {
  const slug = useOpenGame().slug;
  return { slug, build: (sub = '') => buildPath(slug, sub), gm: (sub = '') => gmPath(slug, sub) };
}

/** A Games Master page of the game in the link (/build/<slug>/setup and other moved pages). */
export function ToGm({ sub = '' }: { sub?: string }) {
  const { slug = '' } = useParams();
  const { search } = useLocation();
  return <Navigate to={gmPath(slug, sub) + search} replace />;
}

/** Older links without a game (/setup/walk, /test/rehearsal): that page in this device's server game, or the list. */
export function ToLastGm({ sub }: { sub: string }) {
  const { search } = useLocation();
  const open = useOpenGame();
  return <Navigate to={open.cloud ? gmPath(open.slug, sub) + search : '/gm'} replace />;
}

/**
 * Layout for /build/<slug>/… and /gm/<slug>/…: opens that game from the hunt
 * server and keeps it in step. Each role sees its own app: owners and editors
 * the Builder, Games Masters the Games Master, the setup role its Setup and
 * Pack up pages.
 */
export function OrgGameScope({ app }: { app: 'build' | 'gm' }) {
  const { slug = '' } = useParams();
  const { games, active } = useGames();
  const [failed, setFailed] = useState<{ slug: string; error: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { pathname } = useLocation();
  // Organiser pages only ever show the hunt server's copy of a game.
  const meta = games.find((g) => g.slug === slug && g.cloud);
  const own = meta;
  const reserved = (app === 'build' ? (BUILD_SECTIONS as readonly string[]) : (GM_PAGES as readonly string[])).includes(slug);

  useLayoutEffect(() => {
    if (!reserved && meta && meta.id !== active) switchGame(meta.id);
  }, [reserved, meta?.id, active]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (reserved || own) return;
    let live = true;
    setFailed(null);
    void openServerGame(slug).then((error) => live && error && setFailed({ slug, error }));
    return () => {
      live = false;
    };
  }, [slug, reserved, !!own, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  if (reserved) return <Navigate to={app === 'build' ? '/build' : '/gm'} replace />;
  if (!meta) {
    if (failed?.slug !== slug) return <Loading />;
    return <ServerGameGate slug={slug} app={app} error={failed.error} retry={() => setAttempt((n) => n + 1)} />;
  }
  const page = pathname.split('/')[3] ?? '';
  const role = meta.cloud?.role;
  if (app === 'build' && (role === 'gm' || role === 'crew')) return <Navigate to={gmPath(slug, role === 'crew' ? 'setup' : '')} replace />;
  if (app === 'gm' && role === 'crew' && !SETUP_PAGES.has(page)) return <Navigate to={gmPath(slug, 'setup')} replace />;
  return meta.id === active ? <OrgSession /> : null;
}

/** The setup role (stored as "crew") places items and packs them up again. */
const SETUP_PAGES = new Set(['setup', 'pack-up']);

/**
 * The hunt server couldn't give this device the game: say why, and let the
 * organiser sign in right here. A practice copy on this device is offered as
 * a separate, plainly named choice.
 */
function ServerGameGate({ slug, app, error, retry }: { slug: string; app: 'build' | 'gm'; error: string; retry: () => void }) {
  const [who, setWho] = useState<'checking' | 'signed-out' | 'signed-in' | 'offline'>('checking');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [loginError, setLoginError] = useState('');
  useEffect(() => {
    api.me().then(() => setWho('signed-in'), (err) => setWho(err instanceof ApiFailure && err.status === 0 ? 'offline' : 'signed-out'));
  }, []);
  const login = async () => {
    setBusy(true);
    setLoginError('');
    try {
      await api.login(email.trim(), password);
      retry();
    } catch (err) {
      setLoginError((err as Error).message);
      setBusy(false);
    }
  };
  const what = app === 'gm' ? 'run' : 'edit';
  return (
    <div className="desk-main" style={{ maxWidth: 560, paddingTop: 48 }}>
      <section className="card r16" style={{ gap: 12 }}>
        {who === 'checking' ? (
          <Loading />
        ) : who === 'signed-out' ? (
          <>
            <h1 className="display" style={{ fontSize: 26 }}>Sign in to {what} “{slug}”</h1>
            <span className="muted" style={{ lineHeight: 1.45 }}>Games live on the hunt server, where players’ phones join them. Sign in with your organiser account to {what} this one here.</span>
            <form className="col" style={{ gap: 10 }} onSubmit={(e) => { e.preventDefault(); void login(); }}>
              <label className="lbl">Email<input className="fld" type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} /></label>
              <label className="lbl">Password<input className="fld" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
              {loginError && <div className="err small" role="alert">{loginError}</div>}
              <button className="btn" disabled={!email.trim() || !password || busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
            </form>
            <Link to="/account/forgot" className="small">Forgot your password?</Link>
          </>
        ) : (
          <>
            <h1 className="display" style={{ fontSize: 26 }}>Can’t open “{slug}”</h1>
            <span className="muted" style={{ lineHeight: 1.45 }}>
              {who === 'offline' ? 'The hunt server can’t be reached from here. Check the connection and try again.' : <>The hunt server said: {error} Check you’re a member of this game, or open it from Games.</>}
            </span>
            <div className="row wrap" style={{ gap: 8 }}>
              <button className="btn" onClick={retry}>Try again</button>
              <Link to={app === 'gm' ? '/gm' : '/build/games'} className="btn outline">Your games</Link>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

const SCREENS = new Set<string>(['clue', 'scan', 'challenge', 'hot-cold', 'ranks', 'finale', 'about']);

/** /play and /play/<screen>: the game this phone last joined, or ask which game. */
export function LegacyPlay() {
  const { screen = 'clue' } = useParams();
  const last = useLastPlayed();
  if (!last) return <PickGame />;
  return <Navigate to={playPath(last.slug, (SCREENS.has(screen) ? screen : 'clue') as PlayScreen)} replace />;
}

/** /t/<CODE>, printed before links named their game: find the game with that code. */
export function LegacyTag() {
  const { code = '' } = useParams();
  const local = gameForCode(code);
  const [remote, setRemote] = useState<{ code: string; slug: string | null } | null>(null);
  useEffect(() => {
    if (local) return;
    let live = true;
    api.tag(code).then((r) => live && setRemote({ code, slug: r.slug }), () => live && setRemote({ code, slug: null }));
    return () => {
      live = false;
    };
  }, [code, local]);
  const slug = local?.slug ?? (remote?.code === code ? remote.slug : undefined);
  if (slug) return <Navigate to={tagPath(slug, code)} replace />;
  if (slug === undefined) return <Loading />;
  return <PickGame note={`We can’t tell which hunt tag ${code.toUpperCase()} belongs to. Open the link on your invitation or type your team code, then scan it again.`} />;
}

function GameNotFound({ slug, offline }: { slug: string; offline: boolean }) {
  return (
    <PickGame
      note={
        offline ? (
          <>No signal, so we can’t load the hunt <b>{slug}</b> yet. Find signal or the venue Wi-Fi and open the link again. Once it’s loaded, it works in dead spots too.</>
        ) : (
          <>We can’t find a hunt called <b>{slug}</b>. It may not be published yet. Check the link, or try your team code.</>
        )
      }
    />
  );
}

/** "Which hunt?": a game link (typed or scanned) or a team code / starter key. */
export function PickGame({ note }: { note?: ReactNode }) {
  const theme = usePlayerTheme(null);
  const nav = useNavigate();
  const last = useContinuable();
  const { games } = useGames();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);

  const [busy, setBusy] = useState(false);
  // Only hunts players play here: player copies of server games (not an organiser's
  // own copies or old samples), each once, and none the server has since removed.
  const copies = games.filter((g) => g.server);
  const joinable = copies.filter((g, i) => copies.findIndex((x) => x.slug === g.slug) === i);
  useEffect(() => void pruneMissingPlayCopies(), []);
  const go = async (input: string) => {
    setError('');
    const link = parseGameLink(input);
    if (link) return nav(link.code ? tagPath(link.slug, link.code) : joinPath(link.slug));
    const toJoin = (slug: string, f: { teamCode?: string; starterKey?: string }) =>
      nav(joinPath(slug) + (f.teamCode ? `?team=${encodeURIComponent(f.teamCode)}` : `?key=${encodeURIComponent(f.starterKey ?? '')}`));
    const found = gameForJoinCode(input);
    if (found) return toJoin(found.game.slug, found);
    setBusy(true);
    try {
      const r = await api.lookup(input);
      return toJoin(r.slug, r);
    } catch (err) {
      setError(
        err instanceof Error && 'status' in err && err.status === 0
          ? 'No signal right now, so we can’t look that code up. Find signal or the venue Wi-Fi, or use the link on your invitation.'
          : 'We don’t recognise that. Use the link or QR code on your invitation, or the team code on your table card.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Phone theme={theme}>
      <div className="phone-body" style={{ padding: '28px 24px 20px' }}>
        <div className="col" style={{ gap: 6 }}>
          <div className="eyebrow">WELCOME, GUESTS</div>
          <h1 className="display" style={{ fontSize: 32, lineHeight: 1.05 }}>Which hunt?</h1>
        </div>
        {note && <div className="note" role="status" style={{ lineHeight: 1.45 }}>{note}</div>}
        {last && (
          <Link to={playPath(last.slug, 'clue')} className="btn big">Continue {last.title}</Link>
        )}
        <section className="card r16">
          <label className="lbl" style={{ color: 'var(--ink)' }}>Game link or team code
            <input className="fld" placeholder="e.g. ABCD-1234" value={text} autoCapitalize="none" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && text.trim() && go(text)} style={{ fontWeight: 400 }} />
          </label>
          <button className="btn" disabled={!text.trim() || busy} onClick={() => go(text)}>{busy ? 'Looking…' : 'Find the hunt'}</button>
          {scanning ? (
            <>
              <Scanner height={240} hint="Point at the QR code on your invitation or table card" onResult={(t) => { setScanning(false); go(t); }} />
              <button className="mini" style={{ alignSelf: 'center' }} onClick={() => setScanning(false)}>Cancel</button>
            </>
          ) : (
            <button className="btn outline" style={{ height: 48, borderRadius: 12 }} onClick={() => setScanning(true)}>
              <IconQr size={20} /> Scan the QR on your invitation
            </button>
          )}
        </section>
        {error && <div className="err" role="alert">{error}</div>}
        {joinable.length > 0 && (
          <section className="col" style={{ gap: 6 }}>
            <span className="small muted">Hunts on this phone</span>
            {joinable.map((g) => (
              <Link key={g.id} to={joinPath(g.slug)} className="screen"><b style={{ fontWeight: 600 }}>{g.title}</b><span className="muted small">/g/{g.slug}</span></Link>
            ))}
          </section>
        )}
        <div className="col" style={{ alignItems: 'center', gap: 6, marginTop: 'auto' }}>
          <InstallButton className="ghost" label="Install the hunt app" />
        </div>
      </div>
    </Phone>
  );
}
