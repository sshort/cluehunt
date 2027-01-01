// Hold button, switches, jigsaw, sequence game, marble run, and an activity away from the phone.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { rollOf, tiltOf } from '../motion';
import { pictureUri } from '../pictures';
import { C } from '../shared';
import { fx } from '../sound';
import { Button, P, Row } from '../ui';
import { BRASS, BRASS_DARK, CREAM, Drag, EDGE, Foot, INK, k, SLATE, useFrames, useLayouts, useMovement, useTimers, useWidth, type GameProps } from './kit';

/* ---------- hold button ---------- */

export function HoldButton({ challenge, onDone }: GameProps) {
  const sec = challenge.holdSec ?? 3;
  const [part, setPart] = useState(0);
  const [held, setHeld] = useState(false);
  const from = useRef(0);
  const done = part >= 1;
  useFrames(held && !done, () => {
    const ms = performance.now() - from.current;
    setPart(Math.min(1, ms / (sec * 1000)));
    if (ms < sec * 1000) return;
    setHeld(false);
    onDone({ kind: 'button', heldMs: Math.round(ms) });
  });
  const round = 2 * Math.PI * 70;
  return (
    <View style={[k.game, { alignItems: 'center' }]}>
      <Drag disabled={done} accessible accessibilityRole="button" accessibilityLabel="Hold" accessibilityHint={`Press and hold for ${sec} ${sec === 1 ? 'second' : 'seconds'}`} style={[k.middle, { width: 180, height: 180 }]}
        onDown={() => { from.current = performance.now(); setHeld(true); fx('toggle'); }} onUp={() => { if (!held) return; setHeld(false); setPart(0); }}>
        <Svg width={180} height={180} viewBox="0 0 170 170" style={k.fill}>
          <Circle cx={85} cy={85} r={70} fill="none" stroke="#D5D2C8" strokeWidth={10} />
          <Circle cx={85} cy={85} r={70} fill="none" stroke={BRASS} strokeWidth={10} strokeLinecap="round" strokeDasharray={[round, round]} strokeDashoffset={round * (1 - part)} transform="rotate(-90 85 85)" />
        </Svg>
        <View style={[k.middle, { width: 128, height: 128, borderRadius: 64, backgroundColor: done ? '#2F6B4F' : INK, transform: [{ scale: 1 - part * 0.06 }] }]}>
          <Text style={{ color: '#fff', fontSize: 18, fontWeight: '600', textAlign: 'center' }}>{done ? 'Open!' : held ? 'Keep holding…' : 'Hold'}</Text>
        </View>
      </Drag>
      <Foot>Hold for {sec} {sec === 1 ? 'second' : 'seconds'}. Let go and it starts again.</Foot>
    </View>
  );
}

/* ---------- switches ---------- */

export function Switches(props: GameProps) {
  const { challenge, onDone } = props;
  const { key, variant, another } = useLayouts(props, C.switchStart);
  const [presses, setPresses] = useState<number[]>([]);
  const start = useMemo(() => C.switchStart(challenge, key), [challenge, key]);
  const state = presses.reduce(C.pressSwitch, start);
  const solved = state.every(Boolean);
  const press = (i: number) => {
    const next = [...presses, i];
    setPresses(next);
    fx('toggle');
    if (next.reduce(C.pressSwitch, start).every(Boolean)) onDone({ kind: 'switches', presses: next, variant });
  };
  return (
    <View style={k.game}>
      <View style={s.switches}>
        {state.map((on, i) => (
          <Pressable key={i} accessibilityRole="switch" accessibilityLabel={`Switch ${i + 1}`} accessibilityState={{ checked: on }} disabled={solved} style={s.switch} onPress={() => press(i)}>
            <View style={[s.lamp, on && s.lit]} />
            <View style={s.slot}><View style={[s.lever, on ? { top: 3, backgroundColor: '#E8E3D6' } : { bottom: 3 }]} /></View>
          </Pressable>
        ))}
      </View>
      <Foot buttons={[['Reset', () => setPresses([]), solved || !presses.length], ['New layout', () => { another(); setPresses([]); }, solved]]}>
        {state.filter(Boolean).length} of {state.length} lit · {presses.length} {presses.length === 1 ? 'move' : 'moves'}
      </Foot>
    </View>
  );
}

