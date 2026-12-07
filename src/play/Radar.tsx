// The radar: the other way to hunt an outdoor checkpoint (Builder → Scoring → Hot or cold,
// "Radar"). Each ping takes a few seconds of GPS and shows the real distance and the
// direction to the checkpoint, like a sat nav: heading-up with the phone's compass, else
// north-up. The reading stays until the next ping; pings are free, one every
// `pingCooldownSec`, and "Keep pinging" fires the next one as soon as it's allowed.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as E from '../shared/engine';
import { bandFor, bearingDeg, compassPoint, fmtDistance, haversineM, relativeWords, sampleGps } from '../shared/hotcold';
import { openGame, recordPing, teamState, useDB, useMe, useNow } from '../shared/store';
import { useGameLinks } from './GameRoutes';
import { RadarScope, type Reading } from '../components/RadarScope';

const DEMO_KEY = 'cluehunt.hotcold.demo';

type OrientationEventWithCompass = DeviceOrientationEvent & { webkitCompassHeading?: number };
type OrientationCtor = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

/**
 * The phone's compass heading (degrees from north), or null when it has none or it isn't
 * allowed. iPhones ask permission, which must come from a tap: call `ask` in one.
 */
function useCompass() {
  const [heading, setHeading] = useState<number | null>(null);
  const [allowed, setAllowed] = useState(() => typeof (window.DeviceOrientationEvent as OrientationCtor | undefined)?.requestPermission !== 'function');
  useEffect(() => {
    if (!allowed || !('DeviceOrientationEvent' in window)) return;
    let last = -1;
    const set = (h: number) => {
      const turned = (h - (screen.orientation?.angle ?? 0) + 360) % 360; // screen.orientation: landscape phones
      if (Math.abs(turned - last) < 2 && last >= 0) return;
      last = turned;
      setHeading(turned);
    };
    const ios = (e: Event) => {
      const h = (e as OrientationEventWithCompass).webkitCompassHeading;
      if (typeof h === 'number' && !Number.isNaN(h)) set(h);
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
  return { heading, ask };
}



export function RadarBody() {
  const L = useGameLinks();
  const db = useDB();
  const me = useMe()!;
  const now = useNow(250);
  const { hunt, st } = teamState(db, me.team);
  const stop = st.stop;
  const status = E.hotColdStatus(st, now);
  const { heading, ask } = useCompass();
  const [measuring, setMeasuring] = useState(false);
  const [error, setError] = useState('');
  const [keepGoing, setKeepGoing] = useState(false);
  const allowDemo = !openGame().server || me.team.session === 'test';
  const [demoPref, setDemo] = useState(() => localStorage.getItem(DEMO_KEY) === '1');
  const demo = allowDemo && demoPref;
  const [demoDist, setDemoDist] = useState(140);
  const [demoBearing, setDemoBearing] = useState(60);

  const coolMs = hunt.scoring.pingCooldownSec * 1000;
  const pings = stop ? db.events.filter((e) => e.kind === 'ping' && e.teamId === me.team.id && e.stopId === stop.id) : [];
  const last = pings[pings.length - 1];
  // The latest reading: from the ping event, so a teammate's ping shows here too.
  const reading: Reading | null = last && typeof last.data?.dist === 'number'
    ? { dist: last.data.dist, bearing: typeof last.data.bearing === 'number' ? last.data.bearing : null, acc: typeof last.data.acc === 'number' ? last.data.acc : null, t: last.t }
    : null;
  const prev = pings.length > 1 && typeof pings[pings.length - 2].data?.dist === 'number' ? (pings[pings.length - 2].data!.dist as number) : null;
  const waitMs = last ? last.t + coolMs - now : 0;
  const ready = status.available && !measuring && waitMs <= 0;

  const ping = async () => {
    if (!stop) return;
    ask(); // iPhone compass permission needs this tap
    setError('');
    setMeasuring(true);
    try {
      let dist: number, bearing: number, acc: number | null = null;
      const target = E.stopGps(stop);
      if (!demo && !target) throw new Error('This checkpoint’s location hasn’t been set up yet, so there’s no reading. Use the clue, or message the Games Master.');
      if (demo || !target) {
        await new Promise((r) => setTimeout(r, 900));
        dist = demoDist;
        bearing = demoBearing;
      } else {
        const fix = await sampleGps(3000);
        acc = Math.round(fix.acc);
        dist = haversineM(fix, target);
        bearing = bearingDeg(fix, target);
      }
      const band = bandFor(dist, stop.hotCold.radiusM);
      recordPing(me, stop.id, band, acc, dist, bearing);
      if ('vibrate' in navigator) navigator.vibrate?.(band === 'In the area' ? [80, 60, 80, 60, 80] : band === 'Hot' ? [60, 60, 60] : [40]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t get a reading.');
      setKeepGoing(false);
    } finally {
      setMeasuring(false);
    }
  };

  // "Keep pinging": the next ping as soon as the wait is over.
  const pingRef = useRef(ping);
  pingRef.current = ping;
  useEffect(() => {
    if (keepGoing && ready) void pingRef.current();
  }, [keepGoing, ready]);

  const toggleDemo = () => {
    localStorage.setItem(DEMO_KEY, demo ? '0' : '1');
    setDemo(!demo);
  };

  const here = reading && stop ? reading.dist <= stop.hotCold.radiusM / 2 : false;
  const fuzzy = reading?.acc != null && reading.acc > Math.max(15, reading.dist / 2);
  let headline = 'Ready';
  let sub = `Ping to see how far Checkpoint ${stop ? E.stopLabel(hunt, st.index) : ''} is, and which way`;
  if (!status.available) {
    headline = status.reason === 'locked' ? 'Not yet' : 'Off';
    sub = status.reason === 'locked' ? `Unlocks in ${E.fmtDuration(status.unlocksInMs ?? 0)}. Try the clue first.`
      : status.reason === 'off' ? 'This checkpoint is indoors, so there’s no radar. Use the clue and hints.'
      : status.reason === 'not-started' ? 'Your wave hasn’t started yet.' : 'Nothing left to find!';
  } else if (measuring && !reading) {
    headline = 'Listening…';
    sub = 'Hold still for a few seconds';
  } else if (reading) {
    headline = fmtDistance(reading.dist);
    sub = here ? 'You’re in the area. Use the clue.'
      : reading.bearing === null ? 'away'
      : heading !== null ? `${relativeWords(reading.bearing, heading)} (${compassPoint(reading.bearing)})`
      : `to the ${compassPoint(reading.bearing)}`;
  }
  const trend = reading && prev !== null ? (reading.dist < prev - 5 ? 'Closer than your last ping' : reading.dist > prev + 5 ? 'Further than your last ping' : 'About the same as your last ping') : null;

  return (
    <div className="phone-body">
      <div className="spread">
        <h1 className="display" style={{ fontSize: 24 }}>Radar</h1>
        <span style={{ fontSize: 12, fontWeight: 600, background: '#fff', border: '1px solid var(--border)', borderRadius: 999, padding: '6px 10px' }}>Free · no points lost</span>
      </div>

      <RadarScope reading={status.available ? reading : null} heading={heading} measuring={measuring} radiusM={stop?.hotCold.radiusM ?? 30} />

      <div className="col" style={{ gap: 4, textAlign: 'center' }} aria-live="polite">
        <span className="display" style={{ fontSize: 42, lineHeight: 1 }}>{headline}</span>
        <span style={{ fontSize: 15, color: 'var(--body)' }}>{sub}</span>
        {reading && status.available && <span className="small muted">{measuring ? 'Updating…' : `Pinged ${E.fmtDuration(now - reading.t)} ago`}{trend ? ` · ${trend}` : ''}</span>}
      </div>

      <section className="card r16" style={{ padding: '14px 16px', gap: 10 }}>
        {!status.available ? (
          <Link to={L.play('clue')} className="btn outline" style={{ height: 48, borderRadius: 12, border: '1px solid var(--ink)' }}>Back to the clue</Link>
        ) : (
          <>
            <button className="btn" style={{ height: 52, borderRadius: 12, fontSize: 16 }} onClick={ping} disabled={!ready}>
              {measuring ? 'Measuring…' : waitMs > 0 ? `Ping again in ${Math.ceil(waitMs / 1000)} s` : 'Ping'}
            </button>
            <label className="row" style={{ fontSize: 14, justifyContent: 'center' }}>
              <input type="checkbox" checked={keepGoing} onChange={(e) => { setKeepGoing(e.target.checked); if (e.target.checked) ask(); }} style={{ width: 18, height: 18, accentColor: 'var(--green)' }} />
              Keep pinging every {hunt.scoring.pingCooldownSec} s
            </label>
          </>
        )}
        {error && <div className="err" role="alert">{error} {allowDemo && <button className="mini" onClick={toggleDemo}>Use demo distance</button>}</div>}
        {fuzzy && <div className="small" style={{ color: 'var(--brass-text)' }}>GPS is fuzzy here (±{reading!.acc} m), so the distance and direction may be off. Lean on the clue.</div>}
        {heading === null && reading?.bearing != null && <div className="small muted" style={{ textAlign: 'center' }}>No compass on this phone, so the radar points north up. Turn until you face {compassPoint(reading.bearing)}.</div>}
      </section>

      <div className="small muted" style={{ textAlign: 'center', lineHeight: 1.45 }}>Outdoor checkpoints only. GPS is good to a few metres in the open, less near buildings and trees. Stay on paths.</div>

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
