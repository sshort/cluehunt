// Things to open: cipher wheel, safe dial, cryptex, rhythm knock, scratch card, and the three that use the
// phone's movement (compass lock, steady hand, shake to charge), each with an on-screen way to play.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { isShake, tiltOf } from '../motion';
import { C } from '../shared';
import { fx } from '../sound';
import { Button, Field, H2, P, Row, useColours } from '../ui';
import { BRASS, BRASS_DARK, CREAM, Dots, Drag, EDGE, Foot, GREEN, INK, k, SLATE, Slider, Touch, Turn, useCompass, useFrames, useHold, useLayouts, useMovement, useTimers, useWidth, wrong, type GameProps } from './kit';

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const mod = (v: number, n: number) => ((v % n) + n) % n;
const MONO = { fontVariant: ['tabular-nums' as const], fontWeight: '700' as const };

/** One letter or number on a dial, upright at the top and turned round to its place. */
const Mark = ({ at, y, size, fill, children }: { at: number; y: number; size: number; fill: string; children: string }) => (
  <SvgText x={150} y={y + size * 0.36} transform={`rotate(${at} 150 150)`} textAnchor="middle" fontSize={size} fontWeight="700" fill={fill}>{children}</SvgText>
);

/* ---------- cipher wheel ---------- */

const LETTER = 360 / 26;
const OuterRing = memo(() => <>{ABC.split('').map((ch, i) => <Mark key={ch} at={i * LETTER} y={22} size={16} fill={INK}>{ch}</Mark>)}</>);
const InnerWheel = memo(({ size }: { size: number }) => (
  <Svg width={size} height={size} viewBox="0 0 300 300">
    <Circle cx={150} cy={150} r={112} fill={INK} />
    {ABC.split('').map((ch, i) => <Mark key={ch} at={i * LETTER} y={54} size={15} fill={BRASS}>{ch}</Mark>)}
    <Circle cx={150} cy={150} r={70} fill={SLATE} />
  </Svg>
));