/* ---------- jigsaw ---------- */

/** A picture for a jigsaw that hasn't got its own, the same as the website's. */
function Art({ size, title }: { size: number; title: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 300 300">
      <Defs><LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#F3D48B" /><Stop offset="0.55" stopColor="#E9A86A" /><Stop offset="1" stopColor="#2F6B4F" /></LinearGradient></Defs>
      <Rect width={300} height={300} fill="url(#sky)" />
      <Circle cx={210} cy={95} r={38} fill="#FFF3D6" />
      <Path d="M0 210 Q75 170 150 205 T300 195 V300 H0Z" fill="#1F4A36" />
      <Path d="M40 300 V150 a60 60 0 0 1 120 0 V300" fill="none" stroke="#fff" strokeWidth={6} opacity={0.85} />
      <Path d="M100 300 V150 M40 190 H160 M40 235 H160" stroke="#fff" strokeWidth={4} opacity={0.7} />
      <SvgText x={150} y={40} textAnchor="middle" fontWeight="600" fontSize={22} fill={INK}>{title}</SvgText>
    </Svg>
  );
}

export function Jigsaw({ challenge, seedKey, title, onDone }: GameProps) {
  const n = C.jigsawSize(challenge);
  const start = useMemo(() => C.jigsawStart(challenge, seedKey), [challenge, seedKey]);
  const [swaps, setSwaps] = useState<[number, number][]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [peek, setPeek] = useState(false);
  const [missing, setMissing] = useState(false); // its picture can't be fetched: use the drawn one
  const [width, onLayout] = useWidth();
  const order = swaps.reduce((o, [a, b]) => C.swapTiles(o, a, b), start);
  const solved = order.every((v, i) => v === i);
  const gap = solved ? 0 : 3;
  const tile = (width - gap * (n - 1)) / n;
  const full = tile * n;
  const uri = useMemo(() => (challenge.image ? pictureUri(challenge.image) : ''), [challenge.image]);
  const picture = (size: number) => uri && !missing
    ? <Image source={{ uri }} onError={() => setMissing(true)} resizeMode="stretch" style={{ width: size, height: size }} />
    : <Art size={size} title={title} />;
  const tap = (slot: number) => {
    if (picked === null) { fx('tick'); setPicked(slot); return; }
    setPicked(null);
    if (picked === slot) return;
    const next: [number, number][] = [...swaps, [picked, slot]];
    setSwaps(next);
    fx('swap');
    if (next.reduce((o, [a, b]) => C.swapTiles(o, a, b), start).every((v, i) => v === i)) onDone({ kind: 'jigsaw', swaps: next });
  };
  return (
    <View style={k.game}>
      <View onLayout={onLayout}>
        {width > 0 && (
          <View style={{ width, height: width, alignSelf: 'center', borderRadius: 12, overflow: 'hidden', backgroundColor: INK, flexDirection: 'row', flexWrap: 'wrap', columnGap: gap, rowGap: gap }}>
            {order.map((piece, slot) => (
              <Pressable key={slot} accessibilityRole="button" accessibilityLabel={`Tile ${slot + 1}`} accessibilityState={{ selected: picked === slot }} disabled={solved} onPress={() => tap(slot)}
                style={{ width: tile - 0.01, height: tile, overflow: 'hidden' }}>
                <View pointerEvents="none" style={{ position: 'absolute', left: -(piece % n) * tile, top: -Math.floor(piece / n) * tile }}>{picture(full)}</View>
                {picked === slot && <View style={[k.fill, { borderWidth: 4, borderColor: BRASS }]} />}
              </Pressable>
            ))}
            {peek && <View style={k.fill}>{picture(width)}</View>}
          </View>
        )}
      </View>
      <Foot buttons={[[peek ? 'Hide the picture' : 'See the picture', () => setPeek(!peek), solved], ['Reset', () => { setSwaps([]); setPicked(null); }, solved || !swaps.length]]}>
        {solved ? 'Picture complete!' : picked !== null ? 'Now tap the tile to swap it with' : `Tap two tiles to swap · ${swaps.length} ${swaps.length === 1 ? 'swap' : 'swaps'}`}
      </Foot>
    </View>
  );
}

