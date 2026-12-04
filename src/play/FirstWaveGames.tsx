import { useEffect, useMemo, useRef, useState } from 'react';
import * as C from '../shared/challenges';
import { fx } from '../shared/feedback';
import type { Challenge } from '../shared/types';

type Props = { c: Challenge; seedKey: string; onDone: (proof: C.Proof) => void; disabled?: boolean };

export function RhythmKnock({ c, seedKey, onDone, disabled }: Props) {
  const pattern = useMemo(() => C.rhythmPattern(c, seedKey), [c, seedKey]);
  const [playing, setPlaying] = useState(false);
  const [flash, setFlash] = useState(false);
  const [times, setTimes] = useState<number[]>([]);
  const [note, setNote] = useState('Listen to the pattern, then tap it back.');
  const [solved, setSolved] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const busy = disabled || solved;

  const listen = () => {
    if (busy || playing) return;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setPlaying(true);
    setTimes([]);
    setNote('Listen for the short and long gaps.');
    let at = 250;
    for (let i = 0; i <= pattern.length; i++) {
      timers.current.push(setTimeout(() => {
        fx.detent();
        setFlash(true);
        timers.current.push(setTimeout(() => setFlash(false), 140));
      }, at));
      if (i < pattern.length) at += pattern[i];
    }
    timers.current.push(setTimeout(() => { setPlaying(false); setNote('Now tap the rhythm.'); }, at + 350));
  };

  const knock = () => {
    if (busy || playing) return;
    fx.detent();
    const next = [...times, performance.now()];
    if (next.length < pattern.length + 1) {
      setTimes(next);
      setNote(`${next.length} of ${pattern.length + 1} knocks`);
      return;
    }
    const intervals = next.slice(1).map((t, i) => Math.round(t - next[i]));
    if (C.rhythmValid(c, seedKey, intervals)) {
      setSolved(true);
      setNote('You matched the rhythm!');
      onDone({ kind: 'rhythm', intervals });
    } else {
      fx.fail();
      setTimes([]);
      setNote('That rhythm was different. Listen and try again.');
    }
  };

  return <div className="col" style={{ gap: 12, alignItems: 'center' }}>
    <div aria-hidden style={{ width: 170, height: 170, borderRadius: '50%', background: flash ? 'var(--brass)' : 'var(--ink)', border: '12px solid var(--brass-dark)', boxShadow: flash ? '0 0 36px var(--brass)' : undefined, transition: 'background .08s', display: 'grid', placeItems: 'center', fontSize: 60 }}>🚪</div>
    <span className="small muted" role="status">{note}</span>
    <div className="row wrap" style={{ justifyContent: 'center' }}>
      <button className="mini" disabled={busy || playing} onClick={listen}>Listen again</button>
      <button className="btn big" disabled={busy || playing} onClick={knock}>Knock · {times.length}/{pattern.length + 1}</button>
    </div>
    <span className="small muted">The door flashes with each knock, so sound is optional.</span>
  </div>;
}