export function CipherWheel({ challenge, seedKey, onDone }: GameProps) {
  const coded = useMemo(() => C.cipherText(challenge, seedKey), [challenge, seedKey]);
  const shift = C.cipherShift(challenge, seedKey);
  const [offset, setOffset] = useState(0); // the inner letter under the outer A, not wrapped round
  const from = useRef(0);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [solved, setSolved] = useState(false);
  const [width, onLayout] = useWidth(300);
  const turnTo = (to: number) => { if (to !== offset) { fx('tick'); setOffset(to); } };
  const under = ABC[mod(offset, 26)];
  const check = () => {
    if (solved || !text.trim()) return;
    const proof: C.Proof = { kind: 'cipher', text };
    if (!C.verify(challenge, seedKey, proof)) return wrong(setNote, 'Not that word. Check the key and try again.');
    setNote('');
    setSolved(true);
    onDone(proof);
  };
  return (
    <View style={k.game}>
      <View accessible accessibilityLabel={`Coded message: ${coded.split('').join(' ')}`} style={[k.panel, { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 5 }]}>
        {coded.split('').map((ch, i) => ch === ' ' ? <View key={i} style={{ width: 12 }} /> : (
          <View key={i} style={{ minWidth: 28, paddingVertical: 5, borderRadius: 6, backgroundColor: SLATE, borderWidth: 1, borderColor: EDGE }}><Text style={[MONO, { color: BRASS, fontSize: 20, textAlign: 'center' }]}>{ch}</Text></View>
        ))}
      </View>
      {challenge.showKey !== false && <P style={{ textAlign: 'center' }}>Key: <P style={{ fontWeight: '700' }}>A</P> is written as <P style={{ fontWeight: '700' }}>{ABC[shift]}</P>. Turn the wheel until {ABC[shift]} sits under A.</P>}
      <View onLayout={onLayout}>
        {width > 0 && (
          <Turn size={width} stepDeg={LETTER} disabled={solved} onStart={() => { from.current = offset; }} onTurn={(steps) => turnTo(from.current - steps)} testID="Cipher wheel"
            accessible accessibilityRole="adjustable" accessibilityLabel="Cipher wheel" accessibilityValue={{ text: `${under} is under A` }} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={(e) => turnTo(offset + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}>
            <Svg width={width} height={width} viewBox="0 0 300 300" style={k.fill}>
              <Circle cx={150} cy={150} r={146} fill={CREAM} stroke={BRASS_DARK} strokeWidth={3} />
              <OuterRing />
            </Svg>
            <View style={[k.fill, { transform: [{ rotate: `${-offset * LETTER}deg` }] }]}><InnerWheel size={width} /></View>
            <Svg pointerEvents="none" width={width} height={width} viewBox="0 0 300 300" style={k.fill}>
              <Path d="M143 4 h14 l-7 9 z" fill={BRASS_DARK} />
              <SvgText x={150} y={145} textAnchor="middle" fontSize={11} fontWeight="600" fill="#B9C2BC">OUTER = PLAIN</SvgText>
              <SvgText x={150} y={164} textAnchor="middle" fontSize={11} fontWeight="600" fill={BRASS}>INNER = CODE</SvgText>
            </Svg>
          </Turn>
        )}
      </View>
      <Foot buttons={[['↻ Back one', () => turnTo(offset - 1), solved], ['On one ↺', () => turnTo(offset + 1), solved]]}>{under} is under A. Find each code letter on the inner ring, and read the letter outside it.</Foot>
      <Field label="Decoded word" value={text} editable={!solved} onChangeText={(t) => { setText(t); setNote(''); }} autoCapitalize="characters" returnKeyType="done" onSubmitEditing={check} />
      <Button title="Check" disabled={solved || !text.trim()} onPress={check} />
      {(solved || !!note) && <Foot>{solved ? 'Decoded!' : note}</Foot>}
    </View>
  );
}

/* ---------- safe dial ---------- */

const N = C.DIAL_NUMBERS;
const DialFace = memo(({ size }: { size: number }) => (
  <Svg width={size} height={size} viewBox="0 0 300 300">
    <Defs><RadialGradient id="face" cx="40%" cy="35%" r="75%"><Stop offset="0" stopColor="#FFF3D6" /><Stop offset="0.6" stopColor={BRASS} /><Stop offset="1" stopColor="#B5832A" /></RadialGradient></Defs>
    <Circle cx={150} cy={150} r={132} fill="url(#face)" stroke={BRASS_DARK} strokeWidth={2} />
    {Array.from({ length: N }, (_, i) => <Line key={i} x1={150} y1={22} x2={150} y2={i % 5 ? 32 : 40} transform={`rotate(${(i * 360) / N} 150 150)`} stroke={INK} strokeWidth={i % 5 ? 1.5 : 3} />)}
    {Array.from({ length: N / 5 }, (_, i) => <Mark key={i} at={(i * 5 * 360) / N} y={56} size={17} fill={INK}>{String(i * 5)}</Mark>)}
    <Circle cx={150} cy={150} r={46} fill="#3A463F" stroke={BRASS_DARK} strokeWidth={2} />
    <Rect x={144} y={108} width={12} height={22} rx={5} fill={BRASS_DARK} />
  </Svg>
));

export function SafeDial({ challenge, seedKey, onDone }: GameProps) {
  const combo = useMemo(() => C.dialCombo(challenge, seedKey), [challenge, seedKey]);
  const [pos, setPos] = useState(0); // not wrapped round, so it turns the short way
  const from = useRef(0);
  const [set, setSet] = useState<number[]>([]);
  const [note, setNote] = useState('');
  const [solved, setSolved] = useState(false);
  const [width, onLayout] = useWidth(290);
  const value = mod(pos, N);
  const clicks = challenge.clicks !== false;
  const isRight = (v: number) => clicks && !solved && set.length < combo.length && v === combo[set.length];
  const right = isRight(value);
  const turnTo = (to: number) => {
    if (to === pos) return;
    setPos(to);
    fx(isRight(mod(to, N)) ? 'knock' : 'tick');
  };
  const setNumber = () => {
    const next = [...set, value];
    if (next.length < combo.length) {
      setSet(next);
      setNote(`Number ${next.length} set. Turn to the next one.`);
      fx('step');
      return;
    }
    const proof: C.Proof = { kind: 'dial', final: next };
    if (!C.verify(challenge, seedKey, proof)) {
      setSet([]);
      return wrong(setNote, 'The handle won’t turn. The numbers are cleared: start again.');
    }
    setSet(next);
    setNote('');
    setSolved(true);
    onDone(proof);
  };
  return (
    <View style={k.game}>
      <View accessible accessibilityLabel={`Numbers set: ${set.length ? set.join(', ') : 'none'}, of ${combo.length}`} style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
        {combo.map((_, i) => (
          <View key={i} style={{ minWidth: 50, paddingVertical: 8, borderRadius: 8, backgroundColor: i < set.length ? INK : '#DEDACF', borderWidth: 2, borderColor: i === set.length ? BRASS_DARK : 'transparent' }}>
            <Text style={[MONO, { fontSize: 20, textAlign: 'center', color: i < set.length ? BRASS : '#6B736D' }]}>{i < set.length ? String(set[i]).padStart(2, '0') : '––'}</Text>
          </View>
        ))}
      </View>
      <View onLayout={onLayout}>
        {width > 0 && (
          <Turn size={width} stepDeg={360 / N} disabled={solved} onStart={() => { from.current = pos; }} onTurn={(steps) => turnTo(from.current - steps)} testID="Safe dial"
            accessible accessibilityRole="adjustable" accessibilityLabel="Safe dial" accessibilityValue={{ text: `${value}${right ? ', click' : ''}` }} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={(e) => turnTo(pos + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}>
            <View style={[k.fill, { borderRadius: width, backgroundColor: SLATE }]} />
            <View style={[k.fill, { transform: [{ rotate: `${(-pos * 360) / N}deg` }] }]}><DialFace size={width} /></View>
            <Svg pointerEvents="none" width={width} height={width} viewBox="0 0 300 300" style={k.fill}>
              <Path d="M150 20 l-9 -16 h18 z" fill={right ? GREEN : '#E8E3D6'} />
              <Circle cx={150} cy={150} r={20} fill={right ? GREEN : INK} />
            </Svg>
          </Turn>
        )}
      </View>
      <Row style={{ justifyContent: 'center', gap: 6 }}>
        <Button small kind="outline" title="−5" disabled={solved} onPress={() => turnTo(pos - 5)} />
        <Button small kind="outline" title="−1" disabled={solved} onPress={() => turnTo(pos - 1)} />
        <H2 style={[MONO, { fontSize: 26, lineHeight: 32, minWidth: 46, textAlign: 'center' }]}>{String(value).padStart(2, '0')}</H2>
        <Button small kind="outline" title="+1" disabled={solved} onPress={() => turnTo(pos + 1)} />
        <Button small kind="outline" title="+5" disabled={solved} onPress={() => turnTo(pos + 5)} />
      </Row>
      <Button title="Set this number" disabled={solved} onPress={setNumber} />
      <Foot buttons={[['Start again', () => { setSet([]); setNote(''); }, solved || !set.length]]}>
        {solved ? 'The safe is open!' : right ? 'Click! Set this number.' : note || (clicks ? `Turn the dial to number ${set.length + 1} of ${combo.length}. It clicks, and the middle lights up, on the right one.` : `Number ${set.length + 1} of ${combo.length}. The combination is in your clue.`)}
      </Foot>
    </View>
  );
}

/* ---------- cryptex ---------- */

const RING_H = 132;
const Brass = ({ w, h, id }: { w: number; h: number; id: string }) => (
  <Svg width={w} height={h} style={k.fill}>
    <Defs><LinearGradient id={id} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#4A320C" /><Stop offset="0.25" stopColor="#B98C34" /><Stop offset="0.5" stopColor="#FFF0C2" /><Stop offset="0.75" stopColor="#B98C34" /><Stop offset="1" stopColor="#3E2A08" /></LinearGradient></Defs>
    <Rect width={w} height={h} rx={5} fill={`url(#${id})`} stroke="#3E2A08" />
  </Svg>
);

export function Cryptex({ challenge, seedKey, onDone }: GameProps) {
  const count = C.cryptexLetters(challenge);
  const [rings, setRings] = useState<number[]>(() => Array<number>(count).fill(0));
  const [note, setNote] = useState('');
  const [solved, setSolved] = useState(false);
  const [width, onLayout] = useWidth(420);
  const shake = useRef(new Animated.Value(0)).current;
  const drag = useRef({ y: 0, moved: false, top: false });
  const word = rings.map((v) => ABC[v]).join('');
  const turn = (i: number, by: number) => {
    if (!by || solved) return;
    fx('tick');
    setNote('');
    setRings((all) => all.map((v, j) => (j === i ? mod(v + by, 26) : v)));
  };
  const open = () => {
    const proof: C.Proof = { kind: 'cryptex', code: word };
    if (!C.verify(challenge, seedKey, proof)) {
      Animated.sequence([8, -8, 6, -6, 0].map((toValue) => Animated.timing(shake, { toValue, duration: 60, useNativeDriver: true }))).start();
      return wrong(setNote, 'The rings won’t release. Check the letters and try again.');
    }
    setSolved(true);
    setNote('');
    onDone(proof);
  };
  const cap = 26;
  const ring = Math.min(54, Math.floor((width - cap * 2 - 4) / count));
  const Cap = ({ id }: { id: string }) => <View style={{ width: cap, height: 156 }}><Brass id={id} w={cap} h={156} /></View>;
  return (
    <View style={k.game}>
      <View onLayout={onLayout}>
        {width > 0 && (
          <Animated.View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: solved ? 4 : 0, transform: [{ translateX: shake }] }}>
            <Cap id="capL" />
            {rings.map((v, i) => (
              <Drag key={i} disabled={solved} testID={`Ring ${i + 1}`} style={{ width: ring, height: RING_H }}
                accessible accessibilityRole="adjustable" accessibilityLabel={`Ring ${i + 1}`} accessibilityValue={{ text: ABC[v] }} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={(e) => turn(i, e.nativeEvent.actionName === 'increment' ? 1 : -1)}
                onDown={(_, y) => { drag.current = { y, moved: false, top: y < RING_H / 2 }; }}
                onMove={(_, y) => {
                  const d = drag.current;
                  if (Math.abs(d.y - y) > 6) d.moved = true;
                  const steps = Math.trunc((d.y - y) / 26); // up: the letter below comes to the line
                  if (steps) { turn(i, steps); d.y -= steps * 26; }
                }}
                onUp={() => { if (!drag.current.moved) turn(i, drag.current.top ? -1 : 1); }}>
                <Brass id={`ring${i}`} w={ring} h={RING_H} />
                <View pointerEvents="none" style={{ flex: 1, justifyContent: 'space-around', alignItems: 'center', paddingVertical: 4 }}>
                  {[-1, 0, 1].map((d) => <Text key={d} allowFontScaling={false} style={{ fontSize: Math.min(d ? 20 : 30, ring * 0.72), lineHeight: 38, fontWeight: '800', color: '#2A1E06', opacity: d ? 0.45 : 1 }}>{ABC[mod(v + d, 26)]}</Text>)}
                </View>
              </Drag>
            ))}
            <Cap id="capR" />
            <View pointerEvents="none" style={{ position: 'absolute', width: ring * count + 4, height: 50, borderTopWidth: 3, borderBottomWidth: 3, borderColor: '#F3D27A', alignSelf: 'center' }} />
          </Animated.View>
        )}
      </View>
      <Foot>{solved ? `The cryptex slides open: ${word}` : note || 'Turn the rings until your word sits between the gold lines. Drag a ring up or down, or tap the letter above or below.'}</Foot>
      {!solved && <Button kind="brass" title="Open the cryptex" onPress={open} />}
    </View>
  );
}