/* ---------- sequence game ---------- */

const PADS = [['#2F6B4F', '#7FD1A6'], ['#B5832A', '#FFD98A'], ['#3D6275', '#9CD3F0'], ['#A3402D', '#FF9F86']] as const;

export function Sequence(props: GameProps) {
  const { challenge, onDone } = props;
  const { key, variant, another } = useLayouts(props, C.sequenceFor);
  const seq = useMemo(() => C.sequenceFor(challenge, key), [challenge, key]);
  const rounds = C.sequenceRounds(challenge);
  const [round, setRound] = useState(0); // round r shows the first r + 2
  const [phase, setPhase] = useState<'ready' | 'showing' | 'input' | 'done'>('ready');
  const [lit, setLit] = useState<number | null>(null);
  const [input, setInput] = useState<number[]>([]);
  const [note, setNote] = useState('');
  const { later, stop } = useTimers();
  const long = round + 2;
  const show = (r: number) => {
    stop();
    setPhase('showing');
    setInput([]);
    setLit(null);
    for (let i = 0; i < r + 2; i++) {
      later(() => { setLit(seq[i]); fx(`pad${seq[i] as 0 | 1 | 2 | 3}`, true); }, 500 + i * 650);
      later(() => setLit(null), 920 + i * 650);
    }
    later(() => setPhase('input'), 500 + (r + 2) * 650);
  };
  const tap = (pad: number) => {
    setLit(pad);
    fx(`pad${pad as 0 | 1 | 2 | 3}`);
    later(() => setLit(null), 180);
    const next = [...input, pad];
    if (seq[input.length] !== pad) {
      setNote('Not quite. Watch again.');
      setPhase('showing');
      fx('fail');
      later(() => show(round), 700);
      return;
    }
    setInput(next);
    if (next.length < long) return;
    if (round + 1 >= rounds) {
      setPhase('done');
      setNote('');
      onDone({ kind: 'sequence', input: next, variant });
    } else {
      setNote(`Round ${round + 1} done!`);
      setPhase('showing');
      setRound(round + 1);
      later(() => fx('step', true), 250);
      later(() => show(round + 1), 900);
    }
  };
  return (
    <View style={k.game}>
      <View style={[k.panel, { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }]}>
        {PADS.map(([base, glow], i) => (
          <Pressable key={i} accessibilityRole="button" accessibilityLabel={`Pane ${i + 1}`} disabled={phase !== 'input'} onPress={() => tap(i)}
            style={[{ width: '47%', flexGrow: 1, height: 96, borderRadius: 10, backgroundColor: lit === i ? glow : base, borderWidth: 4, borderColor: lit === i ? '#fff' : base }]} />
        ))}
      </View>
      <View accessible accessibilityLabel={`Round ${Math.min(round + 1, rounds)} of ${rounds}`} style={{ height: 8, borderRadius: 4, backgroundColor: '#D5D2C8', overflow: 'hidden' }}>
        <View style={{ height: 8, width: `${((phase === 'done' ? rounds : round) / rounds) * 100}%`, backgroundColor: '#2F6B4F' }} />
      </View>
      <Foot buttons={phase === 'done' ? [] : [...(phase === 'input' ? [['Show again', () => show(round)] as [string, () => void]] : []), ['New sequence', () => { stop(); another(); setRound(0); setInput([]); setLit(null); setNote(''); setPhase('ready'); }]]}>
        {note && `${note} `}{phase === 'ready' ? `${rounds} rounds` : phase === 'showing' ? 'Watch…' : phase === 'input' ? `Your turn: ${input.length} of ${long}` : 'All rounds done!'}
      </Foot>
      {phase === 'ready' && <Button kind="brass" title="Start" onPress={() => show(0)} />}
    </View>
  );
}

