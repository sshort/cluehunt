// The Christmas set: Cracker Snap, Fairy Light Untangler, Sleigh Route, Carol Chimes and Wrapping Paper Fold.
import { useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, Path, Pattern, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { X, type Challenge } from '../shared';
import { fx } from '../sound';
import { Button, Row, Small } from '../ui';
import { BRASS, BRASS_DARK, Dots, Drag, Foot, INK, k, SLATE, Touch, useFrames, useLayouts, useTimers, useWidth, wrong, type GameProps } from './kit';

/* ---------- Cracker Snap ---------- */

const RED = '#C0392B';

export function CrackerSnap({ challenge, seedKey, onDone }: GameProps) {
  const plan = useMemo(() => X.crackerPlan(challenge, seedKey), [challenge, seedKey]);
  const [taps, setTaps] = useState<number[]>([]);
  const [running, setRunning] = useState(false);
  const [needle, setNeedle] = useState(0);
  const [note, setNote] = useState('');
  const from = useRef(0);
  const done = taps.length === plan.length;
  const pull = plan[Math.min(taps.length, plan.length - 1)];
  useFrames(running, () => setNeedle(X.crackerNeedle(pull, Math.max(0, performance.now() - from.current))));
  const begin = (wait: number) => { from.current = performance.now() + wait; setNeedle(0); setRunning(true); };
  const tug = () => {
    if (done) return;
    if (!running) return begin(300);
    const ms = Math.round(performance.now() - from.current);
    if (ms < 0) return; // the needle hasn't set off yet
    if (!X.crackerHit(pull, ms)) {
      begin(700);
      return wrong(setNote, taps.length ? 'Missed the gold band. Your earlier pulls still count: try this one again.' : 'Missed the gold band. Try again.');
    }
    const next = [...taps, ms];
    setTaps(next);
    if (next.length < plan.length) {
      fx('toggle');
      setNote(`Good pull! ${plan.length - next.length} more.`);
      return begin(450);
    }
    setRunning(false);
    setNote('');
    fx('snap');
    onDone({ kind: 'cracker', taps: next });
  };
  const apart = done ? 26 : taps.length * 5;
  return (
    <View style={k.game}>
      <View style={{ width: '100%', maxWidth: 360, aspectRatio: 300 / 170, alignSelf: 'center' }}>
        <Svg width="100%" height="100%" viewBox="0 0 300 170">
          <Rect x={30} y={14} width={240} height={24} rx={12} fill={SLATE} />
          <Rect x={30 + (pull.center - pull.width / 2) * 240} y={14} width={pull.width * 240} height={24} rx={6} fill={BRASS} />
          <Rect x={27 + needle * 240} y={6} width={7} height={40} rx={3} fill={RED} stroke="#fff" strokeWidth={1.5} />
          <G x={-apart}>
            <Path d="M40 92 l14 -10 v40 l-14 -10z" fill="#9E2A20" /><Rect x={54} y={82} width={34} height={40} fill={RED} /><Path d="M88 86 l14 6 v20 l-14 6z" fill="#8E2219" />
            <Rect x={102} y={88} width={48} height={28} rx={3} fill={RED} /><Rect x={112} y={88} width={10} height={28} fill={BRASS} />
          </G>
          <G x={apart}>
            <Rect x={150} y={88} width={48} height={28} rx={3} fill={RED} /><Rect x={178} y={88} width={10} height={28} fill={BRASS} />
            <Path d="M212 86 l-14 6 v20 l14 6z" fill="#8E2219" /><Rect x={212} y={82} width={34} height={40} fill={RED} /><Path d="M260 92 l-14 -10 v40 l14 -10z" fill="#9E2A20" />
          </G>
          {done && <SvgText x={150} y={72} textAnchor="middle" fontSize={28} fontWeight="800" fill="#B5832A">SNAP!</SvgText>}
          {done && <SvgText x={150} y={156} textAnchor="middle" fontSize={22}>👑 🎉</SvgText>}
        </Svg>
      </View>
      <Dots done={taps.length} of={plan.length} label="Pulls made" />
      {/* Counts from the touch, not the lift: the needle has moved on by then. */}
      <Touch label={done ? 'Snapped' : running ? 'Pull' : 'Start pulling'} disabled={done} onTouch={tug} style={[k.middle, { minHeight: 64, borderRadius: 14, backgroundColor: RED, opacity: done ? 0.5 : 1 }]}>
        <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800', letterSpacing: 1 }}>{done ? 'Snapped!' : running ? 'PULL!' : 'Start pulling'}</Text>
      </Touch>
      <Foot>{done ? 'Crack! Out falls a paper crown.' : note || `Pull when the red needle is in the gold band. ${plan.length} good pulls snap it.`}</Foot>
    </View>
  );
}

/* ---------- Fairy Light Untangler ---------- */

const BULBS = ['#E74C3C', '#F1C40F', '#2ECC71', '#3498DB', '#E67E22', '#B370CF', '#FF7FA8'];
const inside = (v: number) => Math.min(96, Math.max(4, v));

export function FairyLights(props: GameProps) {
  const { challenge, onDone } = props;
  const { key, variant, another } = useLayouts(props, (c, seed) => { const p = X.lightsPuzzle(c, seed); return [p.edges, p.start]; });
  const puzzle = useMemo(() => X.lightsPuzzle(challenge, key), [challenge, key]);
  // Kept with its layout, so a new one starts from its own places.
  const [moved, setMoved] = useState<{ key: string; pts: X.Pt[] } | null>(null);
  const pts = moved?.key === key ? moved.pts : puzzle.start;
  const [held, setHeld] = useState<number | null>(null);
  const [solved, setSolved] = useState(false);
  const [width, onLayout] = useWidth();
  const latest = useRef(pts);
  latest.current = pts;
  const grip = useRef<{ bulb: number; dx: number; dy: number } | null>(null);
  const crossed = useMemo(() => X.lightsCrossings(puzzle.edges, pts), [puzzle, pts]);
  const was = useRef(crossed.size);
  const warm = challenge.palette === 'warm';
  const colour = (i: number) => (warm ? '#FFD98A' : BULBS[i % BULBS.length]);

  const place = (i: number, x: number, y: number) => {
    latest.current = latest.current.map((p, j) => (j === i ? [inside(x), inside(y)] : p));
    setMoved({ key, pts: latest.current });
  };
  const check = () => {
    const at = latest.current.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10] as X.Pt);
    const n = X.lightsCrossings(puzzle.edges, at).size;
    fx(n < was.current ? 'twinkle' : 'tick');
    was.current = n;
    if (!X.lightsValid(puzzle, at)) return;
    setSolved(true);
    onDone({ kind: 'lights', points: at, variant });
  };
  return (
    <View style={k.game}>
      <View onLayout={onLayout}>
        {width > 0 && (
          <Drag disabled={solved} testID="Fairy lights" style={{ width, height: width, alignSelf: 'center', borderRadius: 16, backgroundColor: '#172B21', overflow: 'hidden' }}
            onDown={(px, py) => {
              // The nearest bulb to the finger, which covers it: it moves by as much as the finger does.
              const x = (px / width) * 100, y = (py / width) * 100;
              const gaps = latest.current.map((p) => Math.hypot(p[0] - x, p[1] - y));
              const bulb = gaps.indexOf(Math.min(...gaps));
              if (gaps[bulb] > 11) return;
              grip.current = { bulb, dx: latest.current[bulb][0] - x, dy: latest.current[bulb][1] - y };
              setHeld(bulb);
              fx('tick');
            }}
            onMove={(px, py) => { const g = grip.current; if (g) place(g.bulb, (px / width) * 100 + g.dx, (py / width) * 100 + g.dy); }}
            onUp={() => { if (!grip.current) return; grip.current = null; setHeld(null); check(); }}>
            <Svg pointerEvents="none" width={width} height={width} viewBox="0 0 100 100" style={k.fill}>
              <Circle cx={50} cy={50} r={44} fill="none" stroke="#2F5A3F" strokeWidth={7} strokeDasharray={[2, 3]} opacity={0.5} />
              {puzzle.edges.map(([a, b], i) => <Line key={i} x1={pts[a][0]} y1={pts[a][1]} x2={pts[b][0]} y2={pts[b][1]} stroke={crossed.has(i) ? '#8C9A92' : warm ? '#FFE3A3' : colour(a)} strokeWidth={crossed.has(i) ? 0.9 : 1.5} strokeDasharray={crossed.has(i) ? [2, 1.4] : undefined} />)}
            </Svg>
            {pts.map(([x, y], i) => {
              const r = width * (held === i ? 0.05 : 0.038);
              return (
                <View key={i} accessible accessibilityRole="adjustable" accessibilityLabel={`Bulb ${i + 1}`} accessibilityActions={['left', 'right', 'up', 'down'].map((name) => ({ name, label: `Move ${name}` }))}
                  onAccessibilityAction={(e) => { const by = ({ left: [-6, 0], right: [6, 0], up: [0, -6], down: [0, 6] } as Record<string, number[]>)[e.nativeEvent.actionName]; if (by && !solved) { place(i, x + by[0], y + by[1]); check(); } }}
                  style={{ position: 'absolute', left: (x / 100) * width - r, top: (y / 100) * width - r, width: r * 2, height: r * 2, borderRadius: r, backgroundColor: colour(i), borderWidth: 2, borderColor: '#fff', shadowColor: colour(i), shadowOpacity: solved || held === i ? 1 : 0, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } }} />
              );
            })}
          </Drag>
        )}
      </View>
      <Foot buttons={[['Start again', () => { setMoved(null); was.current = X.lightsCrossings(puzzle.edges, puzzle.start).size; }, solved || !moved], ['New layout', another, solved]]}>
        {solved ? 'All the lights are glowing!' : crossed.size ? `${crossed.size} ${crossed.size === 1 ? 'wire is' : 'wires are'} still tangled. Drag the bulbs apart.` : 'Untangled! Give the bulbs a little more room.'}
      </Foot>
    </View>
  );
}

