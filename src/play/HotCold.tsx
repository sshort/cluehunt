import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconMute, IconSound } from '../components/Icons';
import * as E from '../shared/engine';
import { BAND_INFO, bandFor, bandSub, Clicker, compare, haversineM, sampleGps, type Band } from '../shared/hotcold';
import { openGame, recordPing, teamState, useDB, useFeatures, useMe, useNow } from '../shared/store';
import { useGameLinks } from './GameRoutes';
import { FeatureGate, PlayShell } from './PlayShell';
import { RadarBody } from './Radar';

const DEMO_KEY = 'cluehunt.hotcold.demo';

export function HotCold() {
  return (
    <FeatureGate on={useFeatures().hotCold}>
      <PlayShell>
        <MeterOrRadar />
      </PlayShell>
    </FeatureGate>
  );
}

/** The game's choice (Builder → Scoring): the hot-or-cold meter, or the radar. */
function MeterOrRadar() {
  const db = useDB();
  const me = useMe()!;
  return teamState(db, me.team).hunt.hotColdView === 'radar' ? <RadarBody /> : <HotColdBody />;
}

function HotColdBody() {
  const L = useGameLinks();
  const db = useDB();
  const me = useMe()!;
  const now = useNow(250);
  const { hunt, st } = teamState(db, me.team);
  const stop = st.stop;
  const status = E.hotColdStatus(st, now);
  const [measuring, setMeasuring] = useState(false);
  const [error, setError] = useState('');
  const [accNote, setAccNote] = useState('');
  const [sound, setSound] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);
  // Simulated distance is for trying a hunt on this device or in a test session,
  // never for guests in a published hunt.
  const allowDemo = !openGame().server || me.team.session === 'test';
  const [demoPref, setDemo] = useState(() => localStorage.getItem(DEMO_KEY) === '1');
  const demo = allowDemo && demoPref;
  const [demoDist, setDemoDist] = useState(45);
  const clicker = useRef<Clicker | null>(null);

  const showMs = hunt.scoring.pingShowSec * 1000;
  const coolMs = hunt.scoring.pingCooldownSec * 1000;
  const pings = stop ? db.events.filter((e) => e.kind === 'ping' && e.teamId === me.team.id && e.stopId === stop.id) : [];
  const last = pings[pings.length - 1];
  const since = last ? now - last.t : Infinity;
  const lastBand = last?.data?.band as Band | undefined;

  type Phase = 'unavailable' | 'locked' | 'ready' | 'measuring' | 'showing' | 'cooldown';
  let phase: Phase;
  if (!status.available) phase = status.reason === 'locked' ? 'locked' : 'unavailable';
  else if (measuring) phase = 'measuring';
  else if (since < showMs && dismissed !== last?.id) phase = 'showing';
  else if (since < showMs + coolMs) phase = 'cooldown';
  else phase = 'ready';

  const showing = phase === 'showing' && lastBand;
  const info = showing ? BAND_INFO[lastBand] : null;

  // Sound + vibration while a reading is showing
  useEffect(() => {
    if (!info || !sound) {
      clicker.current?.stop();
      return;
    }
    clicker.current ??= new Clicker();
    clicker.current.start(info.clicksPerMin);
    return () => clicker.current?.stop();
  }, [info?.band, sound]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => clicker.current?.stop(), []);

  const ping = async () => {
    if (!stop) return;
    setError('');
    setAccNote('');
    setMeasuring(true);
    try {
      let dist: number, acc: number | null = null;
      const target = E.stopGps(stop);
      if (!demo && !target) throw new Error('This checkpoint’s location hasn’t been set up yet, so there’s no reading. Use the clue, or message the Games Master.');
      if (demo || !target) {
        await new Promise((r) => setTimeout(r, 900));
        dist = demoDist;
      } else {
        const fix = await sampleGps(3000);
        acc = Math.round(fix.acc);
        dist = haversineM(fix, target);
        if (fix.acc > stop.hotCold.radiusM) setAccNote(`GPS is fuzzy here (±${acc} m), so this reading may be off. Lean on the clue.`);
      }
      const band = bandFor(dist, stop.hotCold.radiusM);
      recordPing(me, stop.id, band, acc);
      setDismissed(null);
      if ('vibrate' in navigator) navigator.vibrate?.(band === 'In the area' ? [80, 60, 80, 60, 80] : band === 'Hot' ? [60, 60, 60] : [40]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t get a reading.');
    } finally {
      setMeasuring(false);
    }
  };

  const toggleDemo = () => {
    localStorage.setItem(DEMO_KEY, demo ? '0' : '1');
    setDemo(!demo);
  };

  const stopName = stop ? `Checkpoint ${E.stopLabel(hunt, st.index)}` : '';
  let word = 'Ready';
  let sub = `Ping to check how close ${stopName} is`;
  if (phase === 'unavailable') {
    word = 'Off';
    sub = !status.available && status.reason === 'off' ? 'This checkpoint is indoors, so there’s no meter. Use the clue and hints.' : !status.available && status.reason === 'not-started' ? 'Your wave hasn’t started yet.' : 'Nothing left to find!';
  } else if (phase === 'locked' && !status.available) {
    word = 'Not yet';
    sub = `Unlocks in ${E.fmtDuration(status.unlocksInMs ?? 0)}. Try the clue first.`;
  } else if (phase === 'measuring') {
    word = 'Listening…';
    sub = 'Hold still for a few seconds';
  } else if (showing && info) {
    word = lastBand;
    sub = bandSub(lastBand, stop!.hotCold.radiusM, stopName);
  } else if (phase === 'cooldown' && lastBand) {
    word = 'Resting';
    sub = `Last ping: ${lastBand.toLowerCase()}`;
  }
  const prevBand = pings.length > 1 ? (pings[pings.length - 2].data?.band as Band) : undefined;
  const trend = showing ? compare(prevBand, lastBand!) : null;

  return (
    <div className="phone-body">
      <div className="spread">
        <h1 className="display" style={{ fontSize: 24 }}>Hot or cold</h1>
        <span style={{ fontSize: 12, fontWeight: 600, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 999, padding: '6px 10px' }}>Free · no points lost</span>
      </div>

      <section style={{ background: '#26302A', borderRadius: 24, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ background: '#F3EBD8', borderRadius: 14, padding: '16px 14px 10px', position: 'relative' }}>
          <svg role="img" aria-label={info ? `Meter reads ${word}, ${sub}` : 'Meter at rest'} viewBox="0 0 300 170" width="100%" style={{ display: 'block', opacity: phase === 'locked' || phase === 'unavailable' ? 0.5 : 1 }}>
            <path d="M30 150 A120 120 0 0 1 66 65" fill="none" stroke="#8FB0C2" strokeWidth="18" />
            <path d="M70 61 A120 120 0 0 1 148 30" fill="none" stroke="#E9C46A" strokeWidth="18" />
            <path d="M152 30 A120 120 0 0 1 230 61" fill="none" stroke="#E9883E" strokeWidth="18" />
            <path d="M234 65 A120 120 0 0 1 270 150" fill="none" stroke="#D2452E" strokeWidth="18" />
            <g fontSize="11" fontFamily="Inter" fontWeight="600">
              <text x="38" y="102" fill="#3D6275">COLD</text>
              <text x="92" y="66" fill="#7A5A10">WARM</text>
              <text x="176" y="66" fill="#8A3F12">HOT</text>
              <text x="226" y="102" fill="#8E2716">HERE</text>
            </g>
            <circle cx="150" cy="150" r="12" fill="#26302A" />
          </svg>
          <div aria-hidden="true" style={{ position: 'absolute', left: '50%', bottom: 27, width: 4, height: '58%', marginLeft: -2, background: '#1F2A24', borderRadius: 2, transformOrigin: '50% 100%', ['--a' as string]: `${info ? info.angle : -80}deg`, transform: `rotate(${info ? info.angle : -80}deg)`, transition: 'transform .6s cubic-bezier(.3,1.6,.5,1)', animation: info ? `jitter ${info.jitterSec}s ease-in-out infinite` : phase === 'measuring' ? 'jitter 0.5s ease-in-out infinite' : 'none' }} />
        </div>
        <div className="spread" style={{ gap: 12 }}>
          <div className="row" style={{ gap: 10 }}>
            <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: '50%', background: info ? '#FF6A3D' : '#4A554E', boxShadow: info ? '0 0 12px 3px #FF6A3D' : 'none', animation: info ? `blink ${info.blinkSec}s linear infinite` : 'none' }} />
            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 13, color: '#C9D0CB' }}>{info ? `${info.clicksPerMin} clicks/min` : '— clicks/min'}</span>
          </div>
          <button aria-pressed={sound} onClick={() => setSound(!sound)} style={{ height: 32, padding: '0 10px', borderRadius: 8, border: '1px solid #46544B', background: 'transparent', color: '#E6ECE7', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
            {sound ? <IconSound size={16} /> : <IconMute size={16} />}Clicks {sound ? 'on' : 'off'}
          </button>
        </div>
      </section>

      <div className="col" style={{ gap: 4, textAlign: 'center' }} aria-live="polite">
        <span className="display" style={{ fontSize: 42, lineHeight: 1, color: info ? info.color : 'var(--ink)' }}>{word}</span>
        <span style={{ fontSize: 15, color: 'var(--body)' }}>{sub}</span>
      </div>

      <section className="card r16" style={{ padding: '14px 16px', gap: 10 }}>
        {(phase === 'locked' || phase === 'unavailable') && <Link to={L.play('clue')} className="btn outline" style={{ height: 48, borderRadius: 12, border: '1px solid var(--ink)' }}>Back to the clue</Link>}
        {(phase === 'ready' || phase === 'measuring') && <button className="btn" style={{ height: 52, borderRadius: 12, fontSize: 16 }} onClick={ping} disabled={measuring}>{measuring ? 'Measuring…' : 'Ping'}</button>}
        {phase === 'showing' && (
          <>
            {trend && <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--green-hover)', textAlign: 'center' }}>{trend}</div>}
            <button onClick={() => setDismissed(last!.id)} style={{ height: 46, borderRadius: 12, border: '1px solid var(--field)', background: 'var(--card)', color: 'var(--ink)', fontWeight: 600 }}>Fading in {E.fmtDuration(showMs - since)} · close now</button>
          </>
        )}
        {phase === 'cooldown' && <button disabled style={{ height: 48, borderRadius: 12, border: 0, background: '#E2DDD1', color: '#4A524D', fontWeight: 600, fontSize: 15, opacity: 1 }}>Ping again in {E.fmtDuration(showMs + coolMs - since)}</button>}
        {error && <div className="err" role="alert">{error} {allowDemo && <button className="mini" onClick={toggleDemo}>Use demo distance</button>}</div>}
        {accNote && showing && <div className="small" style={{ color: 'var(--brass-text)' }}>{accNote}</div>}
        {pings.length > 0 && (
          <div className="row wrap" style={{ justifyContent: 'center', gap: 6, fontSize: 12 }}>
            <span className="muted">Your pings:</span>
            {pings.slice(-6).map((p) => {
              const b = BAND_INFO[(p.data?.band as Band) ?? 'Cold'];
              return <span key={p.id} style={{ padding: '3px 8px', borderRadius: 999, background: b.chip[0], color: b.chip[1], fontWeight: 600 }}>{b.band}</span>;
            })}
          </div>
        )}
      </section>

      <div className="small muted" style={{ textAlign: 'center', lineHeight: 1.45 }}>Faster clicks mean closer. Distance only, not direction. Outdoor checkpoints only; stay on paths.</div>

      {allowDemo && <details className="small muted" open={demo}>
        <summary style={{ cursor: 'pointer' }}>Demo controls</summary>
        <div className="col" style={{ marginTop: 8 }}>
          <label className="row"><input type="checkbox" checked={demo} onChange={toggleDemo} /> Simulate distance instead of GPS</label>
          {demo && (
            <label className="col" style={{ gap: 4 }}>Distance to target: {demoDist} m
              <input type="range" min={0} max={120} value={demoDist} onChange={(e) => setDemoDist(+e.target.value)} />
            </label>
          )}
        </div>
      </details>}
    </div>
  );
}
