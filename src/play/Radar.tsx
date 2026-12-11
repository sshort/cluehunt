// The radar: the other way to hunt an outdoor checkpoint (Builder → Scoring → Hot or cold,
// "Radar"). Like a sat nav, it tracks the player’s GPS continuously whenever the screen is
// open, smoothed by a light Kalman filter (GpsFilter), and shows the real distance and
// the direction to the checkpoint: heading-up with the phone's compass, else north-up.
// The arrow is drawn as a wedge as wide as the GPS error makes it, so close in it says
// honestly that the direction is unreliable. A reading is logged as a ping every
// `pingCooldownSec`, for the Games Master and the team's other phones.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as E from '../shared/engine';
import { bandFor, bearingDeg, bearingSpreadDeg, compassPoint, fmtDistance, GpsFilter, haversineM, relativeWords, type Fix } from '../shared/hotcold';
import { openGame, recordPing, teamState, useDB, useMe, useNow } from '../shared/store';
import { useGameLinks } from './GameRoutes';
import { RadarScope, type Reading } from '../components/RadarScope';

const DEMO_KEY = 'cluehunt.hotcold.demo';
const DEFAULT_TARGET_ACC = 10; // metres, for a checkpoint location saved without one

type OrientationEventWithCompass = DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number };
type OrientationCtor = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

/**
 * The phone's compass heading (degrees from north), or null when it has none or it isn't
 * allowed, and how far off iPhones say it may be (negative: it needs calibrating).
 * iPhones ask permission, which must come from a tap: call `ask` in one.
 */
function useCompass() {
  const [heading, setHeading] = useState<number | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [allowed, setAllowed] = useState(() => typeof (window.DeviceOrientationEvent as OrientationCtor | undefined)?.requestPermission !== 'function');
  useEffect(() => {
    if (!allowed || !('DeviceOrientationEvent' in window)) return;
    let last = -1;
    const set = (h: number) => {
      const turned = (h + (screen.orientation?.angle ?? 0) + 360) % 360; // landscape phones
      if (Math.abs(turned - last) < 2 && last >= 0) return;
      last = turned;
      setHeading(turned);
    };
    const ios = (e: Event) => {
      const ev = e as OrientationEventWithCompass;
      if (typeof ev.webkitCompassHeading === 'number' && !Number.isNaN(ev.webkitCompassHeading)) set(ev.webkitCompassHeading);
      if (typeof ev.webkitCompassAccuracy === 'number') setAccuracy(ev.webkitCompassAccuracy);
    };
    const absolute = (e: Event) => {
      const a = (e as DeviceOrientationEvent).alpha;
      if (a !== null) set((360 - a) % 360);
    };
    window.addEventListener('deviceorientation', ios);
    window.addEventListener('deviceorientationabsolute', absolute);
    return () => {
      window.removeEventListener('deviceorientation', ios);
      window.removeEventListener('deviceorientationabsolute', absolute);
    };
  }, [allowed]);
  const ask = () => {
    const ctor = window.DeviceOrientationEvent as OrientationCtor | undefined;
    if (allowed || typeof ctor?.requestPermission !== 'function') return;
    ctor.requestPermission().then((r) => setAllowed(r === 'granted')).catch(() => {});
  };
  return { heading, accuracy, ask, needsTap: !allowed };
}

/** Continuous GPS while `on`, smoothed by a GpsFilter: the player's best-estimate position. */
function useLiveFix(on: boolean) {
  const [state, setState] = useState<{ fix: Fix | null; at: number; error: string }>({ fix: null, at: 0, error: '' });
  useEffect(() => {
    if (!on) {
      setState({ fix: null, at: 0, error: '' });
      return;
    }
    if (!('geolocation' in navigator)) {
      setState({ fix: null, at: 0, error: 'This phone can’t share its location.' });
      return;
    }
    const filter = new GpsFilter();
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const at = Date.now();
        setState({ fix: filter.update({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }, at), at, error: '' });
      },
      (err) => setState((s) => ({ ...s, error: err.code === err.PERMISSION_DENIED ? 'Location permission was declined. Allow it for this site in your phone’s settings.' : 'Can’t get a GPS reading here. Try in the open.' })),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [on]);
  return state;
}

