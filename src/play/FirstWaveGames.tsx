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
