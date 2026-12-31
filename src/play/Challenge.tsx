// The challenge a stop's QR / NFC link opens: hold button, switch puzzle, jigsaw,
// sequence game, marble run, cipher wheel, safe dial, or one of the Christmas set
// (XmasGames.tsx). Widgets only collect the player's moves (the proof); the
// engine replays them to decide whether the stop proceeds.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import * as C from '../shared/challenges';
import * as X from '../shared/xmas';
import { fx } from '../shared/feedback';
import { SoundToggle } from '../components/SoundToggle';
import { IconBulb } from '../components/Icons';
import { answer, solveChallenge, teamState, useDB, useMe } from '../shared/store';
import type { Challenge, MarbleDir, Stop } from '../shared/types';
import { useGameLinks } from './GameRoutes';
import { PlayShell } from './PlayShell';
import { clueSteps } from '../shared/clueSteps';
import { Steps } from './Steps';
import { CarolChimes, CrackerSnap, FairyLights, SleighRoute, WrappingFold } from './XmasGames';
import { CompassLock, Cryptex, RhythmKnock, ScratchCard, ShakeCharge, SteadyHand } from './FirstWaveGames';

/** /play/challenge: the current stop's challenge (after scanning in the Scan tab). */
export function ChallengePage() {
  return (
    <PlayShell>
      <ChallengeForCurrentStop />
    </PlayShell>
  );
}

function ChallengeForCurrentStop() {
  const db = useDB();
  const me = useMe()!;
  const L = useGameLinks();
  const { st } = teamState(db, me.team);
  // Decided once, on arrival: once solved the puzzle stays up (its word may be the answer to type).
  const [stop] = useState(() => (st.stop?.challenge && (st.found || st.stop.type === 'Mini-game') && !st.challengeDone ? st.stop : null));
  if (!stop) return <Navigate to={L.play('clue')} replace />;
  return <div className="phone-body keep-light"><StopChallenge stop={stop} /></div>;
}

/** Runs the challenge for `stop` and submits the result. Used by /play/challenge and the tag link. */
export function StopChallenge({ stop }: { stop: Stop }) {
  const db = useDB();
  const me = useMe()!;
  const nav = useNavigate();
  const L = useGameLinks();
  const { hunt } = teamState(db, me.team);
  const next = useRef<HTMLDivElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [asking, setAsking] = useState(false); // solved, and the stop's answer comes next: ask it here
  const [input, setInput] = useState('');
  const c = stop.challenge!;
  const steps = clueSteps(hunt, stop, { found: true, challengeDone: asking });
  // The question appears under the puzzle, often off the bottom of the screen: bring it into view.
  useEffect(() => {
    if (asking) next.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [asking]);

  const check = () => {
    const r = answer(me, input);
    if (r.kind === 'solved') {
      fx.success();
      setMsg({ ok: true, text: 'Correct!' });
      setTimeout(() => nav(L.play('done')), 900);
    } else {
      fx.fail();
      setMsg({ ok: false, text: r.kind === 'wrong' ? 'Not quite. Look at the puzzle again and try again.' : (r.reason ?? 'Not quite. Try again.') });
    }
  };

  const submit = (proof: C.Proof) => {
    const r = solveChallenge(me, proof);
    if (r.kind !== 'solved' && r.kind !== 'cleared') fx.fail(); // the puzzle already played its fanfare
    if (r.kind === 'solved') {
      setMsg({ ok: true, text: `Solved! ${stop.name} done.` });
      setTimeout(() => nav(L.play('done')), 1400);
    } else if (r.kind === 'cleared') {
      if (stop.type === 'Lockbox') {
        setMsg({ ok: true, text: 'Unlocked! Now open the cryptex.' });
        setTimeout(() => nav(L.play('finale')), 1400);
      } else if (stop.answer) {
        // The answer is often in the solved puzzle (a tag, a word): keep it on screen while they type.
        setMsg({ ok: true, text: '' });
        setAsking(true);
      } else {
        setMsg({ ok: true, text: 'Unlocked! One more step on the clue screen.' });
        setTimeout(() => nav(L.play('clue')), 1400);
      }
    } else {
      setMsg({ ok: false, text: ('reason' in r && r.reason) || 'Scan this checkpoint’s code first.' });
      setAttempt((a) => a + 1);
    }
  };

  return (
    <section className="card r16" style={{ gap: 12 }}>
      <div className="row" style={{ gap: 6 }}><span className="tag green">{C.challengeName(c.kind)}</span><span className="tag">{stop.code}</span><span style={{ marginLeft: 'auto' }}><SoundToggle /></span></div>
      {!asking && <Steps steps={steps} />}
      <h1 className="display" style={{ fontSize: 24 }}>{c.title}</h1>
      <p style={{ fontSize: 15, lineHeight: 1.5 }}>{c.prompt}</p>
      <ChallengeWidget key={attempt} challenge={c} seedKey={stop.code} title={stop.name} onDone={submit} disabled={!!msg?.ok} />
      {asking && <div ref={next}><Steps steps={steps} /></div>}
      {asking && stop.instruction && <div className="note"><IconBulb size={18} style={{ flex: 'none', marginTop: 1 }} />{stop.instruction}</div>}
      {asking && stop.answer && (
        <label className="lbl" style={{ color: 'var(--ink)', fontSize: 17, lineHeight: 1.4 }}>{stop.answer.prompt}
          <div className="row">
            <input className="fld grow" placeholder={stop.answer.match === 'any' ? 'Your answer' : 'Digit or word'} maxLength={stop.answer.match === 'any' ? 500 : undefined} value={input} inputMode={stop.answer.match === 'number' ? 'numeric' : 'text'} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && input.trim() && check()} />
            <button className="btn" onClick={check} disabled={!input.trim()}>{stop.answer.match === 'any' ? 'Send' : 'Check'}</button>
          </div>
        </label>
      )}
      {msg?.text && <div className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</div>}
      <Link to={L.play('clue')} className="small" style={{ alignSelf: 'center' }}>{asking ? 'Back to my clue (the puzzle won’t open again)' : 'Back to my clue'}</Link>
    </section>
  );
}

