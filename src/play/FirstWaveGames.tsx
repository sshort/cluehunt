import { useEffect, useMemo, useRef, useState } from 'react';
import * as C from '../shared/challenges';
import { fx } from '../shared/feedback';
import type { Challenge } from '../shared/types';
import * as X from '../shared/xmas';
import { CryptexDevice } from '../components/CryptexDevice';

type Props = { c: Challenge; seedKey: string; onDone: (proof: C.Proof) => void; disabled?: boolean };

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function Cryptex({ c, seedKey, onDone, disabled }: Props) {
  const count = C.cryptexLetters(c);
  const [rings, setRings] = useState<number[]>(() => Array<number>(count).fill(0));
  const [note, setNote] = useState('Turn the rings until the word from your clue sits on the gold line.');
  const [solved, setSolved] = useState(false);
  const [shake, setShake] = useState(0);
  const busy = disabled || solved;
  const word = rings.map((v) => LETTERS[v]).join('');
  const check = () => {
    if (busy) return;
    const proof: C.Proof = { kind: 'cryptex', code: word };
    if (!C.verify(c, seedKey, proof)) {
      fx.fail();
      setShake((n) => n + 1);
      setNote('The rings won’t release. Check the letters and try again.');
      return;
    }
    setSolved(true);
    setNote('');
    onDone(proof);
  };
  return <div className="col" style={{ gap: 14, alignItems: 'center' }}>
    <CryptexDevice
      symbols={LETTERS}
      values={rings}
      ringLabel="Letter ring"
      disabled={disabled}
      open={solved}
      shake={shake}
      onTurn={(i, by) => { fx.tick(); setNote('Turn the rings until the word from your clue sits on the gold line.'); setRings((old) => old.map((v, k) => (k === i ? (((v + by) % 26) + 26) % 26 : v))); }}
      reveal={<>The cryptex slides open.<br /><b style={{ fontStyle: 'normal', letterSpacing: '.2em' }}>{word}</b></>}
    />
    {!solved && <span className="small" role="status" style={{ textAlign: 'center' }}>{note}</span>}
    {!solved && <span className="small muted" style={{ textAlign: 'center', marginTop: -8 }}>Drag a ring up or down, or tap the letter above or below the line.</span>}
    {!solved && <button className="btn big" disabled={busy} onClick={check}>Open the cryptex</button>}
  </div>;
}

export function RhythmKnock({ c, seedKey, onDone, disabled }: Props) {
  const [variant, setVariant] = useState(0);
  const pattern = useMemo(() => C.rhythmPattern(c, X.layoutKey(seedKey, variant)), [c, seedKey, variant]);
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
    if (C.rhythmValid(c, X.layoutKey(seedKey, variant), intervals)) {
      setSolved(true);
      setNote('You matched the rhythm!');
      onDone({ kind: 'rhythm', intervals, variant });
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
      <button className="mini" disabled={busy || playing} onClick={() => {
        let next = variant;
        do { next = (next + 1) % (X.MAX_LAYOUT_VARIANT + 1); } while (next !== variant && C.rhythmPattern(c, X.layoutKey(seedKey, next)).join(',') === pattern.join(','));
        setVariant(next);
        setTimes([]);
        setNote('New pattern ready. Listen to it first.');
      }}>New pattern</button>
      <button className="btn big" disabled={busy || playing} onClick={knock}>Knock · {times.length}/{pattern.length + 1}</button>
    </div>
    <span className="small muted">The door flashes with each knock, so sound is optional.</span>
  </div>;
}

export function ScratchCard({ c, seedKey, onDone, disabled }: Props) {
  const [variant, setVariant] = useState(0);
  const code = useMemo(() => C.scratchCode(c, X.layoutKey(seedKey, variant)), [c, seedKey, variant]);
  const needed = C.scratchRequired(c);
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
    const proof: C.Proof = { kind: 'scratch', cells, code: text.trim(), variant };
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
      <div aria-hidden={cells.length < needed} aria-label="Hidden code" style={{ font: `800 ${C.scratchDigits(c) > 4 ? 36 : 46}px var(--mono, monospace)`, letterSpacing: 6, color: '#4F321B' }}>{code}</div>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: `repeat(${C.SCRATCH_SIDE}, 1fr)`, gridTemplateRows: `repeat(${C.SCRATCH_SIDE}, 1fr)` }}>
        {Array.from({ length: C.SCRATCH_CELLS }, (_, i) => <button key={i} type="button" data-scratch-cell={i} aria-label={`Clear patch ${i + 1}`} aria-pressed={cells.includes(i)} disabled={busy || cells.includes(i)} onClick={() => clear(i)}
          style={{ border: 0, padding: 0, background: cells.includes(i) ? 'transparent' : 'linear-gradient(135deg, #D7E7E8, #9DBFC5)', opacity: cells.includes(i) ? 0 : 1, cursor: 'crosshair' }} />)}
      </div>
    </div>
    <span className="small muted" role="status" style={{ textAlign: 'center' }}>{note} {Math.min(cells.length, needed)}/{needed} patches cleared.</span>
    <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); check(); }}>
      <input className="fld" aria-label="Code on the card" inputMode="numeric" maxLength={C.scratchDigits(c)} pattern={`[0-9]{${C.scratchDigits(c)}}`} autoComplete="off" value={text} disabled={busy} onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, C.scratchDigits(c)))} placeholder={`${C.scratchDigits(c)}-digit code`} style={{ flex: 1 }} />
      <button className="primary-sm" type="submit" disabled={busy || cells.length < needed || text.length !== C.scratchDigits(c)}>Check</button>
    </form>
    <button className="mini" disabled={busy} onClick={() => {
      let next = variant;
      do { next = (next + 1) % (X.MAX_LAYOUT_VARIANT + 1); } while (next !== variant && C.scratchCode(c, X.layoutKey(seedKey, next)) === code);
      setVariant(next);
      setCells([]);
      setText('');
      setNote('New card ready. Rub or tap the frost away.');
    }}>New card</button>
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
function useHoldSamples<T extends [number, ...number[]]>(value: T | null, seconds: number, resetKey: number, good: (v: T) => boolean, finish: (samples: T[]) => void, disabled?: boolean) {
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
    samples.current = [];
    start.current = 0;
    setProgress(0);
    if (disabled) return;
    const id = setInterval(() => {
      const current = valueRef.current;
      if (!current || !goodRef.current(current)) { samples.current = []; start.current = 0; setProgress(0); return; }
      const now = performance.now();
      if (!start.current) start.current = now;
      const t = Math.round(now - start.current);
      if (samples.current.length && t - samples.current.at(-1)![0] > 300) { samples.current = []; start.current = now; }
      samples.current.push([Math.round(performance.now() - start.current), ...current.slice(1)] as T);
      setProgress(Math.min(100, Math.round(((performance.now() - start.current) / (seconds * 1000)) * 100)));
      if (samples.current.length >= 12 && performance.now() - start.current >= seconds * 1000) {
        const proof = samples.current;
        samples.current = [];
        start.current = 0;
        finishRef.current(proof);
      }
    }, 100);
    return () => clearInterval(id);
  }, [disabled, seconds, resetKey]);
  return progress;
}