export function ScratchCard({ c, seedKey, onDone, disabled }: Props) {
  const code = useMemo(() => C.scratchCode(seedKey), [seedKey]);
  const [cells, setCells] = useState<number[]>([]);
  const [text, setText] = useState('');
  const [note, setNote] = useState('Rub or tap the frost away to find the code.');
  const [solved, setSolved] = useState(false);
  const rubbing = useRef(false);
  const busy = disabled || solved;
  const clear = (cell: number) => {
    if (busy) return;
    setCells((current) => current.includes(cell) ? current : [...current, cell]);
  };
  const rub = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!rubbing.current) return;
    const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-scratch-cell]');
    if (cell) clear(Number(cell.getAttribute('data-scratch-cell')));
  };
  const check = () => {
    const proof: C.Proof = { kind: 'scratch', cells, code: text.trim() };
    if (!C.verify(c, seedKey, proof)) {
      fx.fail();
      setNote('That code is not on the card. Look closely and try again.');
      return;
    }
    setSolved(true);
    setNote('Code revealed!');
    onDone(proof);
  };

  return <div className="col" style={{ gap: 12 }}>
    <div style={{ position: 'relative', width: '100%', maxWidth: 320, aspectRatio: '1', margin: '0 auto', borderRadius: 16, overflow: 'hidden', background: 'linear-gradient(135deg, #F8E8B5, #D4AB57)', display: 'grid', placeItems: 'center', touchAction: 'none' }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); rubbing.current = true; rub(e); }} onPointerMove={rub} onPointerUp={() => { rubbing.current = false; }} onPointerCancel={() => { rubbing.current = false; }} onPointerLeave={() => { rubbing.current = false; }}>
      <div aria-hidden={cells.length < C.SCRATCH_REQUIRED} aria-label="Hidden four-digit code" style={{ font: '800 46px var(--mono, monospace)', letterSpacing: 8, color: '#4F321B' }}>{code}</div>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: `repeat(${C.SCRATCH_SIDE}, 1fr)`, gridTemplateRows: `repeat(${C.SCRATCH_SIDE}, 1fr)` }}>
        {Array.from({ length: C.SCRATCH_CELLS }, (_, i) => <button key={i} type="button" data-scratch-cell={i} aria-label={`Clear patch ${i + 1}`} aria-pressed={cells.includes(i)} disabled={busy || cells.includes(i)} onClick={() => clear(i)}
          style={{ border: 0, padding: 0, background: cells.includes(i) ? 'transparent' : 'linear-gradient(135deg, #D7E7E8, #9DBFC5)', opacity: cells.includes(i) ? 0 : 1, cursor: 'crosshair' }} />)}
      </div>
    </div>
    <span className="small muted" role="status" style={{ textAlign: 'center' }}>{note} {Math.min(cells.length, C.SCRATCH_REQUIRED)}/{C.SCRATCH_REQUIRED} patches cleared.</span>
    <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); check(); }}>
      <input className="fld" aria-label="Code on the card" inputMode="numeric" maxLength={4} pattern="[0-9]{4}" autoComplete="off" value={text} disabled={busy} onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="Four-digit code" style={{ flex: 1 }} />
      <button className="primary-sm" type="submit" disabled={busy || cells.length < C.SCRATCH_REQUIRED || text.length !== 4}>Check</button>
    </form>
  </div>;
}

type MotionPermission = { requestPermission?: () => Promise<'granted' | 'denied'> };

function usePhoneOrientation() {
  const [enabled, setEnabled] = useState(false);
  const [heading, setHeading] = useState<number | null>(null);
  const [level, setLevel] = useState<[number, number] | null>(null);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!enabled) return;
    const read = (e: DeviceOrientationEvent) => {
      const ios = (e as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading;
      if (typeof ios === 'number') setHeading((ios + 360) % 360);
      else if (e.absolute && e.alpha !== null) setHeading((360 - e.alpha) % 360);
      if (e.beta !== null && e.gamma !== null) setLevel([e.gamma, e.beta]);
    };
    window.addEventListener('deviceorientation', read);
    window.addEventListener('deviceorientationabsolute', read);
    return () => { window.removeEventListener('deviceorientation', read); window.removeEventListener('deviceorientationabsolute', read); };
  }, [enabled]);
  const request = async () => {
    if (!('DeviceOrientationEvent' in window)) { setMessage('No orientation sensor found. Use the on-screen control.'); return; }
    try {
      const ctor = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & MotionPermission;
      if (ctor.requestPermission && await ctor.requestPermission() !== 'granted') { setMessage('Motion access was denied. Use the on-screen control.'); return; }
      setEnabled(true);
      setMessage('Move your phone slowly until the marker is centred.');
    } catch { setMessage('Motion access is unavailable. Use the on-screen control.'); }
  };
  return { enabled, heading, level, message, request };
}

