import { useEffect, useMemo, useRef, useState } from 'react';
import * as C from '../shared/challenges';
import { fx } from '../shared/feedback';
import type { Challenge } from '../shared/types';
import * as X from '../shared/xmas';

type Props = { c: Challenge; seedKey: string; onDone: (proof: C.Proof) => void; disabled?: boolean };

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function Cryptex({ c, seedKey, onDone, disabled }: Props) {
  const count = C.cryptexLetters(c);
  const [rings, setRings] = useState(() => Array<string>(count).fill('A'));
  const [note, setNote] = useState('Set the rings to the word from your clue.');
  const [solved, setSolved] = useState(false);
  const busy = disabled || solved;
  const turn = (index: number, by: number) => {
    if (busy) return;
    setRings((old) => old.map((letter, i) => i === index ? LETTERS[(LETTERS.indexOf(letter) + by + 26) % 26] : letter));
    fx.tick();
  };
  const check = () => {
    if (busy) return;
    const proof: C.Proof = { kind: 'cryptex', code: rings.join('') };
    if (!C.verify(c, seedKey, proof)) { fx.fail(); setNote('The rings did not release. Check the letters and try again.'); return; }
    setSolved(true);
    setNote('The cryptex opens!');
    onDone(proof);
  };
  return <div className="col" style={{ gap: 14, alignItems: 'center' }}>
    <div className="row" style={{ maxWidth: '100%', overflowX: 'auto', background: '#6B4A2F', padding: 10, borderRadius: 16, gap: 3, boxShadow: 'inset 0 0 0 3px #B88A4B' }} aria-label="Cryptex letter rings">
      {rings.map((letter, i) => <div className="col" key={i} style={{ alignItems: 'center', gap: 3 }}>
        <button className="mini" aria-label={`Ring ${i + 1} next letter`} disabled={busy} onClick={() => turn(i, 1)}>▲</button>
        <select aria-label={`Ring ${i + 1} letter`} disabled={busy} value={letter} onChange={(e) => setRings((old) => old.map((v, k) => k === i ? e.target.value : v))}
          style={{ appearance: 'none', width: 40, height: 56, textAlign: 'center', borderRadius: 5, border: '2px solid #98764D', background: 'linear-gradient(#D3BC8E, #F9ECD0 45%, #D3BC8E)', font: '800 25px var(--mono, monospace)', color: '#3C2C1F' }}>
          {LETTERS.split('').map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
        <button className="mini" aria-label={`Ring ${i + 1} previous letter`} disabled={busy} onClick={() => turn(i, -1)}>▼</button>
      </div>)}
    </div>
    <span className="small" role="status">{note}</span>
    <button className="btn big" disabled={busy} onClick={check}>{solved ? 'Opened' : 'Open cryptex'}</button>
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

export function SteadyHand({ c, onDone, disabled }: Props) {
  const motion = usePhoneOrientation();
  const [manual, setManual] = useState(false);
  const [xy, setXy] = useState<[number, number]>([15, 15]);
  const [solved, setSolved] = useState(false);
  const point = manual ? xy : motion.level;
  const good = point !== null && Math.abs(point[0]) <= C.steadyTolerance(c) && Math.abs(point[1]) <= C.steadyTolerance(c);
  const progress = useHoldSamples(point === null ? null : [0, ...point] as [number, number, number], C.holdSeconds(c), 0,
    (v) => Math.abs(v[1]) <= C.steadyTolerance(c) && Math.abs(v[2]) <= C.steadyTolerance(c),
    (samples) => { if (C.steadyValid(c, samples)) { setSolved(true); onDone({ kind: 'steady', samples }); } }, disabled || solved);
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