/* ---------- rhythm knock ---------- */

export function RhythmKnock(props: GameProps) {
  const { challenge, onDone } = props;
  const { key, variant, another } = useLayouts(props, C.rhythmPattern);
  const pattern = useMemo(() => C.rhythmPattern(challenge, key), [challenge, key]);
  const [playing, setPlaying] = useState(false);
  const [heard, setHeard] = useState(false);
  const [flash, setFlash] = useState(false);
  const [times, setTimes] = useState<number[]>([]);
  const [note, setNote] = useState('');
  const [solved, setSolved] = useState(false);
  const { later, stop } = useTimers();
  const blink = () => { setFlash(true); later(() => setFlash(false), 130); };
  const listen = () => {
    stop();
    setPlaying(true);
    setHeard(true);
    setTimes([]);
    setNote('Listen for the short and long gaps.');
    let at = 300;
    for (let i = 0; i <= pattern.length; i++) {
      later(() => { fx('knock', true); blink(); }, at);
      at += pattern[i] ?? 0;
    }
    later(() => { setPlaying(false); setNote('Now knock it back.'); }, at + 350);
  };
  const knock = () => {
    if (playing || solved) return;
    fx('knock');
    blink();
    // A long wait is a new start, not a very long gap.
    const now = performance.now();
    const next = times.length && now - times[times.length - 1] > 2500 ? [now] : [...times, now];
    if (next.length <= pattern.length) {
      setTimes(next);
      setNote(`${next.length} of ${pattern.length + 1} knocks`);
      return;
    }
    const intervals = next.slice(1).map((t, i) => Math.round(t - next[i]));
    if (!C.rhythmValid(challenge, key, intervals)) {
      setTimes([]);
      return wrong(setNote, 'That rhythm was different. Listen and try again.');
    }
    setTimes(next);
    setSolved(true);
    setNote('You matched the rhythm!');
    onDone({ kind: 'rhythm', intervals, variant });
  };
  return (
    <View style={k.game}>
      <Touch label="Knock on the door" disabled={playing || solved} onTouch={knock}
        style={{ alignSelf: 'center', width: 190, height: 230, borderRadius: 16, backgroundColor: flash ? BRASS : '#6B3E1F', borderWidth: 10, borderColor: '#4A2A14' }}>
        <View style={[k.middle, { flex: 1 }]}>
          <View style={{ width: 54, height: 66, borderRadius: 27, borderWidth: 10, borderColor: flash ? INK : BRASS, transform: [{ scale: flash ? 0.92 : 1 }] }} />
          <Text style={{ color: flash ? INK : CREAM, fontSize: 17, fontWeight: '700', marginTop: 14 }}>{playing ? 'Listen…' : solved ? 'Open!' : 'Knock here'}</Text>
        </View>
      </Touch>
      <Dots done={Math.min(times.length, pattern.length + 1)} of={pattern.length + 1} label="Knocks" />
      <Foot buttons={[['New pattern', () => { stop(); setPlaying(false); setFlash(false); another(); setTimes([]); setHeard(false); setNote('New pattern ready. Listen to it first.'); }, playing || solved]]}>
        {note || 'Listen to the pattern, then tap it back on the door. The door flashes with each knock, so you don’t need sound.'}
      </Foot>
      {!solved && <Button kind={heard ? 'outline' : 'brass'} title={heard ? 'Listen again' : 'Listen'} disabled={playing} onPress={listen} />}
    </View>
  );
}

