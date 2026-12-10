// The Christmas link mini-games' screens: Cracker Snap, Fairy Light Untangler,
// Sleigh Route, Carol Chimes and Wrapping Paper Fold. Like the other widgets they
// only collect the player's moves; the engine checks the proof (src/shared/xmas.ts).
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type * as C from '../shared/challenges';
import { fx } from '../shared/feedback';
import type { Challenge } from '../shared/types';
import * as X from '../shared/xmas';

type Props = { c: Challenge; seedKey: string; onDone: (p: C.Proof) => void; disabled?: boolean };

/* ---------------- Cracker Snap ---------------- */

export function CrackerSnap({ c, seedKey, onDone, disabled }: Props) {
  const plan = useMemo(() => X.crackerPlan(c, seedKey), [c, seedKey]);
  const [taps, setTaps] = useState<number[]>([]);
  const [running, setRunning] = useState(false);
  const [snapped, setSnapped] = useState(false);
  const [note, setNote] = useState('');
  const startAt = useRef(0);
  const needle = useRef<SVGGElement>(null);
  const busy = disabled || snapped;
  const pull = plan[Math.min(taps.length, plan.length - 1)];

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    const frame = () => {
      const ms = Math.max(0, performance.now() - startAt.current);
      if (needle.current) needle.current.style.transform = `translateX(${(X.crackerNeedle(pull, ms) * 240).toFixed(1)}px)`;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [running, pull]);

  const begin = (delay = 0) => {
    startAt.current = performance.now() + delay;
    setRunning(true);
  };

  const tap = () => {
    if (busy) return;
    if (!running) return begin(300);
    const ms = Math.round(performance.now() - startAt.current);
    if (ms < 0) return; // the needle hasn't set off yet
    if (!X.crackerHit(pull, ms)) {
      fx.fail();
      setNote(taps.length ? 'Missed the gold band. Your earlier pulls still count; try this pull again.' : 'Missed the gold band. Try again.');
      begin(700);
      return;
    }
    const next = [...taps, ms];
    setTaps(next);
    if (next.length < plan.length) {
      fx.creak();
      setNote(`Good pull! ${plan.length - next.length} more.`);
      begin(450);
      return;
    }
    setRunning(false);
    setSnapped(true);
    setNote('');
    fx.snap();
    onDone({ kind: 'cracker', taps: next });
  };

  const stretch = snapped ? 26 : taps.length * 5;
  return (
    <div className="col" style={{ gap: 12 }}>
      <svg viewBox="0 0 300 170" style={{ width: '100%', maxWidth: 360, margin: '0 auto' }} aria-hidden>
        {/* tension bar */}
        <rect x="30" y="14" width="240" height="22" rx="11" fill="#2C3832" />
        <rect x={30 + (pull.center - pull.width / 2) * 240} y="14" width={pull.width * 240} height="22" rx="6" fill="#E3B861" style={{ transition: 'all .3s' }} />
        <g ref={needle} style={{ transform: 'translateX(0px)' }}>
          <rect x="27" y="8" width="6" height="34" rx="3" fill="#C0392B" stroke="#fff" strokeWidth="1.5" />
        </g>
        {/* the cracker: two halves pulled apart */}
        <g transform={`translate(${-stretch} 0)`} style={{ transition: 'transform .25s' }}>
          <path d="M40 92 l14 -10 v40 l-14 -10z" fill="#9E2A20" />
          <rect x="54" y="82" width="34" height="40" fill="#C0392B" />
          <path d="M88 86 l14 6 v20 l-14 6z" fill="#8E2219" />
          <rect x="102" y="88" width="48" height="28" rx="3" fill="#C0392B" />
          <rect x="112" y="88" width="10" height="28" fill="#E3B861" />
        </g>
        <g transform={`translate(${stretch} 0)`} style={{ transition: 'transform .25s' }}>
          <rect x="150" y="88" width="48" height="28" rx="3" fill="#C0392B" />
          <rect x="178" y="88" width="10" height="28" fill="#E3B861" />
          <path d="M212 86 l-14 6 v20 l14 6z" fill="#8E2219" />
          <rect x="212" y="82" width="34" height="40" fill="#C0392B" />
          <path d="M260 92 l-14 -10 v40 l14 -10z" fill="#9E2A20" />
        </g>
        {snapped && (
          <g>
            <text x="150" y="70" textAnchor="middle" style={{ font: '800 28px var(--display)', fill: '#B5832A' }}>SNAP!</text>
            <text x="150" y="150" textAnchor="middle" style={{ font: '22px sans-serif' }}>👑 🎉</text>
          </g>
        )}
      </svg>
      <div className="row" style={{ justifyContent: 'center', gap: 6 }} aria-label={`Pulls made: ${taps.length} of ${plan.length}`}>
        {plan.map((_, i) => (
          <span key={i} style={{ width: 14, height: 14, borderRadius: 7, background: i < taps.length || snapped ? 'var(--green)' : 'var(--line, #DDD)' }} />
        ))}
      </div>
      <button className="btn big" disabled={busy} onClick={tap} style={{ fontWeight: 800, letterSpacing: 1 }}>
        {snapped ? 'Snapped!' : running ? 'PULL!' : 'Start pulling'}
      </button>
      <span className="small muted" role="status" style={{ textAlign: 'center' }}>
        {snapped ? 'Crack! Out falls a paper crown.' : note || `Pull when the red needle is in the gold band. Make ${plan.length} successful pulls.`}
      </span>
    </div>
  );
}