export function RadarBody() {
  const L = useGameLinks();
  const db = useDB();
  const me = useMe()!;
  const now = useNow(500);
  const { hunt, st } = teamState(db, me.team);
  const stop = st.stop;
  const status = E.hotColdStatus(st, now);
  const compass = useCompass();
  const allowDemo = !openGame().server || me.team.session === 'test';
  const [demoPref, setDemo] = useState(() => localStorage.getItem(DEMO_KEY) === '1');
  const demo = allowDemo && demoPref;
  const [demoDist, setDemoDist] = useState(140);
  const [demoBearing, setDemoBearing] = useState(60);
  const target = stop ? E.stopGps(stop) : undefined;
  const tracking = status.available; // like a sat nav: on whenever this screen is open
  const gps = useLiveFix(tracking && !demo && !!target);

  // This phone's live reading, or else the team's latest logged one (a teammate's radar).
  const mine: Reading | null = !tracking ? null
    : demo ? { dist: demoDist, bearing: demoBearing, acc: 5, t: now }
    : gps.fix && target ? { dist: haversineM(gps.fix, target), bearing: bearingDeg(gps.fix, target), acc: Math.round(gps.fix.acc), t: gps.at }
    : null;
  const pings = stop ? db.events.filter((e) => e.kind === 'ping' && e.teamId === me.team.id && e.stopId === stop.id) : [];
  const last = pings[pings.length - 1];
  const logged: Reading | null = last && typeof last.data?.dist === 'number'
    ? { dist: last.data.dist, bearing: typeof last.data.bearing === 'number' ? last.data.bearing : null, acc: typeof last.data.acc === 'number' ? last.data.acc : null, t: last.t }
    : null;
  const reading = status.available ? mine ?? logged : null;

  // Log a reading as a ping every pingCooldownSec while tracking (the Games Master counts them).
  const coolMs = hunt.scoring.pingCooldownSec * 1000;
  const loggedAt = useRef(0);
  const band = mine && stop ? bandFor(mine.dist, stop.hotCold.radiusM) : null;
  useEffect(() => {
    if (!mine || !stop) return;
    if (Date.now() - Math.max(loggedAt.current, last?.t ?? 0) < coolMs) return;
    loggedAt.current = Date.now();
    recordPing(me, stop.id, band!, mine.acc, mine.dist, mine.bearing ?? undefined);
  }); // every render while tracking: cheap, and the time check keeps it to one per interval
  // A buzz when the band gets warmer.
  const lastBand = useRef<string | null>(null);
  useEffect(() => {
    if (!band) return;
    const order = ['Cold', 'Warm', 'Hot', 'In the area'];
    if (lastBand.current && order.indexOf(band) > order.indexOf(lastBand.current) && 'vibrate' in navigator) navigator.vibrate?.(band === 'In the area' ? [80, 60, 80, 60, 80] : [60, 60, 60]);
    lastBand.current = band;
  }, [band]);

  const toggleDemo = () => {
    localStorage.setItem(DEMO_KEY, demo ? '0' : '1');
    setDemo(!demo);
  };

  const targetAcc = target?.acc ?? DEFAULT_TARGET_ACC;
  const compassErr = compass.heading !== null && compass.accuracy !== null && compass.accuracy > 0 ? Math.min(45, compass.accuracy) : 0;
  const spread = reading && reading.bearing !== null ? Math.min(180, bearingSpreadDeg(reading.dist, reading.acc ?? DEFAULT_TARGET_ACC, targetAcc) + compassErr) : 180;
  const here = reading && stop ? reading.dist <= stop.hotCold.radiusM / 2 : false;
  const vague = !here && spread >= 60;
  const needsCalibrating = compass.heading !== null && compass.accuracy !== null && (compass.accuracy < 0 || compass.accuracy > 25);

  let headline = 'Ready';
  let sub = `How far Checkpoint ${stop ? E.stopLabel(hunt, st.index) : ''} is, and which way`;
  if (!status.available) {
    headline = status.reason === 'locked' ? 'Not yet' : 'Off';
    sub = status.reason === 'locked' ? `Unlocks in ${E.fmtDuration(status.unlocksInMs ?? 0)}. Try the clue first.`
      : status.reason === 'off' ? 'This checkpoint is indoors, so there’s no radar. Use the clue and hints.'
      : status.reason === 'not-started' ? 'Your wave hasn’t started yet.' : 'Nothing left to find!';
  } else if (tracking && !mine && !target && !demo) {
    headline = 'No target';
    sub = 'This checkpoint’s location hasn’t been set up, so the radar can’t point to it. Use the clue, or message the Games Master.';
  } else if (tracking && !mine) {
    headline = 'Finding you…';
    sub = 'Hold the phone up, in the open if you can';
  } else if (reading) {
    headline = fmtDistance(reading.dist);
    sub = here ? 'You’re in the area. Use the clue.'
      : vague ? 'Close by. This near, GPS can’t tell the direction: use the clue.'
      : reading.bearing === null ? 'away'
      : compass.heading !== null ? `${relativeWords(reading.bearing, compass.heading)} (${compassPoint(reading.bearing)})`
      : `to the ${compassPoint(reading.bearing)}`;
  }

  return (
    <div className="phone-body">
      <div className="spread">
        <h1 className="display" style={{ fontSize: 24 }}>Radar</h1>
        <span style={{ fontSize: 12, fontWeight: 600, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 999, padding: '6px 10px' }}>{mine ? <span style={{ color: 'var(--green-hover)' }}><span className="live-dot" key={mine.t}>●</span> Live</span> : 'Free · no points lost'}</span>
      </div>

      <RadarScope reading={reading} heading={compass.heading} measuring={tracking && !mine} radiusM={stop?.hotCold.radiusM ?? 30} spreadDeg={spread} />

      <div className="col" style={{ gap: 4, textAlign: 'center' }} aria-live="polite">
        <span className="display" style={{ fontSize: 42, lineHeight: 1 }}>{headline}</span>
        <span style={{ fontSize: 15, color: 'var(--body)' }}>{sub}</span>
        {reading && status.available && <span className="small muted">
          {mine ? (demo ? 'Demo distance' : `Your GPS ±${mine.acc ?? '?'} m · updated ${Math.max(0, Math.round((now - mine.t) / 1000))}s ago`) : `From a teammate’s radar, ${E.fmtDuration(now - reading.t)} ago`}
        </span>}
      </div>

      <section className="card r16" style={{ padding: '14px 16px', gap: 10 }}>
        {!status.available ? (
          <Link to={L.play('clue')} className="btn outline" style={{ height: 48, borderRadius: 12, border: '1px solid var(--ink)' }}>Back to the clue</Link>
        ) : compass.needsTap ? (
          <>
            <button className="btn" style={{ height: 52, borderRadius: 12, fontSize: 16 }} onClick={compass.ask}>Turn on the compass</button>
            <span className="small muted" style={{ textAlign: 'center' }}>So the radar turns with you. Without it, the radar points north up.</span>
          </>
        ) : (
          <span className="small muted" style={{ textAlign: 'center' }}>The radar follows you while this screen is open, like a sat nav. Hold the phone flat in front of you and walk.</span>
        )}
        {gps.error && tracking && <div className="err" role="alert">{gps.error} {allowDemo && <button className="mini" onClick={toggleDemo}>Use demo distance</button>}</div>}
        {mine && mine.acc !== null && mine.acc > Math.max(15, mine.dist / 2) && <div className="small" style={{ color: 'var(--brass-text)' }}>GPS is fuzzy here (±{mine.acc} m), so the distance and direction may be off. Lean on the clue.</div>}
        {needsCalibrating && <div className="small" style={{ color: 'var(--brass-text)' }}>The compass needs calibrating: wave the phone in a figure of eight a few times, away from cars and metal.</div>}
        {compass.heading === null && reading?.bearing != null && <div className="small muted" style={{ textAlign: 'center' }}>No compass on this phone, so the radar points north up. Turn until you face {compassPoint(reading.bearing)}.</div>}
        {compass.heading !== null && !needsCalibrating && tracking && <div className="small muted" style={{ textAlign: 'center' }}>Arrow looks wrong? Wave the phone in a figure of eight to calibrate the compass.</div>}
      </section>

      <div className="small muted" style={{ textAlign: 'center', lineHeight: 1.45 }}>The wedge shows how sure the direction is: it widens as you get close, where GPS can’t tell. Outdoor checkpoints only; stay on paths.</div>

      {allowDemo && <details className="small muted" open={demo}>
        <summary style={{ cursor: 'pointer' }}>Demo controls</summary>
        <div className="col" style={{ marginTop: 8 }}>
          <label className="row"><input type="checkbox" checked={demo} onChange={toggleDemo} /> Simulate the checkpoint instead of GPS</label>
          {demo && (
            <>
              <label className="col" style={{ gap: 4 }}>Distance: {demoDist} m
                <input type="range" min={0} max={600} value={demoDist} onChange={(e) => setDemoDist(+e.target.value)} />
              </label>
              <label className="col" style={{ gap: 4 }}>Bearing: {demoBearing}° ({compassPoint(demoBearing)})
                <input type="range" min={0} max={359} value={demoBearing} onChange={(e) => setDemoBearing(+e.target.value)} />
              </label>
            </>
          )}
        </div>
      </details>}
    </div>
  );
}