/* ---------- Sleigh Route ---------- */

export function SleighRoute(props: GameProps) {
  const { challenge, onDone } = props;
  const { key, variant, another } = useLayouts(props, (c, seed) => { const b = X.sleighBoard(c, seed); return [b.end, b.blocked]; });
  const board = useMemo(() => X.sleighBoard(challenge, key), [challenge, key]);
  const { n } = board;
  const roofs = n * n - board.blocked.length;
  const [flown, setFlown] = useState<{ key: string; path: number[] } | null>(null);
  const path = flown?.key === key ? flown.path : [board.start];
  const latest = useRef(path);
  latest.current = path;
  const [note, setNote] = useState('');
  const [solved, setSolved] = useState(false);
  const [width, onLayout] = useWidth();
  const cell = (width - 12) / n;
  const fly = (to: number[]) => { latest.current = to; setFlown({ key, path: to }); };

  const visit = (at: number, dragging = false) => {
    const route = latest.current;
    const last = route[route.length - 1];
    if (solved || at === last || board.blocked.includes(at)) return;
    const back = route.indexOf(at);
    if (back >= 0) {
      // Dragging back over the last roof undoes it; tapping any earlier one flies back to it.
      if (dragging && back !== route.length - 2) return;
      fly(route.slice(0, back + 1));
      setNote('');
      fx('tick');
      return;
    }
    if (!X.sleighNeighbours(last, n).includes(at)) {
      if (!dragging) setNote('One roof at a time: up, down, left or right of the sleigh.');
      return;
    }
    const next = [...route, at];
    fly(next);
    fx('jingle');
    setNote('');
    if (next.length < roofs) return;
    const problem = X.sleighProblem(board, next);
    if (problem) return wrong(setNote, problem);
    setSolved(true);
    onDone({ kind: 'sleigh', path: next, variant });
  };
  const at = (x: number, y: number) => {
    const col = Math.floor((x - 6) / cell), row = Math.floor((y - 6) / cell);
    return col < 0 || row < 0 || col >= n || row >= n ? null : row * n + col;
  };
  const here = path[path.length - 1];
  return (
    <View style={k.game}>
      <View onLayout={onLayout}>
        {width > 0 && (
          <Drag disabled={solved} testID="Roofs" style={{ width, height: width, alignSelf: 'center', borderRadius: 14, backgroundColor: '#2B3F57', padding: 6 }}
            onDown={(x, y) => { const c = at(x, y); if (c !== null) visit(c); }} onMove={(x, y) => { const c = at(x, y); if (c !== null) visit(c, true); }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {Array.from({ length: n * n }, (_, i) => {
                const tree = board.blocked.includes(i);
                const on = path.includes(i);
                return (
                  <View key={i} style={{ width: cell - 0.01, height: cell, padding: 2 }} accessible accessibilityRole={tree ? 'image' : 'button'} accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={() => visit(i)}
                    accessibilityLabel={`${tree ? 'Snowy tree' : i === here ? 'Sleigh' : i === board.end ? 'Chimney' : on ? 'Delivered roof' : 'Roof'}, row ${Math.floor(i / n) + 1}, column ${(i % n) + 1}`}>
                    <View style={[k.middle, { flex: 1, borderRadius: 8, backgroundColor: tree ? '#1D3B2A' : on ? '#F4E8CF' : '#DDE8F2', borderWidth: i === here ? 4 : 0, borderColor: BRASS }]}>
                      <Text allowFontScaling={false} style={{ fontSize: cell * 0.44 }}>{tree ? '🎄' : i === here ? '🛷' : i === board.end ? '🏠' : on ? '🎁' : ''}</Text>
                    </View>
                  </View>
                );
              })}
            </View>
            <Svg pointerEvents="none" width={width} height={width} style={k.fill}>
              <Polyline points={path.map((p) => `${6 + ((p % n) + 0.5) * cell},${6 + (Math.floor(p / n) + 0.5) * cell}`).join(' ')} fill="none" stroke={RED} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" opacity={0.55} />
            </Svg>
          </Drag>
        )}
      </View>
      <Foot buttons={[['Undo', () => { fly(path.slice(0, -1)); setNote(''); }, solved || path.length < 2], ['Start again', () => { fly([board.start]); setNote(''); }, solved || path.length < 2], ['New layout', () => { another(); setNote(''); }, solved]]}>
        {solved ? 'Every present delivered!' : note || `${path.length - 1} of ${roofs - 1} roofs. Drag the sleigh, or tap the next roof. Finish on the chimney 🏠`}
      </Foot>
    </View>
  );
}

/* ---------- Carol Chimes ---------- */

const BEAT_MS = 520;
type Bell = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export function CarolChimes({ challenge, seedKey, onDone }: GameProps) {
  const tune = useMemo(() => X.chimesTune(challenge, seedKey), [challenge, seedKey]);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'input' | 'done'>('ready');
  const [rung, setRung] = useState<{ bell: number; n: number } | null>(null);
  const [input, setInput] = useState<number[]>([]);
  const [note, setNote] = useState('');
  const { later, stop } = useTimers();
  const count = useRef(0);
  const ring = (b: number, quiet = false) => {
    const n = ++count.current;
    fx(`bell${b as Bell}`, quiet);
    setRung({ bell: b, n });
    later(() => setRung((r) => (r?.n === n ? null : r)), 260);
  };
  const play = () => {
    stop();
    setRung(null);
    setPhase('playing');
    setInput([]);
    setNote('');
    const beats = X.chimesBeats(challenge);
    let at = 400;
    tune.forEach((b, i) => { later(() => ring(b, true), at); at += (beats[i] ?? 1) * BEAT_MS; });
    later(() => setPhase('input'), at);
  };
  const tap = (b: number) => {
    ring(b);
    if (tune[input.length] !== b) {
      setInput([]);
      return wrong(setNote, 'That bell was out of tune. Listen again, or ring from the first note.');
    }
    const next = [...input, b];
    setInput(next);
    setNote('');
    if (next.length < tune.length) return;
    setPhase('done');
    onDone({ kind: 'chimes', notes: next });
  };
  return (
    <View style={k.game}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', backgroundColor: '#3B2A1E', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 6 }}>
        {X.BELL_NOTES.map((name, b) => {
          const on = rung?.bell === b;
          return (
            <Touch key={b} label={`Bell ${name}`} disabled={phase !== 'input'} onTouch={() => tap(b)} style={{ width: '25%', alignItems: 'center', paddingVertical: 4 }}>
              <View style={{ transform: [{ rotate: on ? '-14deg' : '0deg' }] }}>
                <Svg width={56} height={72} viewBox="0 0 40 52">
                  <Rect x={17} y={0} width={6} height={12} rx={2} fill="#8A5A34" />
                  <Path d={`M20 10 C${10 - b * 0.3} 12 ${8 - b * 0.4} 26 ${5 - b * 0.4} 42 h${30 + b * 0.8} C${32 + b * 0.4} 26 ${30 + b * 0.3} 12 20 10z`} fill={on ? '#FFF1B8' : BRASS} stroke={on ? '#fff' : BRASS_DARK} strokeWidth={on ? 2 : 1.2} />
                  <Circle cx={20} cy={45} r={3.4} fill={BRASS_DARK} />
                </Svg>
              </View>
              <Text style={{ color: '#F4E8CF', fontWeight: '600', fontSize: 15 }}>{name}</Text>
            </Touch>
          );
        })}
      </View>
      <Dots done={input.length} of={tune.length} label="Notes rung" />
      <Foot>{phase === 'ready' ? `${tune.length} notes of ${X.chimesMelodyName(challenge)}. The bells swing as they ring, so you don’t need sound.` : phase === 'playing' ? 'Listen…' : phase === 'input' ? note || `Your turn: ${input.length} of ${tune.length}` : 'Beautifully rung!'}</Foot>
      {phase === 'ready' ? <Button kind="brass" title="Listen" onPress={play} /> : phase !== 'done' && <Button kind="outline" title="Listen again" disabled={phase === 'playing'} onPress={play} />}
    </View>
  );
}

/* ---------- Wrapping Paper Fold ---------- */

const TINTS = ['#C0392B', '#2E8B57', '#D4A017', '#2F6FA3', '#8E44AD', '#7F8C8D'];

function Paper({ id, pattern }: { id: string; pattern: Challenge['pattern'] }) {
  if (pattern === 'tartan') return (
    <Pattern id={id} width={12} height={12} patternUnits="userSpaceOnUse">
      <Rect width={12} height={12} fill="#7B1E1E" /><Rect y={4} width={12} height={4} fill="#1F4D35" opacity={0.8} /><Rect x={4} width={4} height={12} fill="#1F4D35" opacity={0.6} />
      <Rect y={5.5} width={12} height={0.8} fill={BRASS} /><Rect x={5.5} width={0.8} height={12} fill={BRASS} opacity={0.8} />
    </Pattern>
  );
  if (pattern === 'holly') return (
    <Pattern id={id} width={14} height={14} patternUnits="userSpaceOnUse">
      <Rect width={14} height={14} fill="#F4EFE2" /><Path d="M3 7 q2 -3 4 0 q2 -3 4 0 q-2 3 -4 0 q-2 3 -4 0z" fill="#2E7D4F" /><Circle cx={7} cy={7} r={1.1} fill={RED} />
    </Pattern>
  );
  return <Pattern id={id} width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><Rect width={8} height={8} fill="#FFF8F0" /><Rect width={4} height={8} fill="#D9342B" /></Pattern>;
}

/** Where a flap is: [x, y, width, height], sticking out from its side or folded over the square. */
function shape(f: X.WrapFlap, folded: boolean): [number, number, number, number] {
  const [x0, y0, x1, y1] = X.wrapRect(f);
  const [w, h] = [x1 - x0, y1 - y0];
  return folded ? [x0, y0, w, h] : f.side === 'left' ? [-f.depth, y0, w, h] : f.side === 'right' ? [100, y0, w, h] : f.side === 'top' ? [x0, -f.depth, w, h] : [x0, 100, w, h];
}
/** Where its symbol goes: the middle, or near the fold once it's folded, where it's seldom covered. */
function labelAt(f: X.WrapFlap, folded: boolean): [number, number] {
  const [x, y, w, h] = shape(f, folded);
  const [cx, cy] = [x + w / 2, y + h / 2];
  return !folded ? [cx, cy] : f.side === 'left' ? [9, cy] : f.side === 'right' ? [91, cy] : f.side === 'top' ? [cx, 9] : [cx, 91];
}
function Flap({ f, i, folded, paper }: { f: X.WrapFlap; i: number; folded: boolean; paper: string }) {
  const [x, y, width, height] = shape(f, folded);
  return (
    <G>
      <Rect x={x} y={y} width={width} height={height} rx={1.5} fill={`url(#${paper})`} stroke={SLATE} strokeWidth={0.8} />
      <Rect x={x} y={y} width={width} height={height} rx={1.5} fill={TINTS[i]} opacity={folded ? 0.55 : 0.35} />
      {f.side === 'left' || f.side === 'right' ? <Rect x={x} y={y + height / 2 - 2} width={width} height={4} fill={BRASS} /> : <Rect x={x + width / 2 - 2} y={y} width={4} height={height} fill={BRASS} />}
    </G>
  );
}
function Labels({ plan, folded, r }: { plan: X.WrapPlan; folded: (i: number) => boolean; r: number }) {
  return <>{plan.flaps.map((f, i) => {
    const [x, y] = labelAt(f, folded(i));
    return <G key={i}><Circle cx={x} cy={y} r={r} fill="#fff" stroke={TINTS[i]} strokeWidth={r / 5} /><SvgText x={x} y={y + r * 0.45} textAnchor="middle" fontSize={r * 1.25} fontWeight="700" fill={TINTS[i]}>{`${X.WRAP_SYMBOLS[i]}\uFE0E`}</SvgText></G>;
  })}</>;
}

export function WrappingFold(props: GameProps) {
  const { challenge, onDone } = props;
  const { key, variant, another } = useLayouts(props, X.wrapPlan);
  const plan = useMemo(() => X.wrapPlan(challenge, key), [challenge, key]);
  const [order, setOrder] = useState<number[]>([]);
  const [note, setNote] = useState('');
  const [solved, setSolved] = useState(false);
  const [width, onLayout] = useWidth();
  const n = plan.flaps.length;
  const edge = Math.max(...plan.flaps.map((f) => f.depth)) + 3;
  const span = 100 + edge * 2;
  const unit = width / span;
  const tap = (i: number) => {
    if (order.includes(i)) {
      // Only the flap on top can be lifted again.
      if (order[order.length - 1] !== i) return setNote(`The ${X.WRAP_NAMES[i]} flap is under another one. Unfold the top one first.`);
      setOrder(order.slice(0, -1));
      setNote('');
      fx('fold');
      return;
    }
    const next = [...order, i];
    setOrder(next);
    setNote('');
    fx('fold');
    if (next.length < n) return;
    const pair = X.wrapWrongPair(plan, next);
    if (pair) return wrong(setNote, `The ribbon doesn’t line up: the ${X.WRAP_NAMES[pair[0]]} flap should lie over the ${X.WRAP_NAMES[pair[1]]} flap. Unfold and try again.`);
    setSolved(true);
    onDone({ kind: 'wrapping', order: next, variant });
  };
  const layers = [...plan.flaps.map((_, i) => i).filter((i) => !order.includes(i)), ...order];
  return (
    <View style={k.game}>
      <Row style={{ gap: 14 }}>
        <View accessible accessibilityLabel={`The finished parcel, bottom flap first: ${plan.stack.map((i) => X.WRAP_NAMES[i]).join(', ')}`} style={{ backgroundColor: '#fff', borderRadius: 8, borderWidth: 1, borderColor: '#B9BEB6' }}>
          <Svg width={130} height={130} viewBox="-3 -3 106 106">
            <Defs><Paper id="finished" pattern={challenge.pattern} /></Defs>
            <Rect width={100} height={100} fill="url(#finished)" />
            {plan.stack.map((i) => <Flap key={i} f={plan.flaps[i]} i={i} folded paper="finished" />)}
            <Labels plan={plan} folded={() => true} r={8} />
          </Svg>
        </View>
        <Small style={{ flex: 1 }}>The finished parcel. Tap the flaps below to fold yours the same way: one folded later lies on top.</Small>
      </Row>
      <View onLayout={onLayout}>
        {width > 0 && (
          <View style={{ width, height: width, alignSelf: 'center' }}>
            <Svg width={width} height={width} viewBox={`${-edge} ${-edge} ${span} ${span}`}>
              <Defs><Paper id="paper" pattern={challenge.pattern} /></Defs>
              <Rect width={100} height={100} fill="url(#paper)" stroke={INK} strokeWidth={0.8} />
              <Rect width={100} height={100} fill="#fff" opacity={0.25} />
              {layers.map((i) => <Flap key={i} f={plan.flaps[i]} i={i} folded={order.includes(i)} paper="paper" />)}
              <Labels plan={plan} folded={(i) => order.includes(i)} r={9} />
              {solved && <SvgText x={50} y={62} textAnchor="middle" fontSize={34}>🎀</SvgText>}
            </Svg>
            {/* What's tapped: the same flaps in the same layers, as buttons. */}
            {layers.map((i) => {
              const folded = order.includes(i);
              const [x, y, w, h] = shape(plan.flaps[i], folded);
              return <Pressable key={i} accessibilityRole="button" accessibilityLabel={`${X.WRAP_NAMES[i]} flap${folded ? ', folded' : ''}`} disabled={solved} onPress={() => tap(i)} style={{ position: 'absolute', left: (x + edge) * unit, top: (y + edge) * unit, width: w * unit, height: h * unit }} />;
            })}
          </View>
        )}
      </View>
      <Foot buttons={[['Unfold all', () => { setOrder([]); setNote(''); }, solved || !order.length], ['New layout', () => { another(); setOrder([]); setNote(''); }, solved]]}>
        {solved ? 'Wrapped, with a bow on top!' : note || `${order.length} of ${n} flaps folded`}
      </Foot>
    </View>
  );
}