/* ---------------- Fairy Light Untangler ---------------- */

const BULB_COLOURS = ['#E74C3C', '#F1C40F', '#2ECC71', '#3498DB', '#E67E22', '#B370CF', '#FF7FA8'];

export function FairyLights({ c, seedKey, onDone, disabled }: Props) {
  const [variant, setVariant] = useState(0);
  const puzzle = useMemo(() => X.lightsPuzzle(c, X.layoutKey(seedKey, variant)), [c, seedKey, variant]);
  const [pts, setPts] = useState<X.Pt[]>(puzzle.start);
  const [drag, setDrag] = useState<number | null>(null);
  const [solved, setSolved] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const crossed = useMemo(() => X.lightsCrossings(puzzle.edges, pts), [puzzle, pts]);
  const prevCrossed = useRef(crossed.size);
  const busy = disabled || solved;
  const warm = c.palette === 'warm';
  const colour = (i: number) => (warm ? '#FFD98A' : BULB_COLOURS[i % BULB_COLOURS.length]);

  const toSvg = (e: React.PointerEvent): X.Pt => {
    const m = svg.current!.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return [Math.min(96, Math.max(4, p.x)), Math.min(96, Math.max(4, p.y))];
  };
  const check = (next: X.Pt[]) => {
    const rounded = next.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10] as X.Pt);
    const n = X.lightsCrossings(puzzle.edges, rounded).size;
    if (n < prevCrossed.current) fx.twinkle();
    prevCrossed.current = n;
    if (n === 0 && X.lightsValid(puzzle, rounded)) {
      setSolved(true);
      onDone({ kind: 'lights', points: rounded, variant });
    }
  };
  const move = (i: number, p: X.Pt) => setPts((cur) => cur.map((q, k) => (k === i ? p : q)));
  const nudge = (i: number, dx: number, dy: number) => {
    if (busy) return;
    const next = pts.map((q, k) => (k === i ? ([Math.min(96, Math.max(4, q[0] + dx)), Math.min(96, Math.max(4, q[1] + dy))] as X.Pt) : q));
    setPts(next);
    check(next);
  };

  return (
    <div className="col" style={{ gap: 10 }}>
      <svg
        ref={svg}
        viewBox="0 0 100 100"
        style={{ width: '100%', maxWidth: 360, margin: '0 auto', background: 'radial-gradient(circle at 50% 50%, #233A2E, #10201A)', borderRadius: 16, touchAction: 'none', userSelect: 'none' }}
        onPointerMove={(e) => drag !== null && move(drag, toSvg(e))}
        onPointerUp={() => {
          if (drag === null) return;
          fx.clink(false);
          setDrag(null);
          check(pts);
        }}
        onPointerCancel={() => setDrag(null)}
        role="group"
        aria-label={`Fairy lights: ${crossed.size} wire${crossed.size === 1 ? '' : 's'} crossed`}
      >
        <circle cx="50" cy="50" r="44" fill="none" stroke="#2F5A3F" strokeWidth="7" strokeDasharray="2 3" opacity=".6" />
        {puzzle.edges.map(([a, b], i) => {
          const bad = crossed.has(i);
          return (
            <line
              key={i}
              x1={pts[a][0]} y1={pts[a][1]} x2={pts[b][0]} y2={pts[b][1]}
              stroke={bad ? '#7C8A82' : warm ? '#FFE3A3' : colour(a)}
              strokeWidth={bad ? 0.9 : 1.3}
              strokeDasharray={bad ? '2 1.4' : undefined}
              opacity={bad ? 0.75 : 1}
              style={bad ? { animation: 'xmasFlicker .5s steps(2) infinite' } : { filter: 'drop-shadow(0 0 1.4px currentColor)' }}
            />
          );
        })}
        {pts.map(([x, y], i) => (
          <g
            key={i}
            tabIndex={busy ? -1 : 0}
            role="button"
            aria-label={`Bulb ${i + 1}. Arrow keys move it.`}
            onKeyDown={(e) => {
              const d: Record<string, [number, number]> = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] };
              if (d[e.key]) { e.preventDefault(); nudge(i, ...d[e.key]); }
            }}
            onPointerDown={(e) => {
              if (busy) return;
              svg.current?.setPointerCapture(e.pointerId);
              setDrag(i);
              fx.clink(true);
            }}
            style={{ cursor: busy ? 'default' : 'grab', outline: 'none' }}
          >
            <circle cx={x} cy={y} r="6" fill="transparent" />
            <circle cx={x} cy={y} r={drag === i ? 4.4 : 3.6} fill={colour(i)} stroke="#fff" strokeWidth=".5" style={{ filter: solved || drag === i ? `drop-shadow(0 0 3px ${colour(i)})` : undefined }} />
            <rect x={x - 1.2} y={y - 5.2} width="2.4" height="1.8" rx=".4" fill="#C9C2B2" />
          </g>
        ))}
      </svg>
      <span className="small" role="status" style={{ textAlign: 'center', color: crossed.size ? undefined : 'var(--green)', fontWeight: crossed.size ? undefined : 600 }}>
        {solved ? 'All the lights are glowing!' : crossed.size ? `${crossed.size} wire${crossed.size === 1 ? ' is' : 's are'} still tangled. Drag the bulbs apart.` : 'Untangled!'}
      </span>
      <div className="row wrap" style={{ justifyContent: 'center' }}>
        <button className="mini" disabled={busy} onClick={() => { setPts(puzzle.start); prevCrossed.current = X.lightsCrossings(puzzle.edges, puzzle.start).size; }}>Start again</button>
        <button className="mini" disabled={busy} onClick={() => {
          let next = variant;
          let fresh: X.LightsPuzzle;
          do {
            next = (next + 1) % (X.MAX_LAYOUT_VARIANT + 1);
            fresh = X.lightsPuzzle(c, X.layoutKey(seedKey, next));
          } while (next !== variant && JSON.stringify([fresh.edges, fresh.start]) === JSON.stringify([puzzle.edges, puzzle.start]));
          setVariant(next);
          setPts(fresh.start);
          setDrag(null);
          prevCrossed.current = X.lightsCrossings(fresh.edges, fresh.start).size;
        }}>New layout</button>
      </div>
    </div>
  );
}