export function CompassLock({ c, seedKey, onDone, disabled }: Props) {
  const [variant, setVariant] = useState(0);
  const target = useMemo(() => C.compassBearing(c, X.layoutKey(seedKey, variant)), [c, seedKey, variant]);
  const motion = usePhoneOrientation();
  const [manual, setManual] = useState(false);
  const [dial, setDial] = useState(0);
  const [solved, setSolved] = useState(false);
  const heading = manual ? dial : motion.heading;
  const good = heading !== null && C.headingGap(heading, target) <= C.compassTolerance(c);
  const progress = useHoldSamples(heading === null ? null : [0, heading] as [number, number], C.holdSeconds(c), variant,
    (v) => C.headingGap(v[1], target) <= C.compassTolerance(c),
    (samples) => { if (C.compassValid(c, X.layoutKey(seedKey, variant), samples)) { setSolved(true); onDone({ kind: 'compass', samples, variant }); } }, disabled || solved);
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
      {c.bearing === undefined && <button className="mini" disabled={disabled || solved} onClick={() => {
        let next = variant;
        do { next = (next + 1) % (X.MAX_LAYOUT_VARIANT + 1); } while (next !== variant && C.compassBearing(c, X.layoutKey(seedKey, next)) === target);
        setVariant(next);
      }}>New bearing</button>}
    </div>
    {manual && <label className="lbl" style={{ width: '100%' }}>Bearing: {dial}°<input type="range" min={0} max={359} value={dial} disabled={disabled || solved} onChange={(e) => setDial(Number(e.target.value))} /></label>}
  </div>;
}

/**
 * A ball on a gentle dome: tilting the phone pushes it, it keeps rolling, and it drifts off the centre
 * unless it's kept there, so holding it in the ring takes a steady hand. The tilt counts from how the
 * phone was held when motion started. The on-screen sliders tilt it instead.
 */