/* ---------- scratch card ---------- */

export function ScratchCard(props: GameProps) {
  const { challenge, seedKey, onDone } = props;
  const { key, variant, another } = useLayouts(props, C.scratchCode);
  const code = useMemo(() => C.scratchCode(challenge, key), [challenge, key]);
  const digits = C.scratchDigits(challenge);
  const needed = C.scratchRequired(challenge);
  const [cells, setCells] = useState<number[]>([]);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [solved, setSolved] = useState(false);
  const [width, onLayout] = useWidth(320);
  const side = C.SCRATCH_SIDE;
  const clear = (cell: number) => setCells((all) => {
    if (all.includes(cell)) return all;
    if (all.length % 3 === 0) fx('tick');
    return [...all, cell];
  });
  const rub = (x: number, y: number) => {
    const col = Math.floor((x / width) * side), row = Math.floor((y / width) * side);
    if (col >= 0 && col < side && row >= 0 && row < side) clear(row * side + col);
  };
  const check = () => {
    const proof: C.Proof = { kind: 'scratch', cells, code: text, variant };
    if (!C.verify(challenge, seedKey, proof)) return wrong(setNote, 'That code isn’t on the card. Look closely and try again.');
    setSolved(true);
    setNote('');
    onDone(proof);
  };
  const ready = cells.length >= needed;
  return (
    <View style={k.game}>
      <View onLayout={onLayout}>
        {width > 0 && (
          <Drag disabled={solved} onDown={rub} onMove={rub} testID="Scratch card" style={{ width, height: width, alignSelf: 'center', borderRadius: 16, overflow: 'hidden', backgroundColor: '#EFD38C' }}>
            <View style={[k.fill, k.middle]} accessible={ready} accessibilityLabel={ready ? `The code is ${code.split('').join(' ')}` : undefined} accessibilityElementsHidden={!ready} importantForAccessibility={ready ? 'yes' : 'no-hide-descendants'}>
              <Text allowFontScaling={false} style={[MONO, { fontSize: digits > 4 ? 40 : 54, letterSpacing: 8, color: '#4F321B' }]}>{code}</Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {Array.from({ length: C.SCRATCH_CELLS }, (_, i) => {
                const gone = cells.includes(i);
                return <View key={i} accessible={!gone && !ready} accessibilityRole="button" accessibilityLabel={`Clear patch ${i + 1}`} accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={() => clear(i)}
                  style={{ width: width / side - 0.01, height: width / side, backgroundColor: gone ? 'transparent' : (i + Math.floor(i / side)) % 2 ? '#B4CDD1' : '#A6C3C8' }} />;
              })}
            </View>
          </Drag>
        )}
      </View>
      <Foot>{solved ? 'Code revealed!' : note || (ready ? 'Type the code from the card.' : `Rub the frost away to find the code: ${cells.length} of ${needed} patches.`)}</Foot>
      <Field label={`${digits}-digit code`} value={text} editable={!solved} keyboardType="number-pad" maxLength={digits} onChangeText={(t) => { setText(t.replace(/\D/g, '')); setNote(''); }} />
      <Button title="Check" disabled={solved || !ready || text.length !== digits} onPress={check} />
      <Foot buttons={[['New card', () => { another(); setCells([]); setText(''); setNote(''); }, solved]]} />
    </View>
  );
}