/** The bare puzzle. Also used by the Builder preview (onDone just reports). */
export function ChallengeWidget({ challenge, seedKey, title, onDone, disabled }: { challenge: Challenge; seedKey: string; title: string; onDone: (p: C.Proof) => void; disabled?: boolean }) {
  // Every puzzle ends the same way: a fanfare the moment it's solved.
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const finish = useCallback((p: C.Proof) => {
    fx.fanfare();
    doneRef.current(p);
  }, []);
  switch (challenge.kind) {
    case 'button':
      return <HoldButton sec={challenge.holdSec ?? 3} onDone={finish} disabled={disabled} />;
    case 'switches':
      return <Switches c={challenge} seedKey={seedKey} onDone={finish} disabled={disabled} />;
    case 'jigsaw':
      return <Jigsaw c={challenge} seedKey={seedKey} title={title} onDone={finish} disabled={disabled} />;
    case 'sequence':
      return <Sequence c={challenge} seedKey={seedKey} onDone={finish} disabled={disabled} />;
    case 'marble':
      return <Marble c={challenge} seedKey={seedKey} onDone={finish} disabled={disabled} />;
    case 'cipher':
      return <CipherWheel c={challenge} seedKey={seedKey} onDone={finish} disabled={disabled} />;
    case 'dial':
      return <SafeDial c={challenge} seedKey={seedKey} onDone={finish} disabled={disabled} />;
    case 'cryptex':
      return <Cryptex c={challenge} seedKey={seedKey} onDone={finish} disabled={disabled} />;
    case 'rhythm':
      return <RhythmKnock c={challenge} seedKey={seedKey} onDone={finish} disabled={disabled} />;
    case 'scratch':
      return <ScratchCard c={challenge} seedKey={seedKey} onDone={finish} disabled={disabled} />;
    case 'compass':
      return <CompassLock c={challenge} seedKey={seedKey} onDone={finish} disabled={disabled} />;
    case 'steady':
      return <SteadyHand c={challenge} seedKey={seedKey} onDone={finish} disabled={disabled} />;
    case 'activity':
      return <ActivityDone onDone={finish} disabled={disabled} />;
    case 'shake':
      return <ShakeCharge c={challenge} seedKey={seedKey} onDone={finish} disabled={disabled} />;
    case 'cracker':
      return <CrackerSnap c={challenge} seedKey={seedKey} onDone={finish} disabled={disabled} />;
    case 'lights':
      return <FairyLights c={challenge} seedKey={seedKey} onDone={finish} disabled={disabled} />;
    case 'sleigh':
      return <SleighRoute c={challenge} seedKey={seedKey} onDone={finish} disabled={disabled} />;
    case 'chimes':
      return <CarolChimes c={challenge} seedKey={seedKey} onDone={finish} disabled={disabled} />;
    case 'wrapping':
      return <WrappingFold c={challenge} seedKey={seedKey} onDone={finish} disabled={disabled} />;
  }
}

/* ---------------- rotary drag (cipher wheel, safe dial) ---------------- */

/**
 * Drag round the centre of an element to turn it. Calls onTurn with the whole
 * number of steps turned clockwise since the drag began (negative = anticlockwise).
 */
/** Play a sound when a value changes (not when the widget first appears). */
function useOnChange<T>(value: T, play: (v: T) => void) {
  const prev = useRef(value);
  const playRef = useRef(play);
  playRef.current = play;
  useEffect(() => {
    if (Object.is(prev.current, value)) return;
    prev.current = value;
    playRef.current(value);
  }, [value]);
}

function useRotaryDrag(stepDeg: number, onStart: () => void, onTurn: (steps: number) => void, disabled?: boolean) {
  const drag = useRef<{ cx: number; cy: number; start: number; last: number; total: number } | null>(null);
  const angle = (d: { cx: number; cy: number }, e: React.PointerEvent) => (Math.atan2(e.clientY - d.cy, e.clientX - d.cx) * 180) / Math.PI;
  return {
    onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => {
      if (disabled) return;
      const r = e.currentTarget.getBoundingClientRect();
      const d = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, start: 0, last: 0, total: 0 };
      d.start = d.last = angle(d, e);
      drag.current = d;
      e.currentTarget.setPointerCapture(e.pointerId);
      onStart();
    },
    onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => {
      const d = drag.current;
      if (!d) return;
      const a = angle(d, e);
      let delta = a - d.last;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      d.total += delta;
      d.last = a;
      onTurn(Math.round(d.total / stepDeg));
    },
    onPointerUp: () => {
      drag.current = null;
    },
    onPointerCancel: () => {
      drag.current = null;
    },
  };
}

/* ---------------- cipher wheel ---------------- */

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function CipherWheel({ c, seedKey, onDone, disabled }: { c: Challenge; seedKey: string; onDone: (p: C.Proof) => void; disabled?: boolean }) {
  const coded = useMemo(() => C.cipherText(c, seedKey), [c, seedKey]);
  const shift = useMemo(() => C.cipherShift(c, seedKey), [c, seedKey]);
  // offset: the inner (code) letter under outer A. Kept unwrapped so the wheel
  // never spins the long way round; letters use it modulo 26.
  const [offset, setOffset] = useState(0);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [solved, setSolved] = useState(false);
  const dragFrom = useRef(0);
  const step = 360 / 26;
  const busy = disabled || solved;
  const turn = (by: number) => !busy && setOffset((o) => o + by);
  // Dragging clockwise moves later letters under the outer ring's A.
  const drag = useRotaryDrag(step, () => { dragFrom.current = offset; }, (steps) => setOffset(dragFrom.current - steps), busy);
  const under = ABC[((offset % 26) + 26) % 26];
  useOnChange(offset, () => fx.tick());

  const check = () => {
    if (busy) return;
    const proof: C.Proof = { kind: 'cipher', text };
    if (!C.verify(c, seedKey, proof)) {
      setNote(text.trim() ? 'Not that word. Check the key and try again.' : 'Type the word you decoded.');
      if (text.trim()) fx.fail();
      return;
    }
    setNote('');
    setSolved(true);
    onDone(proof);
  };

  const R1 = 128; // outer (plain) letters
  const R2 = 96; // inner (code) letters
  return (
    <div className="col" style={{ gap: 12 }}>
      <div aria-label={`Coded message: ${coded.split('').join(' ')}`} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 5, background: 'var(--ink)', borderRadius: 14, padding: '14px 10px' }}>
        {coded.split('').map((ch, i) =>
          ch === ' ' ? (
            <span key={i} style={{ width: 12 }} aria-hidden />
          ) : (
            <span key={i} aria-hidden style={{ minWidth: 26, padding: '6px 4px', borderRadius: 6, background: '#2C3832', border: '1px solid #56645B', color: 'var(--brass)', font: '600 20px var(--mono, ui-monospace, monospace)', textAlign: 'center' }}>{ch}</span>
          ),
        )}
      </div>
      {c.showKey !== false && (
        <span className="small" style={{ textAlign: 'center' }}>
          Key: <b>A</b> is written as <b>{ABC[shift]}</b>. Turn the wheel until <b>{ABC[shift]}</b> sits under <b>A</b>.
        </span>
      )}
      <svg
        viewBox="0 0 300 300"
        role="img"
        aria-label={`Cipher wheel. Code letter ${under} is under A.`}
        {...drag}
        style={{ width: '100%', maxWidth: 300, margin: '0 auto', touchAction: 'none', cursor: busy ? 'default' : 'grab', userSelect: 'none' }}
      >
        <circle cx="150" cy="150" r="146" fill="#F1EBDD" stroke="var(--brass-dark)" strokeWidth="3" />
        {ABC.split('').map((ch, i) => (
          <text key={ch} x="150" y={150 - R1} transform={`rotate(${i * step} 150 150)`} textAnchor="middle" dominantBaseline="middle" style={{ font: '600 16px var(--display)', fill: 'var(--ink)' }}>{ch}</text>
        ))}
        <g style={{ transform: `rotate(${-offset * step}deg)`, transformOrigin: '150px 150px', transition: 'transform .18s ease-out' }}>
          <circle cx="150" cy="150" r="112" fill="var(--ink)" />
          {ABC.split('').map((ch, i) => (
            <text key={ch} x="150" y={150 - R2} transform={`rotate(${i * step} 150 150)`} textAnchor="middle" dominantBaseline="middle" style={{ font: '600 15px var(--mono, ui-monospace, monospace)', fill: 'var(--brass)' }}>{ch}</text>
          ))}
          <circle cx="150" cy="150" r="70" fill="#2C3832" />
        </g>
        <path d="M150 6 l-7 -0 l7 12 l7 -12 z" fill="var(--brass-dark)" />
        <text x="150" y="146" textAnchor="middle" style={{ font: '600 11px var(--display)', fill: '#B9C2BC', letterSpacing: 1 }}>OUTER = PLAIN</text>
        <text x="150" y="162" textAnchor="middle" style={{ font: '600 11px var(--display)', fill: 'var(--brass)', letterSpacing: 1 }}>INNER = CODE</text>
      </svg>
      <div className="row" style={{ justifyContent: 'center', gap: 8 }}>
        <button className="mini" aria-label="Turn the wheel back one letter" disabled={busy} onClick={() => turn(-1)} style={{ height: 42, minWidth: 54, fontSize: 18 }}>↻</button>
        <span className="small muted" style={{ minWidth: 90, textAlign: 'center' }} role="status">{under} under A</span>
        <button className="mini" aria-label="Turn the wheel on one letter" disabled={busy} onClick={() => turn(1)} style={{ height: 42, minWidth: 54, fontSize: 18 }}>↺</button>
      </div>
      <span className="small muted" style={{ textAlign: 'center' }}>Find each code letter on the inner ring and read the letter outside it.</span>
      <form className="row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); check(); }}>
        <input className="fld" aria-label="Decoded word" autoCapitalize="characters" autoComplete="off" spellCheck={false} value={text} disabled={busy} placeholder="Decoded word" onChange={(e) => { setText(e.target.value); setNote(''); }} style={{ flex: 1, textTransform: 'uppercase', letterSpacing: 2 }} />
        <button className="primary-sm" type="submit" disabled={busy}>Check</button>
      </form>
      {(note || solved) && <span className={solved ? 'ok' : 'small'} role="status" style={solved ? undefined : { color: 'var(--error)' }}>{solved ? 'Decoded!' : note}</span>}
    </div>
  );
}