/** Collect a steady three-second stream, resetting whenever the target is lost. */
function useHoldSamples<T extends [number, ...number[]]>(value: T | null, good: (v: T) => boolean, finish: (samples: T[]) => void, disabled?: boolean) {
  const samples = useRef<T[]>([]);
  const start = useRef(0);
  const [progress, setProgress] = useState(0);
  const valueRef = useRef(value);
  const goodRef = useRef(good);
  const finishRef = useRef(finish);
  valueRef.current = value;
  goodRef.current = good;
  finishRef.current = finish;
  useEffect(() => {
    if (disabled) return;
    const id = setInterval(() => {
      const current = valueRef.current;
      if (!current || !goodRef.current(current)) { samples.current = []; start.current = 0; setProgress(0); return; }
      const now = performance.now();
      if (!start.current) start.current = now;
      const t = Math.round(now - start.current);
      if (samples.current.length && t - samples.current.at(-1)![0] > 300) { samples.current = []; start.current = now; }
      samples.current.push([Math.round(performance.now() - start.current), ...current.slice(1)] as T);
      setProgress(Math.min(100, Math.round(((performance.now() - start.current) / 3000) * 100)));
      if (samples.current.length >= 20 && performance.now() - start.current >= 3000) {
        const proof = samples.current;
        samples.current = [];
        start.current = 0;
        finishRef.current(proof);
      }
    }, 100);
    return () => clearInterval(id);
  }, [disabled]);
  return progress;
}

export function CompassLock({ c, seedKey, onDone, disabled }: Props) {
  const target = useMemo(() => C.compassBearing(c, seedKey), [c, seedKey]);
  const motion = usePhoneOrientation();
  const [manual, setManual] = useState(false);
  const [dial, setDial] = useState(0);
  const [solved, setSolved] = useState(false);
  const heading = manual ? dial : motion.heading;
  const good = heading !== null && C.headingGap(heading, target) <= 15;
  const progress = useHoldSamples(heading === null ? null : [0, heading] as [number, number],
    (v) => C.headingGap(v[1], target) <= 15,
    (samples) => { if (C.compassValid(c, seedKey, samples)) { setSolved(true); onDone({ kind: 'compass', samples }); } }, disabled || solved);
  return <div className="col" style={{ gap: 12, alignItems: 'center' }}>
    <div style={{ width: 220, height: 220, borderRadius: '50%', border: '10px solid var(--brass-dark)', background: 'var(--ink)', display: 'grid', placeItems: 'center', position: 'relative' }}>
      <span style={{ position: 'absolute', top: 12, color: 'var(--brass)' }}>N</span>
      <span style={{ font: '700 34px var(--display)', color: good ? 'var(--brass)' : '#fff' }}>{heading === null ? '—' : `${Math.round(heading)}°`}</span>
      <span style={{ position: 'absolute', bottom: 20, color: 'var(--brass)' }}>Target {target}°</span>
    </div>
    <span className="small" role="status">{solved ? 'Bearing locked!' : good ? `Hold steady · ${progress}%` : motion.message || 'Turn to the target bearing.'}</span>
    <div className="row wrap" style={{ justifyContent: 'center' }}>
      <button className="mini" disabled={disabled || solved} onClick={() => { setManual(false); void motion.request(); }}>Use compass</button>
      <button className="mini" disabled={disabled || solved} onClick={() => setManual(true)}>On-screen control</button>
    </div>
    {manual && <label className="lbl" style={{ width: '100%' }}>Bearing: {dial}°<input type="range" min={0} max={359} value={dial} disabled={disabled || solved} onChange={(e) => setDial(Number(e.target.value))} /></label>}
  </div>;
}