/* ---------- compass lock ---------- */

export function CompassLock(props: GameProps) {
  const { challenge, onDone } = props;
  const { key, variant, another } = useLayouts(props, C.compassBearing);
  const target = C.compassBearing(challenge, key);
  const compass = useCompass();
  const [manual, setManual] = useState(false);
  const [dial, setDial] = useState(0);
  const [solved, setSolved] = useState(false);
  const c = useColours();
  const heading = manual ? dial : compass.heading;
  const good = heading !== null && C.headingGap(heading, target) <= C.compassTolerance(challenge);
  const progress = useHold<[number]>(heading === null ? null : [Math.min(359.9, heading)], good, C.holdSeconds(challenge), !solved, key, (samples) => {
    if (!C.compassValid(challenge, key, samples)) return;
    setSolved(true);
    onDone({ kind: 'compass', samples, variant });
  });
  useEffect(() => { if (good) fx('knock'); }, [good]);
  const size = 230;
  return (
    <View style={[k.game, { alignItems: 'center' }]}>
      {/* The card turns as a real compass does, so north stays north; the gold mark shows the way to face. */}
      <View accessible accessibilityLabel={`Facing ${heading === null ? 'unknown' : `${Math.round(heading)} degrees`}. Turn to ${target} degrees.`} style={{ width: size, height: size }}>
        <View style={[k.fill, { transform: [{ rotate: `${-(heading ?? 0)}deg` }] }]}>
          <Svg width={size} height={size} viewBox="0 0 300 300">
            <Circle cx={150} cy={150} r={144} fill={INK} stroke={BRASS_DARK} strokeWidth={10} />
            {Array.from({ length: 24 }, (_, i) => <Line key={i} x1={150} y1={16} x2={150} y2={i % 6 ? 26 : 34} transform={`rotate(${i * 15} 150 150)`} stroke={CREAM} strokeWidth={i % 6 ? 2 : 4} />)}
            {['N', 'E', 'S', 'W'].map((d, i) => <Mark key={d} at={i * 90} y={54} size={24} fill={d === 'N' ? '#FF9F86' : CREAM}>{d}</Mark>)}
            <Path d="M150 10 l-15 -8 v28 l15 14 l15 -14 v-28 z" transform={`rotate(${target} 150 150)`} fill={good ? GREEN : BRASS} />
          </Svg>
        </View>
        <View pointerEvents="none" style={[k.fill, k.middle]}>
          <Text style={{ color: good ? GREEN : '#fff', fontSize: 34, fontWeight: '700' }}>{heading === null ? '—' : `${Math.round(heading)}°`}</Text>
          <Text style={{ color: BRASS, fontSize: 15, fontWeight: '600' }}>Face {target}°</Text>
        </View>
      </View>
      <View style={{ width: 0, height: 0, borderLeftWidth: 10, borderRightWidth: 10, borderBottomWidth: 16, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: c.ink, position: 'absolute', top: size - 2 }} />
      <View style={{ height: 6 }} />
      <Foot buttons={[
        ...(!manual && !compass.allowed ? [['Use the compass', () => void compass.ask(), solved] as [string, () => void, boolean]] : []),
        [manual ? 'Use the compass' : 'Use the slider instead', () => { if (manual && !compass.allowed) void compass.ask(); setManual(!manual); }, solved],
        ...(challenge.bearing === undefined ? [['New bearing', another, solved] as [string, () => void, boolean]] : []),
      ].filter((b, i, all) => all.findIndex((x) => x[0] === b[0]) === i) as [string, () => void, boolean][]}>
        {solved ? 'Bearing locked!' : good ? `Hold steady · ${progress}%` : manual ? 'Slide to the bearing, and leave it there.' : compass.problem === 'off' ? 'The compass needs location, which is off for Cluehunt. Use the slider instead.' : compass.problem === 'none' ? 'This phone isn’t giving a compass reading. Use the slider instead.' : heading === null ? 'Hold the phone flat.' : 'Hold the phone flat and turn until the gold mark is at the top.'}
      </Foot>
      {manual && <Slider label="Bearing" value={dial} min={0} max={359} disabled={solved} onChange={setDial} />}
    </View>
  );
}

