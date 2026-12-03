// Which game a page belongs to (BUILD_PLAN 2.0). Player URLs name their game
// (/g/<slug>/…); older links without one (/play/…, /t/<CODE>) are sent to the
// right game, or to a screen that asks for the game link or a team code.
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { IconQr } from '../components/Icons';
import { Scanner } from '../components/Scanner';
import { BUILD_SECTIONS, buildPath, GM_PAGES, gmPath, joinPath, parseGameLink, playPath, tagPath, type PlayScreen } from '../shared/slug';
import { api } from '../shared/api';
import { followDeviceGame, gameBySlug, openServerGame, switchGame, useOpenGame, startCloudSync, gameForCode, gameForJoinCode, loadServerGame, openGame, openGameBySlug, startSync, useGames, useLastPlayed, useTab, wantsServerCopy, type LoadResult } from '../shared/store';
import { Phone } from './PlayShell';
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

  const meta = gameBySlug(slug);
  useEffect(() => (meta?.server && tab.openId === meta.id ? startSync(meta.id) : undefined), [meta?.id, meta?.server, tab.openId]);

  if (!ready) return <Loading />;
  if (!meta) return <GameNotFound slug={slug} offline={state === 'offline'} />;
  return tab.pinned && meta.id === tab.openId ? <Outlet /> : null;
}

function Loading() {
  return (
    <Phone>
      <div className="phone-body" style={{ padding: '28px 24px 20px', justifyContent: 'center', alignItems: 'center' }}>
        <span className="muted" role="status">Loading the hunt…</span>
      </div>
    </Phone>
  );
}

/**
 * Layout for pages whose URL names no game (home, Builder, Games Master): the
 * device's open game, kept in step with the hunt server if it's a server game.
 */
export function DeviceScope() {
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

/** /build and /gm without a game (and older links like /build/teams): the device's open game. */
export function ToOpenGame({ app, sub }: { app: 'build' | 'gm'; sub?: string }) {
  const { search, hash } = useLocation();
  const slug = useOpenGame().slug;
  return <Navigate to={(app === 'build' ? buildPath(slug, sub) : gmPath(slug, sub)) + search + hash} replace />;
}

/**
 * Layout for /build/<slug>/… and /gm/<slug>/…: makes that game the device's
 * open game (so the setup walk and rehearsal follow it), loading it from the
 * hunt server if this device doesn't have it, then runs as DeviceScope.
 */
export function OrgGameScope({ app }: { app: 'build' | 'gm' }) {
  const { slug = '' } = useParams();
  const { games, active } = useGames();
  const [failed, setFailed] = useState<{ slug: string; error: string } | null>(null);
  const { pathname } = useLocation();
  // An organiser's copy, not a phone's playing copy of a published game. The
  // sample a device makes by itself gives way to a server game with its link.
  const own = games.find((g) => g.slug === slug && g.cloud) ?? games.find((g) => g.slug === slug && !g.server && !g.sample);
  const localSample = games.find((g) => g.slug === slug && g.sample && !g.server && !g.cloud);
  const meta = own ?? (failed?.slug === slug ? localSample : undefined);
  const reserved = (app === 'build' ? (BUILD_SECTIONS as readonly string[]) : (GM_PAGES as readonly string[])).includes(slug);

  useLayoutEffect(() => {
    if (!reserved && meta && meta.id !== active) switchGame(meta.id);
  }, [reserved, meta?.id, active]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (reserved || own) return;
    let live = true;
    void openServerGame(slug).then((error) => live && error && setFailed({ slug, error }));
    return () => {
      live = false;
    };
  }, [slug, reserved, !!own]); // eslint-disable-line react-hooks/exhaustive-deps

  if (reserved) return <ToOpenGame app={app} sub={slug} />;
  if (!meta) {
    if (failed?.slug !== slug) return <Loading />;
    return (
      <div className="desk-main" style={{ maxWidth: 640, paddingTop: 48 }}>
        <section className="card r16" style={{ gap: 10 }}>
          <h1 className="display" style={{ fontSize: 26 }}>Can’t open “{slug}”</h1>
          <span className="muted" style={{ lineHeight: 1.45 }}>It isn’t on this device, and the hunt server said: {failed.error} Sign in, or check you’re a member of this game.</span>
          <Link to="/build/games" className="btn" style={{ alignSelf: 'flex-start' }}>Go to Games</Link>
        </section>
      </div>
    );
  }
  // Crew place items and set stop locations: the setup plan and route walk only.
  const page = pathname.split('/')[3] ?? '';
  if (meta.cloud?.role === 'crew' && (app === 'gm' || !CREW_PAGES.has(page))) return <Navigate to={buildPath(slug, 'setup')} replace />;
  return meta.id === active ? <DeviceScope /> : null;
}

const CREW_PAGES = new Set(['setup', 'walk']);

const SCREENS = new Set<string>(['clue', 'scan', 'challenge', 'hot-cold', 'ranks', 'finale']);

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
  const nav = useNavigate();
  const last = useLastPlayed();
  const { games } = useGames();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);

  const [busy, setBusy] = useState(false);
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
    <Phone>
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
            <input className="fld" placeholder="e.g. ROSE-42" value={text} autoCapitalize="none" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && text.trim() && go(text)} style={{ fontWeight: 400 }} />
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
        {games.length > 0 && (
          <section className="col" style={{ gap: 6 }}>
            <span className="small muted">Hunts on this phone</span>
            {games.map((g) => (
              <Link key={g.id} to={joinPath(g.slug)} className="screen"><b style={{ fontWeight: 600 }}>{g.title}</b><span className="muted small">/g/{g.slug}</span></Link>
            ))}
          </section>
        )}
      </div>
    </Phone>
  );
}