export function SteadyHand({ onDone, disabled }: Props) {
  const motion = usePhoneOrientation();
  const [manual, setManual] = useState(false);
  const [xy, setXy] = useState<[number, number]>([15, 15]);
  const [solved, setSolved] = useState(false);
  const point = manual ? xy : motion.level;
  const good = point !== null && Math.abs(point[0]) <= 5 && Math.abs(point[1]) <= 5;
  const progress = useHoldSamples(point === null ? null : [0, ...point] as [number, number, number],
    (v) => Math.abs(v[1]) <= 5 && Math.abs(v[2]) <= 5,
    (samples) => { if (C.steadyValid(samples)) { setSolved(true); onDone({ kind: 'steady', samples }); } }, disabled || solved);
  return <div className="col" style={{ gap: 12, alignItems: 'center' }}>
    <div style={{ width: 220, height: 220, borderRadius: '50%', border: '10px solid var(--brass-dark)', background: 'radial-gradient(circle, #F2E7CE 0 21%, #B5C9BC 22% 25%, #2C3832 26%)', position: 'relative' }}>
      <span style={{ position: 'absolute', left: `calc(50% + ${Math.max(-25, Math.min(25, point?.[0] ?? 15)) * 3}px - 12px)`, top: `calc(50% + ${Math.max(-25, Math.min(25, point?.[1] ?? 15)) * 3}px - 12px)`, width: 24, height: 24, borderRadius: '50%', background: good ? 'var(--green)' : 'var(--brass)', boxShadow: '0 2px 5px #0008', transition: 'left .1s, top .1s' }} />
    </div>
    <span className="small" role="status">{solved ? 'Held steady!' : good ? `Keep it there · ${progress}%` : motion.message || 'Bring the bubble into the centre ring.'}</span>
    <div className="row wrap" style={{ justifyContent: 'center' }}>
      <button className="mini" disabled={disabled || solved} onClick={() => { setManual(false); void motion.request(); }}>Use motion</button>
      <button className="mini" disabled={disabled || solved} onClick={() => setManual(true)}>On-screen control</button>
    </div>
    {manual && <div className="col" style={{ width: '100%' }}>
      <label className="lbl">Left / right<input type="range" min={-20} max={20} value={xy[0]} disabled={disabled || solved} onChange={(e) => setXy([Number(e.target.value), xy[1]])} /></label>
      <label className="lbl">Up / down<input type="range" min={-20} max={20} value={xy[1]} disabled={disabled || solved} onChange={(e) => setXy([xy[0], Number(e.target.value)])} /></label>
    </div>}
  </div>;
}

export function ShakeCharge({ onDone, disabled }: Props) {
  const [bursts, setBursts] = useState<number[]>([]);
  const [motion, setMotion] = useState(false);
  const [note, setNote] = useState('Shake the phone or tap Charge six times.');
  const [solved, setSolved] = useState(false);
  const start = useRef(0);
  const last = useRef(-1000);
  const burstsRef = useRef<number[]>([]);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const register = () => {
    if (disabled || solved) return;
    const now = performance.now();
    if (now - last.current < 300) return;
    if (!start.current || now - last.current > 8000) { start.current = now; burstsRef.current = []; }
    last.current = now;
    const t = Math.round(now - start.current);
    const next = [...burstsRef.current, t];
    burstsRef.current = next;
    setBursts(next);
    fx.detent();
    if (C.shakeValid(next)) { setSolved(true); setNote('Fully charged!'); doneRef.current({ kind: 'shake', bursts: next }); }
  };
  useEffect(() => {
    if (!motion || disabled || solved) return;
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.acceleration;
      if (a && Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0) > 14) register();
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  });
  const enableMotion = async () => {
    if (!('DeviceMotionEvent' in window)) { setNote('Motion is unavailable. Use the Charge button.'); return; }
    try {
      const ctor = window.DeviceMotionEvent as typeof DeviceMotionEvent & MotionPermission;
      if (ctor.requestPermission && await ctor.requestPermission() !== 'granted') { setNote('Motion access was denied. Use the Charge button.'); return; }
      setMotion(true);
      setNote('Shake the phone to charge it.');
    } catch { setNote('Motion access is unavailable. Use the Charge button.'); }
  };
  return <div className="col" style={{ gap: 12, alignItems: 'center' }}>
    <div aria-hidden style={{ width: 150, height: 220, borderRadius: 24, border: '10px solid var(--ink)', background: `linear-gradient(to top, var(--green) ${Math.min(100, bursts.length / 6 * 100)}%, #DFE8DF 0)`, display: 'grid', placeItems: 'center', fontSize: 52 }}>⚡</div>
    <span className="small" role="status">{note} {Math.min(6, bursts.length)}/6</span>
    <div className="row wrap" style={{ justifyContent: 'center' }}>
      <button className="mini" disabled={disabled || solved} onClick={() => void enableMotion()}>Use shaking</button>
      <button className="btn big" disabled={disabled || solved} onClick={register}>Charge</button>
    </div>
  </div>;
}