/* ---------- steady hand ---------- */

/** A ball on a gentle dome, so it always wants to roll off. Tilt counts from how the phone was held at the start. */
export function SteadyHand({ challenge, onDone }: GameProps) {
  const [mode, setMode] = useState<'ready' | 'tilt' | 'sliders'>('ready');
  const [xy, setXy] = useState<[number, number]>([0, 0]);
  const [ball, setBall] = useState<[number, number]>([14, -11]);
  const [solved, setSolved] = useState(false);
  const roll = useRef({ pos: ball, vel: [0, 0] as [number, number], level: null as [number, number] | null, tilt: null as [number, number] | null });
  const sensor = useMovement(mode === 'tilt' && !solved, (_, rest) => {
    const t = tiltOf(rest);
    const level = (roll.current.level ??= t);
    roll.current.tilt = [t[0] - level[0], t[1] - level[1]];
  });
  const going = !solved && (mode === 'sliders' || (mode === 'tilt' && sensor === 'on'));
  useFrames(going, (dt) => {
    const r = roll.current;
    const tilt = mode === 'sliders' ? xy : r.tilt ?? [0, 0];
    const next = C.steadyStep(challenge, r.pos, r.vel, [Math.max(-30, Math.min(30, tilt[0])), Math.max(-30, Math.min(30, tilt[1]))], dt);
    r.pos = next.pos;
    r.vel = next.vel;
    setBall(next.pos);
  });
  const near = C.steadyTolerance(challenge);
  const good = going && Math.abs(ball[0]) <= near && Math.abs(ball[1]) <= near;
  const progress = useHold(ball, good, C.holdSeconds(challenge), !solved, 0, (samples) => {
    if (!C.steadyValid(challenge, samples)) return;
    setSolved(true);
    onDone({ kind: 'steady', samples });
  });
  const begin = (to: 'tilt' | 'sliders') => { roll.current = { pos: [14, -11], vel: [0, 0], level: null, tilt: null }; setXy([0, 0]); setBall([14, -11]); setMode(to); };
  const ring = near * 7 + 26;
  return (
    <View style={[k.game, { alignItems: 'center' }]}>
      <View accessible accessibilityLabel="The ball, and the ring in the middle to keep it in" style={[k.middle, { width: 232, height: 232, borderRadius: 116, borderWidth: 10, borderColor: BRASS_DARK, backgroundColor: SLATE }]}>
        <View style={{ width: ring, height: ring, borderRadius: ring / 2, backgroundColor: good ? '#CFE9DB' : '#F2E7CE', borderWidth: 4, borderColor: '#B5C9BC' }} />
        <View style={{ position: 'absolute', left: 93 + ball[0] * 3.5, top: 93 + ball[1] * 3.5, width: 26, height: 26, borderRadius: 13, backgroundColor: good ? '#2F6B4F' : BRASS, borderWidth: 1, borderColor: '#0006' }} />
      </View>
      <Foot buttons={mode === 'ready' || solved ? [] : [['Start again', () => begin(mode)], [mode === 'tilt' ? 'Use sliders instead' : 'Tilt the phone', () => begin(mode === 'tilt' ? 'sliders' : 'tilt')]]}>
        {solved ? 'Held steady!' : mode === 'ready' ? 'Hold the phone comfortably, then start. However you’re holding it counts as level.' : good ? `Keep it there · ${progress}%` : mode === 'tilt' && sensor === 'none' ? 'This phone can’t sense tilting. Use the sliders instead.' : 'Roll the ball into the middle ring, and keep it there.'}
      </Foot>
      {mode === 'ready' && <View style={{ alignSelf: 'stretch' }}><Button kind="brass" title="Start" onPress={() => begin('tilt')} /></View>}
      {mode === 'sliders' && <>
        <Slider label="Tilt left or right" value={xy[0]} min={-20} max={20} disabled={solved} onChange={(v) => setXy([v, xy[1]])} />
        <Slider label="Tilt up or down" value={xy[1]} min={-20} max={20} disabled={solved} onChange={(v) => setXy([xy[0], v])} />
      </>}
    </View>
  );
}

