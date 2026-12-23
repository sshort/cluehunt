import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Navigate, NavLink } from 'react-router-dom';
import { IconClue, IconInfo, IconMeter, IconRanks, IconScan } from '../components/Icons';
import { InstallButton } from '../components/InstallButton';
import { featuresOf } from '../shared/features';
import * as E from '../shared/engine';
import { buzz, fx } from '../shared/feedback';
import { useInstall } from '../shared/install';
import { useOnline } from '../shared/offline';
import { dismissRefusedSolves, shareWhere, teamState, useDB, useMe, useNow, usePendingSync, useRefusedSolves } from '../shared/store';
import { useGameLinks } from './GameRoutes';
import { usePlayerTheme } from './theme';
import type { HuntEvent } from '../shared/types';

const SEEN = 'cluehunt.seen.v1';
const INSTALL_DISMISSED = 'cluehunt.installBanner.v1';

/** Offer to install where the browser can do it in one tap (Chrome, Edge, Samsung). */
function InstallBanner() {
  const { state } = useInstall();
  const [hidden, setHidden] = useState(() => localStorage.getItem(INSTALL_DISMISSED) === '1');
  if (state !== 'prompt' || hidden) return null;
  return (
    <div className="install-banner">
      <span className="grow">Install the hunt app for one-tap access and play in poor signal.</span>
      <InstallButton className="mini" label="Install" />
      <button className="x" aria-label="Not now" onClick={() => { localStorage.setItem(INSTALL_DISMISSED, '1'); setHidden(true); }}>×</button>
    </div>
  );
}