/* ---------- marble run ---------- */

const STEP = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as const;
type Way = keyof typeof STEP;

export function Marble(props: GameProps) {
  const { challenge, onDone } = props;
  const { key, variant, another } = useLayouts(props, C.marbleBoard);
  const board = useMemo(() => C.marbleBoard(challenge, key), [challenge, key]);
  const { n } = board;
  const [moves, setMoves] = useState<Way[]>([]);
  const [rolling, setRolling] = useState(false);
  const [note, setNote] = useState('');
  const [tilting, setTilting] = useState(false);
  const [width, onLayout] = useWidth();
  const cell = (width - 20) / n;
  const trail = useMemo(() => moves.reduce((t, m) => [...t, C.marbleStep(board, t[t.length - 1], m)!], [board.start]), [board, moves]);
  const at = trail[trail.length - 1];
  const solved = at === board.goal;
  const ball = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current; // in cells
  const bumped = useRef('');
  const way = useRef<Way | null>(null);

  useEffect(() => { if (!rolling) ball.setValue({ x: at % n, y: Math.floor(at / n) }); }, [at, n, rolling, ball]);
  const roll = (dir: Way) => {
    if (rolling || solved) return;
    const to = C.marbleStep(board, at, dir);
    if (to === null) {
      if (bumped.current === `${at}${dir}`) return; // leaning on the same wall
      bumped.current = `${at}${dir}`;
      setNote('Blocked. Steer another way.');
      fx('bump');
      return;
    }
    bumped.current = '';
    setNote('');
    setRolling(true);
    Animated.timing(ball, { toValue: { x: to % n, y: Math.floor(to / n) }, duration: C.marbleRollMs(challenge), easing: tilting ? Easing.linear : Easing.out(Easing.quad), useNativeDriver: true }).start(({ finished }) => {
      if (!finished) return;
      const next = [...moves, dir];
      setMoves(next);
      setRolling(false);
      if (to === board.goal) onDone({ kind: 'marble', moves: next, variant });
      else if (C.marbleStep(board, to, dir) === null) fx('bump');
      else fx('tick');
    });
  };
  const now = useRef(roll);
  now.current = roll;
  const canTilt = challenge.allowTilt !== false;
  const sensor = useMovement(canTilt && tilting && !solved, (_, rest) => { way.current = rollOf(tiltOf(rest), way.current); });
  useEffect(() => {
    if (!tilting || solved) return;
    const id = setInterval(() => { if (way.current) now.current(way.current); }, 50);
    return () => { clearInterval(id); way.current = null; };
  }, [tilting, solved]);
  const restart = () => { ball.stopAnimation(); setMoves([]); setNote(''); setRolling(false); bumped.current = ''; };
  const arrow = (dir: Way, label: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`Roll ${dir}`} disabled={solved} onPress={() => roll(dir)} style={({ pressed }) => [s.arrow, k.middle, { opacity: solved ? 0.4 : pressed ? 0.6 : 1 }]}>
      <Text style={{ color: BRASS, fontSize: 24, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
  const size = cell * 0.76;
  return (
    <View style={k.game}>
      <View onLayout={onLayout}>
        {width > 0 && (
          <View accessible accessibilityLabel={`Marble run. The marble is in row ${Math.floor(at / n) + 1}, column ${(at % n) + 1}; the gold ring is in row ${n}, column ${n}.`} style={{ width, height: width, alignSelf: 'center', borderRadius: 14, backgroundColor: INK, padding: 10 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {board.open.map((open, i) => (
                <View key={i} style={{ width: cell - 0.01, height: cell, padding: 2 }}>
                  <View style={[k.middle, { flex: 1, borderRadius: 6, backgroundColor: open ? CREAM : '#27332D', borderWidth: 1, borderColor: open ? '#D9C79C' : '#1A241F' }]}>
                    {i === board.goal ? <View style={{ width: '50%', height: '50%', borderRadius: 99, borderWidth: 4, borderColor: '#B5832A' }} />
                      : trail.includes(i) && <View style={{ width: '20%', height: '20%', borderRadius: 99, backgroundColor: '#2F6B4F99' }} />}
                  </View>
                </View>
              ))}
            </View>
            <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 10 + (cell - size) / 2, top: 10 + (cell - size) / 2, transform: [{ translateX: Animated.multiply(ball.x, cell) }, { translateY: Animated.multiply(ball.y, cell) }] }}>
              <Svg width={size} height={size} viewBox="0 0 40 40">
                <Defs><RadialGradient id="ball" cx="35%" cy="30%" r="75%"><Stop offset="0" stopColor="#FFF6DD" /><Stop offset="0.35" stopColor="#E0AE45" /><Stop offset="1" stopColor="#6E4710" /></RadialGradient></Defs>
                <Circle cx={20} cy={20} r={19} fill="url(#ball)" />
              </Svg>
            </Animated.View>
          </View>
        )}
      </View>
      <Foot buttons={[...(canTilt ? [[tilting ? 'Stop tilting' : 'Tilt the phone', () => setTilting(!tilting), solved] as [string, () => void, boolean]] : []), ['Reset', restart, solved || !moves.length], ['New layout', () => { restart(); another(); }, solved]]}>
        {solved ? 'You reached the ring!' : tilting && sensor === 'none' ? 'This phone can’t sense tilting. Use the arrows: the puzzle is the same.' : note || (tilting ? 'Start with the phone flat, then tip it the way the marble should roll.' : `Roll the marble to the gold ring · ${moves.length} ${moves.length === 1 ? 'step' : 'steps'}`)}
      </Foot>
      <View style={{ alignItems: 'center', gap: 6 }}>
        {arrow('up', '↑')}
        <Row style={{ gap: 6 }}>{arrow('left', '←')}{arrow('down', '↓')}{arrow('right', '→')}</Row>
      </View>
    </View>
  );
}

/* ---------- activity ---------- */

/** Away from the phone, so the players say when it's done. A second tap, so a stray one doesn't finish it. */
export function Activity({ onDone }: GameProps) {
  const [sure, setSure] = useState(false);
  const [done, setDone] = useState(false);
  if (done) return null;
  if (!sure) return <Button kind="brass" title="We’ve done it" onPress={() => setSure(true)} />;
  return (
    <View style={{ gap: 10 }}>
      <P style={{ fontWeight: '600', textAlign: 'center' }}>Finished the activity?</P>
      <Button kind="brass" title="Yes, we’re done" onPress={() => { setDone(true); onDone({ kind: 'activity' }); }} />
      <Button kind="outline" title="Not yet" onPress={() => setSure(false)} />
    </View>
  );
}

const s = StyleSheet.create({
  switches: { flexDirection: 'row', gap: 8, backgroundColor: INK, borderRadius: 14, paddingVertical: 18, paddingHorizontal: 10 },
  switch: { flex: 1, alignItems: 'center', gap: 12 },
  lamp: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#3A463F' },
  lit: { backgroundColor: BRASS, shadowColor: BRASS, shadowOpacity: 0.8, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
  slot: { width: 32, height: 54, borderRadius: 8, backgroundColor: SLATE, borderWidth: 1, borderColor: EDGE },
  lever: { position: 'absolute', left: 3, right: 3, height: 23, borderRadius: 5, backgroundColor: '#8A938D' },
  arrow: { width: 64, height: 50, borderRadius: 12, backgroundColor: INK, borderWidth: 1, borderColor: BRASS_DARK },
});