/* ---------------- Sleigh Route ---------------- */

export function SleighRoute({ c, seedKey, onDone, disabled }: Props) {
  const [variant, setVariant] = useState(0);
  const board = useMemo(() => X.sleighBoard(c, X.layoutKey(seedKey, variant)), [c, seedKey, variant]);
  const [path, setPath] = useState<number[]>([board.start]);
  const [note, setNote] = useState('');
  const [solved, setSolved] = useState(false);
  const dragging = useRef(false);
  const blocked = useMemo(() => new Set(board.blocked), [board]);
  const n = board.n;
  const open = n * n - board.blocked.length;
  const busy = disabled || solved;

  const visit = (cell: number) => {
    if (busy || blocked.has(cell)) return;
    const at = path.indexOf(cell);
    if (at >= 0) {
      // Fly back to a roof already on the route.
      if (at < path.length - 1) {
        setPath(path.slice(0, at + 1));
        setNote('');
        fx.tick();
      }
      return;
    }
    const last = path[path.length - 1];
    if (!X.sleighNeighbours(last, n).includes(cell)) {
      setNote('One roof at a time: up, down, left or right of the sleigh.');
      return;
    }
    const next = [...path, cell];
    setPath(next);
    fx.jingle();
    if (next.length < open) return setNote('');
    const problem = X.sleighProblem(board, next);
    if (problem) {
      fx.fail();
      setNote(problem);
      return;
    }
    setSolved(true);
    setNote('');
    onDone({ kind: 'sleigh', path: next, variant });
  };

  const cellAt = (e: React.PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-cell]');
    return el ? Number(el.getAttribute('data-cell')) : null;
  };
  const centre = (cell: number) => [((cell % n) + 0.5) * (100 / n), (Math.floor(cell / n) + 0.5) * (100 / n)];
  const last = path[path.length - 1];

  return (
    <div className="col" style={{ gap: 10 }}>
      <div
        style={{ position: 'relative', width: '100%', maxWidth: 360, margin: '0 auto', aspectRatio: '1', touchAction: 'none', userSelect: 'none' }}
        onPointerDown={(e) => {
          dragging.current = true;
          const cell = cellAt(e);
          if (cell !== null) visit(cell);
        }}
        onPointerMove={(e) => {
          if (!dragging.current) return;
          const cell = cellAt(e);
          if (cell !== null && cell !== last && X.sleighNeighbours(last, n).includes(cell) && !path.includes(cell)) visit(cell);
        }}
        onPointerUp={() => { dragging.current = false; }}
        onPointerLeave={() => { dragging.current = false; }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${n}, 1fr)`, gap: 4, width: '100%', height: '100%', background: '#2B3F57', padding: 6, borderRadius: 14 }}>
          {Array.from({ length: n * n }, (_, cell) => {
            const tree = blocked.has(cell);
            const on = path.includes(cell);
            const here = cell === last;
            return (
              <button
                key={cell}
                data-cell={cell}
                disabled={busy || tree}
                aria-label={tree ? 'Snowy tree' : `${cell === board.start ? 'Gate' : cell === board.end ? 'Chimney' : 'Roof'}, row ${Math.floor(cell / n) + 1}, column ${(cell % n) + 1}${on ? ', delivered' : ''}`}
                onClick={(e) => { if (e.detail === 0) visit(cell); }}
                style={{ border: 0, borderRadius: 8, padding: 0, fontSize: `${Math.round(26 - n * 2)}px`, background: tree ? '#1D3B2A' : on ? '#F4E8CF' : '#DDE8F2', boxShadow: here ? '0 0 0 3px #E3B861 inset' : 'inset 0 -6px 0 rgba(255,255,255,.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: busy || tree ? 'default' : 'pointer' }}
              >
                <span aria-hidden>{tree ? '🎄' : here ? '🛷' : cell === board.end ? '🏠' : on ? '🎁' : cell === board.start ? '🚪' : ''}</span>
              </button>
            );
          })}
        </div>
        <svg viewBox="0 0 100 100" style={{ position: 'absolute', inset: 6, width: 'calc(100% - 12px)', height: 'calc(100% - 12px)', pointerEvents: 'none' }} aria-hidden>
          <polyline points={path.map((p) => centre(p).join(',')).join(' ')} fill="none" stroke="#C0392B" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="3 2" opacity=".8" />
        </svg>
      </div>
      <div className="spread wrap">
        <span className="small" role="status">{solved ? 'Every present delivered!' : note || `${path.length - 1} of ${open - 1} roofs · finish on the chimney 🏠`}</span>
        <span className="row wrap">
          <button className="mini" disabled={busy || path.length < 2} onClick={() => { setPath(path.slice(0, -1)); setNote(''); }}>Undo</button>
          <button className="mini" disabled={busy || path.length < 2} onClick={() => { setPath([board.start]); setNote(''); }}>Start again</button>
          <button className="mini" disabled={busy} onClick={() => {
            let next = variant;
            let fresh: X.SleighBoard;
            do {
              next = (next + 1) % (X.MAX_LAYOUT_VARIANT + 1);
              fresh = X.sleighBoard(c, X.layoutKey(seedKey, next));
            } while (next !== variant && fresh.end === board.end && JSON.stringify(fresh.blocked) === JSON.stringify(board.blocked));
            setVariant(next);
            setPath([fresh.start]);
            setNote('');
            dragging.current = false;
          }}>New layout</button>
        </span>
      </div>
    </div>
  );
}

/* ---------------- Carol Chimes ---------------- */

/** A crotchet's length when the bells play the tune: about 115 beats a minute. */
const BEAT_MS = 520;

export function CarolChimes({ c, seedKey, onDone, disabled }: Props) {
  const tune = useMemo(() => X.chimesTune(c, seedKey), [c, seedKey]);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'input' | 'done'>('ready');
  const [rung, setRung] = useState<number | null>(null);
  const [input, setInput] = useState<number[]>([]);
  const [note, setNote] = useState('');
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const ring = (b: number, quiet = false) => {
    fx.bell(X.BELL_HZ[b], quiet);
    setRung(b);
    timers.current.push(window.setTimeout(() => setRung((r) => (r === b ? null : r)), 300));
  };

  const play = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setPhase('playing');
    setInput([]);
    // In the carol's rhythm: each note waits for the one before it to finish.
    const beats = X.chimesBeats(c);
    let at = 400;
    tune.forEach((b, i) => {
      const when = at;
      timers.current.push(window.setTimeout(() => ring(b, true), when));
      at += (beats[i] ?? 1) * BEAT_MS;
    });
    timers.current.push(window.setTimeout(() => setPhase('input'), at));
  };

  const tap = (b: number) => {
    if (disabled || phase !== 'input') return;
    ring(b);
    const next = [...input, b];
    if (tune[next.length - 1] !== b) {
      fx.fail();
      setInput([]);
      setNote('That bell was out of tune. Listen again, or start ringing from the first note.');
      return;
    }
    setInput(next);
    setNote('');
    if (next.length === tune.length) {
      setPhase('done');
      onDone({ kind: 'chimes', notes: next });
    }
  };

  return (
    <div className="col" style={{ gap: 10 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 8, background: '#3B2A1E', borderRadius: 14, padding: 10 }}>
        {X.BELL_HZ.map((_, b) => (
          <button
            key={b}
            aria-label={`Bell ${X.BELL_NOTES[b]}`}
            disabled={disabled || phase !== 'input'}
            onClick={() => tap(b)}
            style={{ border: 0, background: 'transparent', padding: '4px 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, opacity: 1 }}
          >
            <svg viewBox="0 0 40 52" style={{ width: '100%', maxWidth: 64, transformOrigin: '50% 10%', transform: rung === b ? 'rotate(-14deg)' : 'none', transition: 'transform .12s' }} aria-hidden>
              <rect x="17" y="0" width="6" height="12" rx="2" fill="#6B3E1F" />
              <path d={`M20 10 C${10 - b * 0.3} 12 ${8 - b * 0.4} 26 ${5 - b * 0.4} 42 h${30 + b * 0.8} C${32 + b * 0.4} 26 ${30 + b * 0.3} 12 20 10z`} fill={rung === b ? '#FFE08A' : '#E3B861'} stroke="#8C5C12" strokeWidth="1.2" />
              <circle cx="20" cy="45" r="3.4" fill="#8C5C12" />
            </svg>
            <span style={{ color: '#F4E8CF', font: '600 13px var(--display)' }}>{X.BELL_NOTES[b]}</span>
          </button>
        ))}
      </div>
      <div className="row" style={{ justifyContent: 'center', gap: 5 }} aria-label={`${input.length} of ${tune.length} notes rung`}>
        {tune.map((_, i) => (
          <span key={i} style={{ width: 12, height: 12, borderRadius: 6, background: i < input.length || phase === 'done' ? 'var(--brass)' : 'var(--line, #DDD)' }} />
        ))}
      </div>
      <div className="spread wrap">
        <span className="small muted" role="status">
          {phase === 'ready' ? `${tune.length} notes of ${X.chimesMelodyName(c)}` : phase === 'playing' ? 'Listen…' : phase === 'input' ? note || `Your turn: ${input.length} of ${tune.length}` : 'Beautifully rung!'}
        </span>
        {phase === 'ready' && <button className="primary-sm" disabled={disabled} onClick={play}>Listen</button>}
        {phase === 'input' && <button className="mini" onClick={play}>Listen again</button>}
      </div>
    </div>
  );
}

/* ---------------- Wrapping Paper Fold ---------------- */

const FLAP_TINTS = ['#C0392B', '#2E8B57', '#D4A017', '#2F6FA3', '#8E44AD', '#7F8C8D'];

function PaperPattern({ id, pattern }: { id: string; pattern: Challenge['pattern'] }) {
  if (pattern === 'tartan') {
    return (
      <pattern id={id} width="12" height="12" patternUnits="userSpaceOnUse">
        <rect width="12" height="12" fill="#7B1E1E" />
        <rect y="4" width="12" height="4" fill="#1F4D35" opacity=".8" />
        <rect x="4" width="4" height="12" fill="#1F4D35" opacity=".6" />
        <rect y="5.5" width="12" height=".8" fill="#E3B861" />
        <rect x="5.5" width=".8" height="12" fill="#E3B861" opacity=".8" />
      </pattern>
    );
  }
  if (pattern === 'holly') {
    return (
      <pattern id={id} width="14" height="14" patternUnits="userSpaceOnUse">
        <rect width="14" height="14" fill="#F4EFE2" />
        <path d="M3 7 q2 -3 4 0 q2 -3 4 0 q-2 3 -4 0 q-2 3 -4 0z" fill="#2E7D4F" />
        <circle cx="7" cy="7" r="1.1" fill="#C0392B" />
      </pattern>
    );
  }
  return (
    <pattern id={id} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="8" height="8" fill="#FFF8F0" />
      <rect width="4" height="8" fill="#D9342B" />
    </pattern>
  );
}

/** One flap, unfolded (outside its side) or folded over the square. */
function flapShape(f: X.WrapFlap, folded: boolean): { x: number; y: number; w: number; h: number } {
  const [x0, y0, x1, y1] = X.wrapRect(f);
  if (folded) return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  switch (f.side) {
    case 'left':
      return { x: -f.depth, y: y0, w: f.depth, h: y1 - y0 };
    case 'right':
      return { x: 100, y: y0, w: f.depth, h: y1 - y0 };
    case 'top':
      return { x: x0, y: -f.depth, w: x1 - x0, h: f.depth };
    case 'bottom':
      return { x: x0, y: 100, w: x1 - x0, h: f.depth };
  }
}

/** Where a flap's symbol goes: the middle of an unfolded flap, or near the hinge of a folded one (seldom covered). */
function labelAt(f: X.WrapFlap, folded: boolean): [number, number] {
  const s = flapShape(f, folded);
  if (!folded) return [s.x + s.w / 2, s.y + s.h / 2];
  const inset = 9;
  switch (f.side) {
    case 'left':
      return [inset, s.y + s.h / 2];
    case 'right':
      return [100 - inset, s.y + s.h / 2];
    case 'top':
      return [s.x + s.w / 2, inset];
    case 'bottom':
      return [s.x + s.w / 2, 100 - inset];
  }
}

function FlapLabel({ f, i, folded, size }: { f: X.WrapFlap; i: number; folded: boolean; size: number }) {
  const [x, y] = labelAt(f, folded);
  return (
    <g pointerEvents="none">
      <circle cx={x} cy={y} r={size} fill="#fff" stroke={FLAP_TINTS[i]} strokeWidth={size / 5} />
      <text x={x} y={y + size * 0.08} textAnchor="middle" dominantBaseline="middle" style={{ font: `700 ${size * 1.25}px sans-serif`, fill: FLAP_TINTS[i] }}>{X.WRAP_SYMBOLS[i]}</text>
    </g>
  );
}

function Flap({ f, i, folded, patternId, onClick, label, small }: { f: X.WrapFlap; i: number; folded: boolean; patternId: string; onClick?: () => void; label?: string; small?: boolean }) {
  const s = flapShape(f, folded);
  const horizontal = f.side === 'left' || f.side === 'right';
  const cx = s.x + s.w / 2;
  const cy = s.y + s.h / 2;
  return (
    <g onClick={onClick} role={onClick ? 'button' : undefined} aria-label={label} tabIndex={onClick ? 0 : undefined} onKeyDown={(e) => onClick && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onClick())} style={{ cursor: onClick ? 'pointer' : 'default', outline: 'none' }}>
      <rect x={s.x} y={s.y} width={s.w} height={s.h} rx="1.5" fill={`url(#${patternId})`} stroke="#2C3832" strokeWidth={small ? 0.8 : 0.6} />
      <rect x={s.x} y={s.y} width={s.w} height={s.h} rx="1.5" fill={FLAP_TINTS[i]} opacity={folded ? 0.55 : 0.35} />
      {/* ribbon along the flap */}
      {horizontal ? <rect x={s.x} y={cy - (small ? 2.4 : 1.6)} width={s.w} height={small ? 4.8 : 3.2} fill="#E3B861" /> : <rect x={cx - (small ? 2.4 : 1.6)} y={s.y} width={small ? 4.8 : 3.2} height={s.h} fill="#E3B861" />}
    </g>
  );
}