/** A phone-shaped page. `theme`: a player page's look (organisers' phone pages leave it out). */
export function Phone({ children, banner, theme }: { children: ReactNode; banner?: ReactNode; theme?: 'outdoor' | 'indoor' }) {
  const online = useOnline();
  const pending = usePendingSync();
  return (
    <div className="phone" data-theme={theme}>
      <div className="phone-inner">
        {banner}
        {!online && (
          <div className="mode-banner" role="status" style={{ background: 'var(--sand)', color: 'var(--body)', textTransform: 'none', letterSpacing: 0, fontWeight: 500 }}>
            No signal. Scans, puzzles and hints keep working on this phone and catch up when you’re back in signal.
            {pending > 0 && ` ${pending} ${pending === 1 ? 'update' : 'updates'} saved here, waiting to send.`}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

/** Send players back to their clue from a screen whose feature this game doesn't use. */
export function FeatureGate({ on, children }: { on: boolean; children: ReactNode }) {
  const L = useGameLinks();
  return on ? <>{children}</> : <Navigate to={L.play('clue')} replace />;
}

/** Player layout: needs a joined player; shows the tab bar and GM messages. */
/**
 * Hunts that share positions (trackTeams): while the team is playing, this phone tells the Games Master
 * where it is about once a minute, unless a teammate's phone just did. Only while the hunt is open on
 * screen: nothing runs in the background.
 */
function useShareWhere(active: boolean, me: ReturnType<typeof useMe>, events: HuntEvent[]) {
  const latest = useRef({ me, events });
  latest.current = { me, events };
  useEffect(() => {
    if (!active || !('geolocation' in navigator)) return;
    const id = navigator.geolocation.watchPosition((p) => {
      const { me: m, events: ev } = latest.current;
      if (!m) return;
      const now = Date.now();
      const recent = ev.some((e) => e.kind === 'where' && e.teamId === m.team.id && now - e.t < E.WHERE_EVERY_MS);
      if (!recent) shareWhere(m, { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy });
    }, () => undefined, { enableHighAccuracy: false, maximumAge: 30_000, timeout: 60_000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [active]);
}

function toastTitle(e: HuntEvent): string {
  if (e.kind === 'gm_points') {
    const pts = Number(e.data?.pts ?? 0);
    return pts > 0 ? `+${pts} pts from the Games Master` : `${pts} pts from the Games Master`;
  }
  if (e.kind === 'gm_reject') return 'Not quite done yet';
  return e.kind === 'gm_message' ? 'Message from the Games Master' : 'Announcement';
}

function toastText(e: HuntEvent): string {
  if (e.kind === 'gm_points') return String(e.data?.reason ?? '') || (Number(e.data?.pts) > 0 ? 'Well done!' : 'Points taken away.');
  if (e.kind === 'gm_reject') return String(e.data?.reason ?? '') || 'The Games Master has sent you back to finish this checkpoint.';
  return String(e.data?.text ?? '');
}

export function PlayShell({ children, dark = false, tabs = true }: { children: ReactNode; dark?: boolean; tabs?: boolean }) {
  const me = useMe();
  const pending = usePendingSync();
  const refused = useRefusedSolves();
  const db = useDB();
  const L = useGameLinks();
  const now = useNow(5000);
  const [seen, setSeen] = useState<string[]>(() => JSON.parse(localStorage.getItem(SEEN) ?? '[]'));
  const [toast, setToast] = useState<HuntEvent | null>(null);

  const ctx = me ? teamState(db, me.team) : null;
  const theme = usePlayerTheme(ctx?.hunt);
  // The Games Master's points for this team, and a checkpoint sent back, pop up like messages.
  const fromGm = me ? db.events.filter((e) => e.teamId === me.team.id && e.session === me.team.session && (e.kind === 'gm_points' || e.kind === 'gm_reject')) : [];
  const incoming = ctx ? [...ctx.session.announcements.filter((a) => a.t >= (ctx.st.startedAt ?? 0) - 3600_000), ...ctx.st.messages, ...fromGm].sort((a, b) => a.t - b.t) : [];
  const unseen = incoming.filter((e) => !seen.includes(e.id));
  const next = unseen[0] ?? null;

  useEffect(() => {
    if (next && next.id !== toast?.id) setToast(next);
  }, [next, toast?.id]);

  const sharing = !!ctx?.hunt.trackTeams && ctx.st.started && !ctx.st.finished && !ctx.session.ended && !ctx.session.paused;
  useShareWhere(sharing, me, db.events);

  // The hunt's time limit: a banner for the last 15 minutes, and a sounded alert once at each warning.
  const left = ctx && !ctx.session.ended ? E.timeLeftMs(ctx.hunt, ctx.st, now, E.eventDay(ctx.hunt, db.events).timeLimitMin) : null;
  const stage = E.countdownStage(left);
  const [warned, setWarned] = useState<string | null>(null);
  useEffect(() => {
    if (!stage || !me) return;
    const key = `cluehunt.countdown.${me.team.id}.${ctx!.st.startedAt}.${stage}`;
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
    setWarned(COUNTDOWN_TEXT[stage]);
    if (stage === 'up') fx.fanfare();
    else fx.jingle();
    buzz([120, 80, 120]);
  }, [stage]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!me || !ctx) return <Navigate to={L.join} replace />;

  const dismiss = () => {
    if (!toast) return;
    const s = [...seen, toast.id];
    setSeen(s);
    localStorage.setItem(SEEN, JSON.stringify(s));
    setToast(null);
  };

  const { session } = ctx;
  const banner = session.ended ? (
    <div className="mode-banner" style={{ background: 'var(--ink)', color: 'var(--brass)' }}>THE HUNT HAS ENDED · JOIN THE TOAST</div>
  ) : session.paused ? (
    <div className="mode-banner" style={{ background: 'var(--warn-bg)', color: 'var(--brass-text)' }}>PAUSED BY THE GAMES MASTER</div>
  ) : stage === 'up' ? (
    <div className="mode-banner" role="timer" style={{ background: 'var(--error-bg)', color: 'var(--error)' }}>TIME’S UP · HEAD BACK TO THE GAMES MASTER</div>
  ) : stage && left !== null ? (
    <div className="mode-banner" role="timer" style={{ background: 'var(--warn-bg)', color: 'var(--brass-text)' }}>{Math.ceil(left / 60000)} MIN LEFT</div>
  ) : me.team.session === 'test' ? (
    <div className="mode-banner" style={{ background: 'var(--warn-bg)', color: 'var(--brass-text)' }}>TEST MODE</div>
  ) : null;

  return (
    <div className="phone" data-theme={theme}>
      <div className={dark ? 'phone-inner keep-light' : 'phone-inner'} style={dark ? { background: 'var(--ink)' } : undefined}>
        {banner}
        {sharing && <div className="sharing-where" role="note">📍 Sharing your team’s location with the Games Master while you play</div>}
        {toast && (
          <div className="toast" role="status">
            <div className="grow">
              <div className="small" style={{ color: 'var(--brass)', fontWeight: 600, marginBottom: 2 }}>{toastTitle(toast)}</div>
              {toastText(toast)}
            </div>
            <button onClick={dismiss}>OK</button>
          </div>
        )}
        {warned && !toast && (
          <div className="toast" role="alert">
            <div className="grow">
              <div className="small" style={{ color: 'var(--brass)', fontWeight: 600, marginBottom: 2 }}>Time check</div>
              {warned}
            </div>
            <button onClick={() => setWarned(null)}>OK</button>
          </div>
        )}
        <InstallBanner />
        {pending > 0 && <div className="mode-banner" role="status" style={{ background: 'var(--sand)', color: 'var(--body)', textTransform: 'none', letterSpacing: 0, fontWeight: 500 }}>{pending} {pending === 1 ? 'action is' : 'actions are'} provisional until the hunt server checks {pending === 1 ? 'it' : 'them'}.</div>}
        {refused.length > 0 && (
          <div className="toast" role="alert">
            <div className="grow">
              <div className="small" style={{ color: 'var(--brass)', fontWeight: 600, marginBottom: 2 }}>Not added to your score</div>
              The hunt server didn’t accept {refused.map((e) => {
                const i = ctx.hunt.stops.findIndex((s) => s.id === e.stopId);
                return `Checkpoint ${i < 0 ? '?' : E.stopLabel(ctx.hunt, i)}${typeof e.data?.input === 'string' ? ` (“${e.data.input}”)` : ''}`;
              }).join(', ')}. Show this to the Games Master, who can unlock {refused.length === 1 ? 'it' : 'them'} for you.
            </div>
            <button onClick={dismissRefusedSolves}>OK</button>
          </div>
        )}
        {children}
        {tabs && (
          <nav aria-label="Hunt" className="tabbar">
            <NavLink to={L.play('clue')}><IconClue />Clue</NavLink>
            <NavLink to={L.play('scan')}><IconScan />{featuresOf(ctx.hunt).qr && featuresOf(ctx.hunt).nfc ? 'Scan / Tap' : featuresOf(ctx.hunt).nfc ? 'Tap' : featuresOf(ctx.hunt).qr ? 'Scan' : 'Code'}</NavLink>
            {featuresOf(ctx.hunt).hotCold && <NavLink to={L.play('hot-cold')}><IconMeter />{ctx.hunt.hotColdView === 'radar' ? 'Radar' : 'Hot / Cold'}</NavLink>}
            {featuresOf(ctx.hunt).leaderboard && <NavLink to={L.play('ranks')}><IconRanks />Ranks</NavLink>}
            <NavLink to={L.play('about')}><IconInfo />About</NavLink>
          </nav>
        )}
      </div>
    </div>
  );
}

const COUNTDOWN_TEXT: Record<15 | 5 | 'up', string> = {
  15: '15 minutes left! Keep going, and keep an eye on the clock.',
  5: '5 minutes left! Finish this checkpoint and get ready to head back.',
  up: 'Time’s up! Head back to the Games Master.',
};