/* ---------- shake to charge ---------- */

export function ShakeCharge({ challenge, onDone }: GameProps) {
  const need = C.shakeCount(challenge);
  const [bursts, setBursts] = useState<number[]>([]);
  const start = useRef(0);
  const all = useRef<number[]>([]);
  const solved = bursts.length >= need;
  const charge = () => {
    if (all.current.length >= need) return;
    const now = performance.now();
    const t = Math.round(now - start.current);
    const last = all.current[all.current.length - 1];
    if (last !== undefined && t - last < 300) return;
    // Stopped for too long: the charge has drained.
    if (last === undefined || t - last > 7900) { start.current = now; all.current = [0]; } else all.current = [...all.current, t];
    setBursts(all.current);
    fx('knock');
    if (C.shakeValid(challenge, all.current)) onDone({ kind: 'shake', bursts: all.current });
  };
  const sensor = useMovement(!solved, (now, rest) => { if (isShake(now, rest)) charge(); });
  return (
    <View style={[k.game, { alignItems: 'center' }]}>
      <View accessible accessibilityLabel={`Charged ${bursts.length} of ${need}`} style={{ alignItems: 'center' }}>
        <View style={{ width: 50, height: 12, borderTopLeftRadius: 6, borderTopRightRadius: 6, backgroundColor: INK }} />
        <View style={{ width: 130, height: 200, borderRadius: 22, borderWidth: 9, borderColor: INK, backgroundColor: '#DFE8DF', overflow: 'hidden', justifyContent: 'flex-end' }}>
          <View style={{ height: `${(Math.min(need, bursts.length) / need) * 100}%`, backgroundColor: solved ? '#2F6B4F' : '#7FC4A1' }} />
          <View style={[k.fill, k.middle]}><Text style={{ fontSize: 50 }}>⚡</Text></View>
        </View>
      </View>
      <Foot>{solved ? 'Fully charged!' : `${sensor === 'none' ? 'This phone can’t sense shaking, so tap Charge.' : 'Shake the phone, or tap Charge.'} ${bursts.length} of ${need}`}</Foot>
      <View style={{ alignSelf: 'stretch' }}><Button kind="brass" title="Charge" disabled={solved} onPress={charge} /></View>
    </View>
  );
}