export function WrappingFold({ c, seedKey, onDone, disabled }: Props) {
  const [variant, setVariant] = useState(0);
  const plan = useMemo(() => X.wrapPlan(c, X.layoutKey(seedKey, variant)), [c, seedKey, variant]);
  const [order, setOrder] = useState<number[]>([]);
  const [note, setNote] = useState('');
  const [solved, setSolved] = useState(false);
  const uid = useId().replace(/:/g, '');
  const pat = `wrap-${uid}`;
  const busy = disabled || solved;
  const n = plan.flaps.length;
  const reach = Math.max(...plan.flaps.map((f) => f.depth));

  const tapFlap = (i: number) => {
    if (busy) return;
    if (order.includes(i)) {
      // Only the flap on top can be lifted again.
      if (order[order.length - 1] === i) {
        setOrder(order.slice(0, -1));
        setNote('');
        fx.fold();
      } else setNote(`The ${X.WRAP_NAMES[i]} flap is under another one. Unfold the top flap first.`);
      return;
    }
    const next = [...order, i];
    setOrder(next);
    fx.fold();
    if (next.length < n) return setNote('');
    const wrong = X.wrapWrongPair(plan, next);
    if (wrong) {
      fx.fail();
      const [up, low] = wrong;
      setNote(`The ribbon doesn’t line up: the ${X.WRAP_NAMES[up]} ${X.WRAP_SYMBOLS[up]} flap should lie over the ${X.WRAP_NAMES[low]} ${X.WRAP_SYMBOLS[low]} flap. Unfold and try again.`);
      return;
    }
    setSolved(true);
    setNote('');
    onDone({ kind: 'wrapping', order: next, variant });
  };

  const unfolded = plan.flaps.map((_, i) => i).filter((i) => !order.includes(i));
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="row wrap" style={{ gap: 12, alignItems: 'flex-start', justifyContent: 'center' }}>
        <svg viewBox={`${-reach - 4} ${-reach - 4} ${100 + 2 * reach + 8} ${100 + 2 * reach + 8}`} style={{ flex: '1 1 240px', maxWidth: 340, touchAction: 'manipulation' }} role="group" aria-label="The parcel and its flaps">
          <defs><PaperPattern id={pat} pattern={c.pattern} /></defs>
          <rect x="0" y="0" width="100" height="100" fill={`url(#${pat})`} stroke="#2C3832" strokeWidth=".8" />
          <rect x="0" y="0" width="100" height="100" fill="#fff" opacity=".25" />
          {unfolded.map((i) => <Flap key={i} f={plan.flaps[i]} i={i} folded={false} patternId={pat} onClick={() => tapFlap(i)} label={`Fold the ${X.WRAP_NAMES[i]} flap`} />)}
          {order.map((i) => <Flap key={i} f={plan.flaps[i]} i={i} folded patternId={pat} onClick={() => tapFlap(i)} label={`${X.WRAP_NAMES[i]} flap, folded${order[order.length - 1] === i ? '. Tap to unfold' : ''}`} />)}
          {plan.flaps.map((f, i) => <FlapLabel key={i} f={f} i={i} folded={order.includes(i)} size={9} />)}
          {solved && <text x="50" y="54" textAnchor="middle" style={{ font: '30px sans-serif' }}>🎀</text>}
        </svg>
        <figure className="col" style={{ margin: 0, gap: 4, flex: '0 0 150px', alignItems: 'center' }}>
          <svg viewBox="-3 -3 106 106" style={{ width: 150, background: '#fff', borderRadius: 8, boxShadow: '0 1px 4px rgba(0,0,0,.15)' }} aria-label={`The finished parcel, bottom flap first: ${plan.stack.map((i) => X.WRAP_NAMES[i]).join(', ')}`}>
            <defs><PaperPattern id={`${pat}-t`} pattern={c.pattern} /></defs>
            <rect x="0" y="0" width="100" height="100" fill={`url(#${pat}-t)`} />
            {plan.stack.map((i) => <Flap key={i} f={plan.flaps[i]} i={i} folded patternId={`${pat}-t`} small />)}
            {plan.flaps.map((f, i) => <FlapLabel key={i} f={f} i={i} folded size={7.5} />)}
          </svg>
          <figcaption className="small muted" style={{ textAlign: 'center' }}>The finished parcel</figcaption>
        </figure>
      </div>
      <div className="spread wrap">
        <span className="small" role="status">{solved ? 'Wrapped, with a bow on top!' : note || `${order.length} of ${n} flaps folded. A flap folded later lies on top.`}</span>
        <span className="row wrap" style={{ gap: 6 }}>
          <button className="mini" disabled={busy || !order.length} onClick={() => { setOrder([]); setNote(''); }}>Unfold all</button>
          <button className="mini" disabled={busy} onClick={() => {
            setVariant(X.nextLayout(variant, (v) => JSON.stringify(X.wrapPlan(c, X.layoutKey(seedKey, v)))));
            setOrder([]);
            setNote('');
          }}>New layout</button>
        </span>
      </div>
    </div>
  );
}