/* ---------------- safe dial ---------------- */

function SafeDial({ c, seedKey, onDone, disabled }: { c: Challenge; seedKey: string; onDone: (p: C.Proof) => void; disabled?: boolean }) {
  const combo = useMemo(() => C.dialCombo(c, seedKey), [c, seedKey]);
  const N = C.DIAL_NUMBERS;
  const step = 360 / N;
  // pos is unwrapped so the dial turns the short way; the number is pos mod N.
  const [pos, setPos] = useState(0);
  const [set, setSet] = useState<number[]>([]);
  const [note, setNote] = useState('');
  const [solved, setSolved] = useState(false);
  const dragFrom = useRef(0);
  const busy = disabled || solved;
  const value = ((pos % N) + N) % N;
  const clicking = c.clicks !== false && !solved && set.length < combo.length && value === combo[set.length];
  const turn = (by: number) => !busy && setPos((p) => p + by);
  // Dragging clockwise brings lower numbers to the marker, as on a real safe.
  const drag = useRotaryDrag(step, () => { dragFrom.current = pos; }, (steps) => setPos(dragFrom.current - steps), busy);

  // Every number ticks; the right one catches with a heavier click.
  useOnChange(value, () => (clicking ? fx.detent() : fx.tick()));

  const setNumber = () => {
    if (busy) return;
    const next = [...set, value];
    if (next.length < combo.length) {
      setSet(next);
      setNote(`Number ${next.length} set. Turn to the next one.`);
      fx.step();
      return;
    }
    const proof: C.Proof = { kind: 'dial', final: next };
    if (!C.verify(c, seedKey, proof)) {
      setSet([]);
      setNote('The handle won’t turn. The numbers reset; start again.');
      fx.fail();
      return;
    }
    setSet(next);
    setNote('');
    setSolved(true);
    onDone(proof);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); turn(-1); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); turn(1); }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setNumber(); }
  };

  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="row" style={{ justifyContent: 'center', gap: 8 }} aria-label="Combination so far">
        {combo.map((_, i) => (
          <span key={i} style={{ minWidth: 48, padding: '8px 6px', borderRadius: 8, textAlign: 'center', font: '600 20px var(--mono, ui-monospace, monospace)', background: i < set.length ? 'var(--ink)' : 'var(--paper)', color: i < set.length ? 'var(--brass)' : 'var(--muted, #8A938D)', border: i === set.length && !solved ? '2px solid var(--brass-dark)' : '2px solid transparent' }}>
            {i < set.length ? String(set[i]).padStart(2, '0') : '––'}
          </span>
        ))}
      </div>
      <svg
        viewBox="0 0 300 300"
        role="slider"
        tabIndex={busy ? -1 : 0}
        aria-label="Safe dial"
        aria-valuemin={0}
        aria-valuemax={N - 1}
        aria-valuenow={value}
        aria-valuetext={`${value}${clicking ? ', click' : ''}`}
        onKeyDown={onKey}
        {...drag}
        style={{ width: '100%', maxWidth: 280, margin: '0 auto', touchAction: 'none', cursor: busy ? 'default' : 'grab', userSelect: 'none', outline: 'none' }}
      >
        <circle cx="150" cy="150" r="146" fill="#2C3832" />
        <g style={{ transform: `rotate(${-pos * step}deg)`, transformOrigin: '150px 150px', transition: 'transform .12s ease-out' }}>
          <circle cx="150" cy="150" r="132" fill="url(#dialFace)" stroke="#8C5C12" strokeWidth="2" />
          {Array.from({ length: N }, (_, k) => (
            <line key={k} x1="150" y1="22" x2="150" y2={k % 5 === 0 ? 40 : 32} transform={`rotate(${k * step} 150 150)`} stroke="#1F2A24" strokeWidth={k % 5 === 0 ? 3 : 1.5} />
          ))}
          {Array.from({ length: N / 5 }, (_, i) => i * 5).map((k) => (
            <text key={k} x="150" y="58" transform={`rotate(${k * step} 150 150)`} textAnchor="middle" dominantBaseline="middle" style={{ font: '700 15px var(--display)', fill: '#1F2A24' }}>{k}</text>
          ))}
          <circle cx="150" cy="150" r="46" fill="#3A463F" stroke="#8C5C12" strokeWidth="2" />
          <rect x="144" y="112" width="12" height="30" rx="5" fill="#8C5C12" />
        </g>
        <defs>
          <radialGradient id="dialFace" cx="40%" cy="35%" r="75%">
            <stop offset="0" stopColor="#FFF3D6" />
            <stop offset=".6" stopColor="#E3B861" />
            <stop offset="1" stopColor="#B5832A" />
          </radialGradient>
        </defs>
        <path d="M150 20 l-9 -16 h18 z" fill={clicking ? 'var(--green)' : '#E8E3D6'} />
        <circle cx="150" cy="150" r="20" fill={clicking ? '#7FD1A6' : '#1F2A24'} style={{ transition: 'fill .1s' }} />
      </svg>
      <div className="row" style={{ justifyContent: 'center', gap: 6 }}>
        <button className="mini" aria-label="Turn down five" disabled={busy} onClick={() => turn(-5)} style={{ height: 42, minWidth: 48 }}>−5</button>
        <button className="mini" aria-label="Turn down one" disabled={busy} onClick={() => turn(-1)} style={{ height: 42, minWidth: 48 }}>−1</button>
        <span style={{ minWidth: 64, textAlign: 'center', font: '600 26px var(--mono, ui-monospace, monospace)' }} aria-hidden>{String(value).padStart(2, '0')}</span>
        <button className="mini" aria-label="Turn up one" disabled={busy} onClick={() => turn(1)} style={{ height: 42, minWidth: 48 }}>+1</button>
        <button className="mini" aria-label="Turn up five" disabled={busy} onClick={() => turn(5)} style={{ height: 42, minWidth: 48 }}>+5</button>
      </div>
      <div className="spread wrap">
        <span className="small" role="status" style={{ color: clicking ? 'var(--green)' : undefined, fontWeight: clicking ? 600 : undefined }}>
          {solved ? 'The safe is open!' : clicking ? 'Click! Set this number.' : note || `Number ${set.length + 1} of ${combo.length}`}
        </span>
        <span className="row">
          <button className="mini" disabled={busy || !set.length} onClick={() => { setSet([]); setNote(''); }}>Reset</button>
          <button className="primary-sm" disabled={busy} onClick={setNumber}>Set number</button>
        </span>
      </div>
      <span className="small muted" style={{ textAlign: 'center' }}>
        {c.clicks !== false ? 'Drag the dial or use the buttons. The dial clicks (and the centre lights) on the right number.' : 'Drag the dial or use the buttons. The combination is in your clue.'}
      </span>
    </div>
  );
}