export function SteadyHand({ c, onDone, disabled }: Props) {
  const motion = usePhoneOrientation();
  const [manual, setManual] = useState(false);
  const [xy, setXy] = useState<[number, number]>([0, 0]);
  const [solved, setSolved] = useState(false);
  const [ball, setBall] = useState<[number, number]>([14, -11]);
  const state = useRef({ pos: [14, -11] as [number, number], vel: [0, 0] as [number, number], zero: null as [number, number] | null, last: 0 });
  const tilt = useRef<[number, number] | null>(null);
  // The tilt pushing the ball: the sliders, or the phone relative to how it was first held.
  if (manual) tilt.current = xy;
  else if (motion.level) {
    state.current.zero ??= motion.level;
    tilt.current = [motion.level[0] - state.current.zero[0], motion.level[1] - state.current.zero[1]];
  } else tilt.current = null;
  const running = !disabled && !solved && tilt.current !== null;
  const cRef = useRef(c);
  cRef.current = c;
  useEffect(() => {
    if (!running) return;
    let frame = 0;
    const step = (now: number) => {
      const s = state.current;
      const dt = s.last ? Math.min(0.05, (now - s.last) / 1000) : 0;
      s.last = now;
      if (dt && tilt.current) {
        const next = C.steadyStep(cRef.current, s.pos, s.vel, [Math.max(-30, Math.min(30, tilt.current[0])), Math.max(-30, Math.min(30, tilt.current[1]))], dt);
        s.pos = next.pos;
        s.vel = next.vel;
        setBall(next.pos);
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); state.current.last = 0; };
  }, [running]);
  const point = tilt.current === null ? null : ball;
  const tol = C.steadyTolerance(c);
  const good = point !== null && Math.abs(point[0]) <= tol && Math.abs(point[1]) <= tol;
  const progress = useHoldSamples(point === null ? null : [0, ...point] as [number, number, number], C.holdSeconds(c), 0,
    (v) => Math.abs(v[1]) <= tol && Math.abs(v[2]) <= tol,
    (samples) => { if (C.steadyValid(c, samples)) { setSolved(true); onDone({ kind: 'steady', samples }); } }, disabled || solved);
  // The centre ring drawn to match the tolerance (3 px a unit; the ball is 24 px across).
  const ring = tol * 3 * 2 + 24;
  return <div className="col" style={{ gap: 12, alignItems: 'center' }}>
    <div style={{ width: 220, height: 220, borderRadius: '50%', border: '10px solid var(--brass-dark)', background: '#2C3832', position: 'relative' }}>
      <span aria-hidden style={{ position: 'absolute', left: `calc(50% - ${ring / 2}px)`, top: `calc(50% - ${ring / 2}px)`, width: ring, height: ring, borderRadius: '50%', background: '#F2E7CE', boxShadow: '0 0 0 4px #B5C9BC' }} />
      <span style={{ position: 'absolute', left: `calc(50% + ${ball[0] * 3}px - 12px)`, top: `calc(50% + ${ball[1] * 3}px - 12px)`, width: 24, height: 24, borderRadius: '50%', background: good ? 'var(--green)' : 'var(--brass)', boxShadow: '0 2px 5px #0008' }} />
    </div>
    <span className="small" role="status">{solved ? 'Held steady!' : good ? `Keep it there · ${progress}%` : tilt.current === null ? motion.message || 'Use motion (or the on-screen control) to start the ball rolling.' : 'Tilt to roll the ball into the centre ring, and keep it there.'}</span>
    <div className="row wrap" style={{ justifyContent: 'center' }}>
      <button className="mini" disabled={disabled || solved} onClick={() => { setManual(false); state.current.zero = null; void motion.request(); }}>Use motion</button>
      <button className="mini" disabled={disabled || solved} onClick={() => setManual(true)}>On-screen control</button>
    </div>
    {manual && <div className="col" style={{ width: '100%' }}>
      <label className="lbl">Tilt left / right<input type="range" min={-20} max={20} value={xy[0]} disabled={disabled || solved} onChange={(e) => setXy([Number(e.target.value), xy[1]])} /></label>
      <label className="lbl">Tilt up / down<input type="range" min={-20} max={20} value={xy[1]} disabled={disabled || solved} onChange={(e) => setXy([xy[0], Number(e.target.value)])} /></label>
    </div>}
  </div>;
}

export function ShakeCharge({ c, onDone, disabled }: Props) {
  const [bursts, setBursts] = useState<number[]>([]);
  const [motion, setMotion] = useState(false);
  const [note, setNote] = useState(`Shake the phone or tap Charge ${C.shakeCount(c)} times.`);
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
    if (C.shakeValid(c, next)) { setSolved(true); setNote('Fully charged!'); doneRef.current({ kind: 'shake', bursts: next }); }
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
    <div aria-hidden style={{ width: 150, height: 220, borderRadius: 24, border: '10px solid var(--ink)', background: `linear-gradient(to top, var(--green) ${Math.min(100, bursts.length / C.shakeCount(c) * 100)}%, #DFE8DF 0)`, display: 'grid', placeItems: 'center', fontSize: 52 }}>⚡</div>
    <span className="small" role="status">{note} {Math.min(C.shakeCount(c), bursts.length)}/{C.shakeCount(c)}</span>
    <div className="row wrap" style={{ justifyContent: 'center' }}>
      <button className="mini" disabled={disabled || solved} onClick={() => void enableMotion()}>Use shaking</button>
      <button className="btn big" disabled={disabled || solved} onClick={register}>Charge</button>
    </div>
  </div>;
}