/* ---------------- hold button ---------------- */

/**
 * An activity away from the phone (dominoes, a quiz, a craft): its prompt says what to do, and this
 * says when it's done. A second tap confirms, so a stray tap doesn't finish it.
 */
function ActivityDone({ onDone, disabled }: { onDone: (p: C.Proof) => void; disabled?: boolean }) {
  const [sure, setSure] = useState(false);
  return (
    <div className="col" style={{ gap: 10, alignItems: 'center' }}>
      {!sure
        ? <button type="button" className="primary-sm" style={{ minWidth: 220, height: 52, fontSize: 18, justifyContent: 'center' }} disabled={disabled} onClick={() => setSure(true)}>We’ve done it</button>
        : <>
          <span style={{ fontWeight: 600 }}>Finished the activity?</span>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="primary-sm" disabled={disabled} onClick={() => onDone({ kind: 'activity' })}>Yes, we’re done</button>
            <button type="button" className="mini" style={{ height: 38 }} onClick={() => setSure(false)}>Not yet</button>
          </div>
        </>}
    </div>
  );
}

function HoldButton({ sec, onDone, disabled }: { sec: number; onDone: (p: C.Proof) => void; disabled?: boolean }) {
  const [p, setP] = useState(0);
  const start = useRef<number | null>(null);
  const raf = useRef(0);
  const done = useRef(false);
  const hum = useRef<(() => void) | null>(null);
  const quiet = () => {
    hum.current?.();
    hum.current = null;
  };

  const tick = () => {
    if (start.current === null) return;
    const held = performance.now() - start.current;
    const frac = Math.min(1, held / (sec * 1000));
    setP(frac);
    if (frac >= 1 && !done.current) {
      done.current = true;
      start.current = null;
      quiet();
      onDone({ kind: 'button', heldMs: Math.round(held) });
      return;
    }
    raf.current = requestAnimationFrame(tick);
  };
  const down = () => {
    if (disabled || done.current || start.current !== null) return;
    start.current = performance.now();
    hum.current = fx.hold(sec);
    raf.current = requestAnimationFrame(tick);
  };
  const up = () => {
    if (done.current) return;
    if (start.current !== null) quiet();
    start.current = null;
    cancelAnimationFrame(raf.current);
    setP(0);
  };
  useEffect(() => () => { cancelAnimationFrame(raf.current); quiet(); }, []);

  const R = 70;
  const L = 2 * Math.PI * R;
  return (
    <div className="col" style={{ alignItems: 'center', gap: 10, padding: '6px 0' }}>
      <button
        aria-label={`Press and hold for ${sec} seconds`}
        disabled={disabled}
        onPointerDown={down}
        onPointerUp={up}
        onPointerLeave={up}
        onPointerCancel={up}
        onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && !e.repeat && down()}
        onKeyUp={up}
        onContextMenu={(e) => e.preventDefault()}
        style={{ position: 'relative', width: 170, height: 170, borderRadius: 85, border: 0, padding: 0, background: 'none', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}
      >
        <svg viewBox="0 0 170 170" width="170" height="170" style={{ position: 'absolute', inset: 0 }} aria-hidden>
          <circle cx="85" cy="85" r={R} fill="none" stroke="#E2DDD1" strokeWidth="10" />
          <circle cx="85" cy="85" r={R} fill="none" stroke="var(--brass-dark)" strokeWidth="10" strokeLinecap="round" strokeDasharray={L} strokeDashoffset={L * (1 - p)} transform="rotate(-90 85 85)" />
        </svg>
        <span style={{ position: 'absolute', inset: 22, borderRadius: '50%', background: p >= 1 ? 'var(--green)' : 'var(--ink)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', font: '600 18px var(--display)', transform: `scale(${1 - p * 0.06})` }}>
          {p >= 1 ? 'Open!' : p > 0 ? 'Keep holding…' : 'Hold'}
        </span>
      </button>
      <span className="small muted">Hold for {sec} seconds. Let go and it resets.</span>
    </div>
  );
}

/* ---------------- switch puzzle ---------------- */

function Switches({ c, seedKey, onDone, disabled }: { c: Challenge; seedKey: string; onDone: (p: C.Proof) => void; disabled?: boolean }) {
  const [variant, setVariant] = useState(0);
  const start = useMemo(() => C.switchStart(c, X.layoutKey(seedKey, variant)), [c, seedKey, variant]);
  const [presses, setPresses] = useState<number[]>([]);
  const state = presses.reduce(C.pressSwitch, start);
  const solved = state.every(Boolean);
  const sent = useRef(false);
  useEffect(() => {
    if (solved && !sent.current) {
      sent.current = true;
      onDone({ kind: 'switches', presses, variant });
    }
  }, [solved, presses, onDone, variant]);
  const newLayout = () => {
    setVariant(X.nextLayout(variant, (v) => C.switchStart(c, X.layoutKey(seedKey, v)).join()));
    setPresses([]);
  };

  return (
    <div className="col" style={{ gap: 10 }}>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${state.length}, minmax(0,1fr))`, gap: 8, background: 'var(--ink)', borderRadius: 14, padding: '14px 10px' }}>
        {state.map((on, i) => (
          <button
            key={i}
            role="switch"
            aria-checked={on}
            aria-label={`Switch ${i + 1}`}
            disabled={disabled || solved}
            onClick={() => { fx.toggle(!on); setPresses((p) => [...p, i]); }}
            style={{ border: 0, background: 'none', padding: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}
          >
            <span aria-hidden style={{ width: 22, height: 22, borderRadius: 11, background: on ? 'var(--brass)' : '#3A463F', boxShadow: on ? '0 0 14px 4px rgba(227,184,97,.55)' : 'none', transition: 'all .2s' }} />
            <span aria-hidden style={{ width: 26, height: 46, borderRadius: 8, background: '#2C3832', border: '1px solid #56645B', position: 'relative' }}>
              <span style={{ position: 'absolute', left: 3, right: 3, height: 20, borderRadius: 5, background: on ? '#E8E3D6' : '#8A938D', top: on ? 3 : 21, transition: 'top .15s' }} />
            </span>
          </button>
        ))}
      </div>
      <div className="spread">
        <span className="small muted">{state.filter(Boolean).length} of {state.length} lit · {presses.length} moves</span>
        <span className="row" style={{ gap: 6 }}>
          <button className="mini" disabled={disabled || solved || !presses.length} onClick={() => setPresses([])}>Reset</button>
          <button className="mini" disabled={disabled || solved} onClick={newLayout}>New layout</button>
        </span>
      </div>
    </div>
  );
}

/* ---------------- jigsaw ---------------- */

/** A simple picture for the jigsaw when the builder hasn't uploaded one. */
export function puzzleArt(title: string): string {
  const esc = title.replace(/[<>&"]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F3D48B"/><stop offset=".55" stop-color="#E9A86A"/><stop offset="1" stop-color="#2F6B4F"/></linearGradient></defs><rect width="300" height="300" fill="url(#s)"/><circle cx="210" cy="95" r="38" fill="#FFF3D6"/><path d="M0 210 Q75 170 150 205 T300 195 V300 H0Z" fill="#1F4A36"/><path d="M40 300 V150 a60 60 0 0 1 120 0 V300" fill="none" stroke="#fff" stroke-width="6" opacity=".85"/><path d="M100 300 V150 M40 190 H160 M40 235 H160" stroke="#fff" stroke-width="4" opacity=".7"/><text x="150" y="40" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-weight="600" font-size="22" fill="#1F2A24">${esc}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function Jigsaw({ c, seedKey, title, onDone, disabled }: { c: Challenge; seedKey: string; title: string; onDone: (p: C.Proof) => void; disabled?: boolean }) {
  const g = C.jigsawSize(c);
  const start = useMemo(() => C.jigsawStart(c, seedKey), [c, seedKey]);
  const [swaps, setSwaps] = useState<[number, number][]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [peek, setPeek] = useState(false);
  const order = swaps.reduce((o, [a, b]) => C.swapTiles(o, a, b), start);
  const solved = order.every((v, i) => v === i);
  const img = c.image || puzzleArt(title);
  const sent = useRef(false);
  useEffect(() => {
    if (solved && !sent.current) {
      sent.current = true;
      onDone({ kind: 'jigsaw', swaps });
    }
  }, [solved, swaps, onDone]);

  const tap = (slot: number) => {
    if (sel === null) {
      fx.pick();
      return setSel(slot);
    }
    if (sel !== slot) {
      fx.swap();
      setSwaps((s) => [...s, [sel, slot]]);
    }
    setSel(null);
  };
  const pos = (piece: number) => `${g > 1 ? ((piece % g) / (g - 1)) * 100 : 0}% ${g > 1 ? (Math.floor(piece / g) / (g - 1)) * 100 : 0}%`;

  return (
    <div className="col" style={{ gap: 10 }}>
      <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: `repeat(${g}, minmax(0,1fr))`, gap: solved ? 0 : 3, borderRadius: 12, overflow: 'hidden', aspectRatio: '1', background: 'var(--ink)', transition: 'gap .3s' }}>
        {order.map((piece, slot) => (
          <button
            key={slot}
            aria-label={`Tile ${slot + 1}${sel === slot ? ', selected' : ''}`}
            aria-pressed={sel === slot}
            disabled={disabled || solved}
            onClick={() => tap(slot)}
            style={{ border: 0, padding: 0, aspectRatio: '1', backgroundImage: `url("${img}")`, backgroundSize: `${g * 100}% ${g * 100}%`, backgroundPosition: pos(piece), outline: sel === slot ? '3px solid var(--brass)' : 'none', outlineOffset: -3, opacity: disabled || solved ? 1 : undefined }}
          />
        ))}
        {peek && <img src={img} alt="The finished picture" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
      </div>
      <div className="spread">
        <span className="small muted">{solved ? 'Picture complete!' : sel !== null ? 'Now tap the tile to swap with' : `Tap two tiles to swap · ${swaps.length} swaps`}</span>
        <span className="row">
          <button className="mini" onPointerDown={() => setPeek(true)} onPointerUp={() => setPeek(false)} onPointerLeave={() => setPeek(false)} onBlur={() => setPeek(false)} disabled={solved}>Peek</button>
          <button className="mini" disabled={disabled || solved || !swaps.length} onClick={() => { setSwaps([]); setSel(null); }}>Reset</button>
        </span>
      </div>
    </div>
  );
}

/* ---------------- sequence game ---------------- */

const PAD_LOOK = [
  ['#2F6B4F', '#7FD1A6'],
  ['#B5832A', '#FFD98A'],
  ['#3D6275', '#9CD3F0'],
  ['#A3402D', '#FF9F86'],
];

function Sequence({ c, seedKey, onDone, disabled }: { c: Challenge; seedKey: string; onDone: (p: C.Proof) => void; disabled?: boolean }) {
  const [variant, setVariant] = useState(0);
  const seq = useMemo(() => C.sequenceFor(c, X.layoutKey(seedKey, variant)), [c, seedKey, variant]);
  const rounds = C.sequenceRounds(c);
  const [round, setRound] = useState(0); // shows the first round + 2 steps
  const [phase, setPhase] = useState<'ready' | 'showing' | 'input' | 'done'>('ready');
  const [lit, setLit] = useState<number | null>(null);
  const [input, setInput] = useState<number[]>([]);
  const [note, setNote] = useState('');
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const len = round + 2;

  const show = (r: number) => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setPhase('showing');
    setInput([]);
    const n = r + 2;
    for (let i = 0; i < n; i++) {
      timers.current.push(window.setTimeout(() => { setLit(seq[i]); fx.pad(seq[i], true); }, 500 + i * 650));
      timers.current.push(window.setTimeout(() => setLit(null), 500 + i * 650 + 420));
    }
    timers.current.push(window.setTimeout(() => setPhase('input'), 500 + n * 650));
  };

  const tap = (pad: number) => {
    if (phase !== 'input') return;
    setLit(pad);
    fx.pad(pad);
    timers.current.push(window.setTimeout(() => setLit(null), 180));
    const next = [...input, pad];
    if (seq[next.length - 1] !== pad) {
      setNote('Not quite. Watch again.');
      fx.fail();
      timers.current.push(window.setTimeout(() => show(round), 600));
      return;
    }
    setInput(next);
    if (next.length < len) return;
    if (round + 1 >= rounds) {
      setPhase('done');
      setNote('');
      onDone({ kind: 'sequence', input: next, variant });
    } else {
      setNote(`Round ${round + 1} done!`);
      timers.current.push(window.setTimeout(() => fx.step(), 250));
      setRound(round + 1);
      timers.current.push(window.setTimeout(() => show(round + 1), 900));
    }
  };

  return (
    <div className="col" style={{ gap: 10 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10, background: 'var(--ink)', borderRadius: 14, padding: 12 }}>
        {PAD_LOOK.map(([base, glow], i) => (
          <button
            key={i}
            aria-label={`Pane ${i + 1}`}
            disabled={disabled || phase !== 'input'}
            onClick={() => tap(i)}
            style={{ aspectRatio: '1.4', border: 0, borderRadius: 10, background: lit === i ? glow : base, boxShadow: lit === i ? `0 0 22px 6px ${glow}` : 'none', opacity: 1, transition: 'background .12s, box-shadow .12s' }}
          />
        ))}
      </div>
      <div className="spread">
        <span className="small muted" role="status">
          {phase === 'ready' ? `${rounds} rounds` : phase === 'showing' ? 'Watch…' : phase === 'input' ? `Your turn: ${input.length} of ${len}` : 'All rounds done!'}
          {note && ` · ${note}`}
        </span>
        <span className="row" style={{ gap: 6 }}>
          {phase === 'ready' && <button className="primary-sm" disabled={disabled} onClick={() => show(0)}>Start</button>}
          {phase === 'input' && <button className="mini" onClick={() => show(round)}>Show again</button>}
          {phase !== 'done' && (
            <button className="mini" disabled={disabled} onClick={() => {
              timers.current.forEach(clearTimeout);
              timers.current = [];
              setVariant(X.nextLayout(variant, (v) => C.sequenceFor(c, X.layoutKey(seedKey, v)).join()));
              setRound(0);
              setInput([]);
              setLit(null);
              setNote('');
              setPhase('ready');
            }}>New sequence</button>
          )}
        </span>
      </div>
      <div className="bar" aria-label={`Round ${Math.min(round + 1, rounds)} of ${rounds}`}><div style={{ width: `${((phase === 'done' ? rounds : round) / rounds) * 100}%` }} /></div>
    </div>
  );
}

/* ---------------- marble run ---------------- */

type TiltState = 'off' | 'on' | 'denied' | 'unsupported';
type UprightState = 'off' | 'locked' | 'manual';
type OrientationCtor = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };
type ScreenOrientationApi = { angle?: number; lock?: (orientation: string) => Promise<void>; unlock?: () => void };
const KEY_DIRS: Record<string, MarbleDir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

function Marble({ c, seedKey, onDone, disabled }: { c: Challenge; seedKey: string; onDone: (p: C.Proof) => void; disabled?: boolean }) {
  const [variant, setVariant] = useState(0);
  const board = useMemo(() => C.marbleBoard(c, X.layoutKey(seedKey, variant)), [c, seedKey, variant]);
  const [moves, setMoves] = useState<MarbleDir[]>([]);
  const [solved, setSolved] = useState(false);
  const [note, setNote] = useState('');
  const [tilt, setTilt] = useState<TiltState>('off');
  const [upright, setUpright] = useState<UprightState>('off');
  const [slide, setSlide] = useState<{ dir: MarbleDir; to: number } | null>(null);
  // The ball, its rolling surface and the board are moved directly each frame
  // (no React render per frame), so the roll stays smooth on a phone.
  const ballRef = useRef<HTMLSpanElement>(null);
  const skinRef = useRef<HTMLSpanElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const rolled = useRef({ x: 0, y: 0 }); // how far the surface has turned, in ball widths
  const sent = useRef(false);
  const enteredFullscreen = useRef(false);
  const moveRef = useRef<(dir: MarbleDir) => void>(() => {});
  const tiltDir = useRef<MarbleDir | null>(null);
  const blockedRef = useRef('');
  const movesRef = useRef(moves);
  movesRef.current = moves;
  const variantRef = useRef(variant);
  variantRef.current = variant;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const touch = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;

  const route = useMemo(() => {
    let pos = board.start;
    const trail = [pos];
    for (const move of moves) {
      const next = C.marbleStep(board, pos, move);
      if (next === null) break;
      pos = next;
      trail.push(pos);
    }
    return { pos, trail };
  }, [board, moves]);

  const move = (dir: MarbleDir) => {
    if (disabled || solved || slide) return;
    const next = C.marbleStep(board, route.pos, dir);
    if (next === null) {
      const blocked = `${route.pos}:${dir}`;
      if (blockedRef.current !== blocked) {
        blockedRef.current = blocked;
        setNote('Blocked — steer another way.');
        fx.bump();
      }
      return;
    }
    blockedRef.current = '';
    setNote('');
    setSlide({ dir, to: next });
  };
  moveRef.current = move;

  const n = board.n;
  /** Put the ball at a (fractional) cell, turn its surface, squash it on impact. */
  const place = (col: number, row: number, squash = 0, dir?: MarbleDir) => {
    const ball = ballRef.current;
    const skin = skinRef.current;
    if (!ball || !skin) return;
    const sx = dir === 'left' || dir === 'right' ? 1 - squash : 1 + squash * 0.6;
    const sy = dir === 'up' || dir === 'down' ? 1 - squash : 1 + squash * 0.6;
    ball.style.transform = `translate3d(${col * 100}%, ${row * 100}%, 0)`;
    (ball.firstElementChild as HTMLElement).style.transform = `scale(${sx}, ${sy})`;
    const wrap = (v: number) => ((v % 1) + 1) % 1;
    skin.style.transform = `translate3d(${(wrap(rolled.current.x) - 1) * 50}%, ${(wrap(rolled.current.y) - 1) * 50}%, 0)`;
  };
  const tiltBoard = (dir: MarbleDir | null, amount: number) => {
    const el = boardRef.current;
    if (!el) return;
    const deg = 5 * amount;
    const rx = dir === 'down' ? -deg : dir === 'up' ? deg : 0;
    const ry = dir === 'right' ? deg : dir === 'left' ? -deg : 0;
    el.style.transform = dir && amount ? `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg)` : '';
  };

  // At rest: draw the ball where the moves left it.
  useLayoutEffect(() => {
    if (!slide) place(route.pos % n, Math.floor(route.pos / n));
  }); // every render: cheap, and keeps the ball right after a reset or resize

  // One cell at a time: tilt can change direction at every junction. A wall
  // stops the ball with a small bounce; open track keeps it moving smoothly.
  // The proof is the list of cells' directions.
  const msPerCell = C.marbleRollMs(c);
  useEffect(() => {
    if (!slide) return;
    const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dist = 1;
    const end = slide.to;
    const toGoal = end === board.goal;
    const hitsWall = !toGoal && C.marbleStep(board, end, slide.dir) === null;
    const [dx, dy] = slide.dir === 'left' ? [-1, 0] : slide.dir === 'right' ? [1, 0] : slide.dir === 'up' ? [0, -1] : [0, 1];
    const c0 = route.pos % n;
    const r0 = Math.floor(route.pos / n);
    const t1 = msPerCell / 1000;
    const v0 = 0.8; // cells per second at the push
    const acc = (2 * (1 - v0 * t1)) / (t1 * t1);
    const tRoll = (-v0 + Math.sqrt(v0 * v0 + 2 * acc * dist)) / acc;
    const vHit = v0 + acc * tRoll;
    const bounce = hitsWall ? Math.min(0.16, 0.03 + vHit * 0.012) : 0; // cells
    const tSettle = toGoal ? 0.18 : hitsWall ? 0.22 : 0;
    const startRolled = { ...rolled.current };
    const BALL = 0.8; // the ball is 80% of a cell wide: one cell turns its surface 1.25 widths
    fx.roll(tRoll);
    let hit = false;
    let raf = 0;
    const started = performance.now();
    const frame = (now: number) => {
      const t = (now - started) / 1000;
      let s: number; // cells travelled
      let squash = 0;
      if (t < tRoll) {
        s = v0 * t + 0.5 * acc * t * t;
      } else {
        if (!hit) {
          hit = true;
          if (hitsWall) fx.bump(); // the solved chime comes from the stop instead
        }
        const u = tSettle ? Math.min(1, (t - tRoll) / tSettle) : 1;
        s = dist - bounce * Math.sin(Math.PI * u) * (1 - u);
        squash = hitsWall ? Math.max(0, 0.14 * (1 - u * 4)) * Math.min(1, vHit / 6) : 0;
      }
      rolled.current = { x: startRolled.x + (dx * s) / BALL, y: startRolled.y + (dy * s) / BALL };
      place(c0 + dx * s, r0 + dy * s, squash, slide.dir);
      if (!reduce) tiltBoard(slide.dir, t < tRoll ? Math.min(1, t / 0.15) : tSettle ? Math.max(0, 1 - (t - tRoll) / tSettle) : 0);
      if (t < tRoll + tSettle) {
        raf = requestAnimationFrame(frame);
        return;
      }
      tiltBoard(null, 0);
      const next = [...movesRef.current, slide.dir];
      setMoves(next);
      setSlide(null);
      if (toGoal && !sent.current) {
        sent.current = true;
        setSolved(true);
        onDoneRef.current({ kind: 'marble', moves: next, variant: variantRef.current });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      tiltBoard(null, 0);
    };
  }, [slide]); // eslint-disable-line react-hooks/exhaustive-deps

  // Arrow keys work without tapping the board first, but never steal keys from
  // a form field (the Builder playground has several).
  useEffect(() => {
    if (disabled || solved) return;
    const onKey = (e: KeyboardEvent) => {
      const dir = KEY_DIRS[e.key];
      if (!dir) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      e.preventDefault();
      moveRef.current(dir);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [disabled, solved]);

  const canTilt = c.allowTilt !== false;

  const lockUpright = async () => {
    if (typeof screen === 'undefined' || typeof document === 'undefined') return;
    const so = screen.orientation as unknown as ScreenOrientationApi | undefined;
    let ok = false;
    try {
      if (so?.lock) {
        await so.lock('portrait');
        ok = true;
      }
    } catch {
      // Most browsers only allow orientation lock in fullscreen.
    }
    if (!ok && document.fullscreenEnabled) {
      try {
        await document.documentElement.requestFullscreen();
        enteredFullscreen.current = true;
        if (so?.lock) {
          await so.lock('portrait');
          ok = true;
        }
      } catch {
        ok = false;
      }
    }
    if (!ok && enteredFullscreen.current && document.fullscreenElement) {
      // Fullscreen on its own does not stop the screen flipping, and it hides
      // the browser's own rotation control. Hand the page back.
      enteredFullscreen.current = false;
      void document.exitFullscreen().catch(() => {});
    }
    setUpright(ok ? 'locked' : 'manual');
  };

  // Leaving the puzzle should not strand the player in fullscreen.
  useEffect(() => () => {
    if (typeof screen !== 'undefined') {
      try {
        (screen.orientation as unknown as ScreenOrientationApi).unlock?.();
      } catch {
        // ignore: the browser may have already unlocked
      }
    }
    if (enteredFullscreen.current && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (tilt !== 'on' || disabled) return;
    let gotEvent = false;
    // Some browsers expose the API but have no sensor. If nothing arrives,
    // say so rather than leaving a dead "Tilt on" badge.
    const watchdog = window.setTimeout(() => {
      if (!gotEvent) setTilt('unsupported');
    }, 3000);
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null) return;
      gotEvent = true;
      const beta = e.beta;
      const gamma = e.gamma;
      // beta/gamma follow the device; rotate them into screen axes so tilt
      // still points the right way if the browser cannot lock orientation.
      const so = typeof screen !== 'undefined' ? (screen.orientation as unknown as ScreenOrientationApi | undefined) : undefined;
      const rawAngle = so?.angle ?? (typeof window !== 'undefined' ? (window as unknown as { orientation?: number }).orientation ?? 0 : 0);
      const rad = (((rawAngle + 360) % 360) * Math.PI) / 180;
      const sx = gamma * Math.cos(rad) - beta * Math.sin(rad);
      const sy = gamma * Math.sin(rad) + beta * Math.cos(rad);
      const ax = Math.abs(sx);
      const ay = Math.abs(sy);
      if (ax < 10 && ay < 10) {
        tiltDir.current = null;
        return;
      }
      if (Math.max(ax, ay) < 15) return;
      // Keep the last direction when both axes are almost equal, so a small
      // sensor wobble cannot turn the marble at an unintended junction.
      if (tiltDir.current && Math.abs(ax - ay) < 3) return;
      tiltDir.current = ax > ay ? (sx < 0 ? 'left' : 'right') : sy < 0 ? 'up' : 'down';
    };
    const timer = window.setInterval(() => {
      if (tiltDir.current) moveRef.current(tiltDir.current);
    }, 60);
    window.addEventListener('deviceorientation', onOrientation);
    return () => {
      tiltDir.current = null;
      window.clearInterval(timer);
      window.clearTimeout(watchdog);
      window.removeEventListener('deviceorientation', onOrientation);
    };
  }, [tilt, disabled]);

  const enableTilt = async () => {
    // Start the lock while this tap still counts as a user gesture.
    if (touch) void lockUpright();
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      setTilt('unsupported');
      return;
    }
    const ctor = window.DeviceOrientationEvent as OrientationCtor;
    try {
      if (typeof ctor.requestPermission === 'function') {
        const result = await ctor.requestPermission();
        if (result !== 'granted') {
          setTilt('denied');
          return;
        }
      }
      setTilt('on');
    } catch {
      setTilt('denied');
    }
  };

  const reset = () => {
    if (disabled) return;
    setMoves([]);
    setSolved(false);
    setNote('');
    setSlide(null);
    blockedRef.current = '';
    tiltDir.current = null;
    sent.current = false;
  };

  const busy = disabled || solved || !!slide;
  const trailSet = new Set(route.trail.slice(0, -1));
  return (
    <div className="col" style={{ gap: 10 }}>
      <div
        ref={boardRef}
        role="group"
        aria-label="Marble run board"
        style={{ position: 'relative', background: 'var(--ink)', borderRadius: 14, padding: 10, aspectRatio: '1', touchAction: 'none', transition: 'transform .12s ease-out', boxShadow: '0 10px 24px rgba(31,42,36,.25)' }}
      >
        <div style={{ position: 'relative', display: 'grid', width: '100%', height: '100%', gridTemplateColumns: `repeat(${n}, minmax(0,1fr))`, gridTemplateRows: `repeat(${n}, minmax(0,1fr))` }}>
          {board.open.map((open, cell) => {
            const isGoal = cell === board.goal;
            const isStart = cell === board.start;
            const onTrail = trailSet.has(cell);
            const row = Math.floor(cell / n);
            const col = cell % n;
            return (
              <div
                key={cell}
                aria-hidden
                style={{
                  position: 'relative',
                  margin: 2,
                  borderRadius: 6,
                  overflow: 'hidden',
                  background: open ? 'linear-gradient(135deg, #F1EBDD 0%, #E2DAC7 100%)' : '#27332D',
                  boxShadow: open ? 'inset 0 0 0 1px rgba(181,131,42,.22)' : 'inset 0 0 0 1px #1A241F',
                }}
              >
                {open && <span style={{ position: 'absolute', left: `${10 + ((row + col) % 3) * 12}%`, top: '42%', width: '60%', height: 3, background: 'rgba(47,107,79,.18)', borderRadius: 2, transform: 'rotate(-18deg)' }} />}
                {isGoal && <span style={{ position: 'absolute', inset: '28%', borderRadius: '50%', border: '3px solid var(--brass-dark)', boxShadow: '0 0 0 3px rgba(227,184,97,.28)' }} />}
                {isStart && <span style={{ position: 'absolute', inset: '40%', borderRadius: '50%', background: 'rgba(47,107,79,.35)' }} />}
                {onTrail && <span style={{ position: 'absolute', inset: '41%', borderRadius: '50%', background: 'rgba(47,107,79,.45)' }} />}
              </div>
            );
          })}
          <span
            ref={ballRef}
            aria-hidden
            data-marble
            style={{ position: 'absolute', left: 0, top: 0, width: `${100 / n}%`, height: `${100 / n}%`, pointerEvents: 'none', zIndex: 2, willChange: 'transform' }}
          >
            <span style={{ position: 'absolute', inset: '10%' }}>
              {/* contact shadow on the board */}
              <span style={{ position: 'absolute', left: '8%', right: '-6%', top: '30%', bottom: '-14%', borderRadius: '50%', background: 'radial-gradient(closest-side, rgba(0,0,0,.45), rgba(0,0,0,0))', filter: 'blur(1px)' }} />
              {/* the sphere: a turning surface under fixed light and shade */}
              <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', overflow: 'hidden', background: '#C9952F' }}>
                <span
                  ref={skinRef}
                  style={{
                    position: 'absolute', left: 0, top: 0, width: '200%', height: '200%', willChange: 'transform',
                    backgroundImage: 'radial-gradient(circle at 25% 25%, #8E5D12 0 9%, transparent 10%), radial-gradient(circle at 75% 70%, #F3D58E 0 7%, transparent 8%), linear-gradient(35deg, transparent 44%, rgba(120,72,10,.55) 45% 52%, transparent 53%)',
                    backgroundSize: '50% 50%',
                  }}
                />
                <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'radial-gradient(circle at 33% 28%, rgba(255,250,235,.95) 0 8%, rgba(255,240,200,.35) 22%, rgba(0,0,0,0) 45%), radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 55%, rgba(60,35,5,.55) 100%)' }} />
              </span>
            </span>
          </span>
        </div>
      </div>
      <div className="spread wrap">
        <span className="small muted" role="status">
          {solved ? 'You reached the ring!' : slide ? 'Rolling…' : note || `Steer the marble to the gold ring · ${moves.length} ${moves.length === 1 ? 'step' : 'steps'}`}
        </span>
        <span className="row wrap">
          {canTilt && tilt !== 'on' && (
            <button className="mini" disabled={disabled || solved || tilt === 'unsupported'} onClick={enableTilt}>
              {tilt === 'denied' ? 'Tilt blocked' : 'Enable tilt'}
            </button>
          )}
          {canTilt && tilt === 'on' && <span className="tag green" style={{ textTransform: 'none', letterSpacing: 0 }}>Tilt on</span>}
          {touch && upright !== 'locked' && (
            <button className="mini" disabled={disabled} title="Uses full screen where the browser requires it" onClick={() => void lockUpright()}>Lock rotation</button>
          )}
          {touch && upright === 'locked' && <span className="tag green" style={{ textTransform: 'none', letterSpacing: 0 }}>Upright</span>}
          <button className="mini" disabled={disabled || (!moves.length && !solved && !slide)} onClick={reset}>Reset</button>
          <button className="mini" disabled={disabled || solved} onClick={() => {
            reset();
            setVariant(X.nextLayout(variant, (v) => JSON.stringify(C.marbleBoard(c, X.layoutKey(seedKey, v)))));
          }}>New layout</button>
        </span>
      </div>
      {canTilt && tilt === 'denied' && <span className="small muted">Motion permission was blocked. Use the arrows instead; the puzzle is the same.</span>}
      {canTilt && tilt === 'unsupported' && <span className="small muted">This device has no motion sensor. Use the arrows instead; the puzzle is the same.</span>}
      {touch && upright === 'manual' && <span className="small muted">This browser can’t lock the screen. Turn on your phone’s rotation lock (Portrait Orientation Lock on iPhone) before playing.</span>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 6, maxWidth: 220, margin: '0 auto' }}>
        <span />
        <button className="mini" aria-label="Roll up" disabled={busy} onClick={() => move('up')} style={{ height: 46, fontSize: 18 }}>↑</button>
        <span />
        <button className="mini" aria-label="Roll left" disabled={busy} onClick={() => move('left')} style={{ height: 46, fontSize: 18 }}>←</button>
        <span className="small muted" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>roll</span>
        <button className="mini" aria-label="Roll right" disabled={busy} onClick={() => move('right')} style={{ height: 46, fontSize: 18 }}>→</button>
        <span />
        <button className="mini" aria-label="Roll down" disabled={busy} onClick={() => move('down')} style={{ height: 46, fontSize: 18 }}>↓</button>
        <span />
      </div>
      <span className="small muted" style={{ textAlign: 'center' }}>
        {canTilt ? 'Keep tilting to roll; tilt another way to steer at a junction. Arrows move one cell.' : 'Use the arrows to steer one cell at a time.'}
      </span>
    </div>
  );
}
