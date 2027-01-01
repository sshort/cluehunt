// What the mini-games share: dragging, timers, movement, and the small controls under a puzzle.
import * as Location from 'expo-location';
import { Accelerometer } from 'expo-sensors';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent, type ViewProps } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { settle, towardsGround, type Reading } from '../motion';
import { C, layoutKey, nextLayout, type Challenge } from '../shared';
import { fx } from '../sound';
import { Button, P, Row, Small } from '../ui';

export interface GameProps {
  challenge: Challenge;
  seedKey: string;
  /** The checkpoint's name, for a generated picture. */
  title: string;
  onDone: (proof: C.Proof) => void;
}

export const INK = '#1F2A24';
export const SLATE = '#2C3832';
export const EDGE = '#56645B';
export const BRASS = '#E3B861';
export const BRASS_DARK = '#8C5C12';
export const CREAM = '#F1EBDD';
export const GREEN = '#7FD1A6';

/** Somewhere to drag: it gets the finger from the first touch, so the page underneath never scrolls instead. */
export function Drag({ children, disabled, onDown, onMove, onUp, ...view }: ViewProps & { disabled?: boolean; onDown?: (x: number, y: number) => void; onMove?: (x: number, y: number) => void; onUp?: () => void }) {
  const now = useRef({ onDown, onMove, onUp });
  now.current = { onDown, onMove, onUp };
  const pan = usePanGesture({
    enabled: !disabled,
    minDistance: 0,
    runOnJS: true,
    disableReanimated: true,
    onBegin: (e) => now.current.onDown?.(e.x, e.y),
    onUpdate: (e) => now.current.onMove?.(e.x, e.y),
    onFinalize: () => now.current.onUp?.(),
  });
  return <GestureDetector gesture={pan}><View collapsable={false} {...view}>{children}</View></GestureDetector>;
}

/** A button that acts the moment it is touched, for games where the timing counts. A lifted finger would be too late. */
export function Touch({ label, onTouch, disabled, ...view }: ViewProps & { label: string; disabled?: boolean; onTouch: () => void }) {
  return <Drag {...view} disabled={disabled} onDown={onTouch} accessible accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={() => { if (!disabled) onTouch(); }} />;
}

/** Something turned by dragging round its middle. Reports whole steps clockwise since the drag began. */
export function Turn({ size, stepDeg, onStart, onTurn, children, ...view }: ViewProps & { size: number; stepDeg: number; disabled?: boolean; onStart: () => void; onTurn: (steps: number) => void }) {
  const d = useRef({ last: 0, total: 0 });
  const angle = (x: number, y: number) => (Math.atan2(y - size / 2, x - size / 2) * 180) / Math.PI;
  return (
    <Drag {...view} style={[{ width: size, height: size, alignSelf: 'center' }, view.style]}
      onDown={(x, y) => { d.current = { last: angle(x, y), total: 0 }; onStart(); }}
      onMove={(x, y) => {
        const a = angle(x, y);
        const by = ((a - d.current.last + 540) % 360) - 180;
        d.current.total += by;
        d.current.last = a;
        onTurn(Math.round(d.current.total / stepDeg));
      }}>
      {children}
    </Drag>
  );
}

/** Its own width on the screen, for drawing to fit. */
export function useWidth(most = 360): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(0);
  return [Math.min(w, most), useCallback((e: LayoutChangeEvent) => setW(Math.floor(e.nativeEvent.layout.width)), [])];
}

/** Timers that stop when the game goes. */
export function useTimers() {
  const all = useRef<ReturnType<typeof setTimeout>[]>([]);
  const stop = useCallback(() => { all.current.forEach(clearTimeout); all.current = []; }, []);
  useEffect(() => stop, [stop]);
  return { stop, later: useCallback((run: () => void, ms: number) => { all.current.push(setTimeout(run, ms)); }, []) };
}

/** Calls `draw` every frame with the seconds since the last, while `on`. */
export function useFrames(on: boolean, draw: (dt: number) => void) {
  const now = useRef(draw);
  now.current = draw;
  useEffect(() => {
    if (!on) return;
    let last = 0;
    let id = requestAnimationFrame(function frame() {
      const t = performance.now();
      if (last) now.current(Math.min(0.05, (t - last) / 1000));
      last = t;
      id = requestAnimationFrame(frame);
    });
    return () => cancelAnimationFrame(id);
  }, [on]);
}

/** A puzzle with other layouts to try: which one this is, its key, and how to get another. */
export function useLayouts({ challenge, seedKey }: GameProps, look: (c: Challenge, key: string) => unknown) {
  const [variant, setVariant] = useState(0);
  return { variant, key: layoutKey(seedKey, variant), another: () => setVariant((v) => nextLayout(v, (n) => JSON.stringify(look(challenge, layoutKey(seedKey, n))))) };
}

/** What's happening, then the small buttons. */
export function Foot({ children, buttons }: { children?: ReactNode; buttons?: [title: string, press: () => void, disabled?: boolean][] }) {
  return (
    <View style={{ gap: 8 }}>
      {children !== undefined && <View accessibilityLiveRegion="polite"><Small style={{ textAlign: 'center' }}>{children}</Small></View>}
      {!!buttons?.length && <Row style={{ justifyContent: 'center', flexWrap: 'wrap' }}>{buttons.map(([title, press, disabled]) => <Button key={title} small kind="outline" title={title} disabled={disabled} onPress={press} />)}</Row>}
    </View>
  );
}

/** How far through: a dot for each step. */
export function Dots({ done, of, label }: { done: number; of: number; label: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${done} of ${of}`} style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
      {Array.from({ length: of }, (_, i) => <View key={i} style={{ width: 13, height: 13, borderRadius: 7, backgroundColor: i < done ? BRASS : '#B9BEB6' }} />)}
    </View>
  );
}

/** A number chosen by sliding, for playing without moving the phone. */
export function Slider({ label, value, min, max, unit = '°', disabled, onChange }: { label: string; value: number; min: number; max: number; unit?: string; disabled?: boolean; onChange: (v: number) => void }) {
  const [w, onLayout] = useWidth(600);
  const set = (v: number) => onChange(Math.max(min, Math.min(max, Math.round(v))));
  const at = (x: number) => w && set(min + ((x - 14) / (w - 28)) * (max - min));
  return (
    <View style={{ gap: 2, alignSelf: 'stretch' }}>
      <P style={{ fontWeight: '500' }}>{label}: {value}{unit}</P>
      <Drag disabled={disabled} onDown={at} onMove={at} onLayout={onLayout} style={{ height: 44, justifyContent: 'center' }} testID={label}
        accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value }} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => set(value + (e.nativeEvent.actionName === 'increment' ? 1 : -1) * Math.max(1, Math.round((max - min) / 40)))}>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: '#B9BEB6' }} />
        <View style={{ position: 'absolute', left: ((value - min) / (max - min)) * Math.max(0, w - 28), width: 28, height: 28, borderRadius: 14, backgroundColor: BRASS, borderWidth: 2, borderColor: BRASS_DARK }} />
      </Drag>
    </View>
  );
}

/* ---------- the phone's sensors ---------- */
// Neither asks for a new permission: the accelerometer needs none, and the compass uses the location one.

/** Reads the accelerometer while `on`: the latest reading, and a settled one. 'none' if the phone hasn't got one. */
export function useMovement(on: boolean, onReading: (now: Reading, rest: Reading) => void): 'waiting' | 'on' | 'none' {
  const [state, setState] = useState<'waiting' | 'on' | 'none'>('waiting');
  const call = useRef(onReading);
  call.current = onReading;
  useEffect(() => {
    if (!on) return;
    setState('waiting');
    let rest: Reading | null = null;
    let sub: { remove: () => void } | undefined;
    try {
      Accelerometer.setUpdateInterval(33);
      sub = Accelerometer.addListener((r) => {
        const now = towardsGround(r, Platform.OS);
        if (!rest) setState('on');
        const was = rest ?? now;
        rest = settle(rest, now);
        call.current(now, was);
      });
    } catch { /* no such sensor: said below, and the on-screen controls still work */ }
    const none = setTimeout(() => { if (!rest) setState('none'); }, 2500);
    return () => { sub?.remove(); clearTimeout(none); };
  }, [on]);
  return state;
}

/** The way the phone is facing, in degrees from north, or why there isn't one. Asks for location only when `ask` is called, and only if joining never did. */
export function useCompass() {
  const [heading, setHeading] = useState<number | null>(null);
  const [problem, setProblem] = useState<'' | 'off' | 'none'>('');
  const [allowed, setAllowed] = useState(false);
  useEffect(() => { void Location.getForegroundPermissionsAsync().then((p) => setAllowed(p.granted)).catch(() => undefined); }, []);
  useEffect(() => {
    if (!allowed) return;
    let sub: Location.LocationSubscription | null = null;
    let over = false;
    let any = false;
    setProblem('');
    // Magnetic north, like a real compass and the website.
    void Location.watchHeadingAsync((h) => { any = true; setProblem(''); setHeading((h.magHeading + 360) % 360); })
      .then((s) => { if (over) s.remove(); else sub = s; }).catch(() => setProblem('none'));
    const none = setTimeout(() => { if (!any) setProblem('none'); }, 3000);
    return () => { over = true; clearTimeout(none); sub?.remove(); };
  }, [allowed]);
  const ask = async () => {
    const p = await Location.requestForegroundPermissionsAsync();
    setAllowed(p.granted);
    if (!p.granted) setProblem('off');
  };
  return { heading, problem, allowed, ask };
}

/**
 * Hold something right for a few seconds. Takes a reading ten times a second and starts again
 * whenever it's wrong; the readings are the proof the server checks.
 */
export function useHold<T extends number[]>(value: T | null, good: boolean, seconds: number, on: boolean, resetKey: unknown, finish: (samples: [number, ...T][]) => void): number {
  const [progress, setProgress] = useState(0);
  const now = useRef({ value, good, finish });
  now.current = { value, good, finish };
  useEffect(() => {
    let samples: [number, ...T][] = [];
    let start = 0;
    setProgress(0);
    if (!on) return;
    const id = setInterval(() => {
      const { value: v, good: ok, finish: done } = now.current;
      const t = performance.now();
      // Wrong, or the phone paused for too long to have been watching.
      if (!v || !ok || (samples.length && t - start - samples[samples.length - 1][0] > 280)) { samples = []; setProgress(0); return; }
      if (samples.length && t - start - samples[samples.length - 1][0] < 60) return;
      if (!samples.length) start = t;
      samples.push([Math.round(t - start), ...v]);
      setProgress(Math.min(100, Math.round((t - start) / (seconds * 10))));
      if (samples.length >= 12 && t - start >= seconds * 1000) {
        const proof = samples;
        samples = [];
        done(proof);
      }
    }, 100);
    return () => clearInterval(id);
  }, [on, seconds, resetKey]);
  return progress;
}

/** A wrong try: the sound, and the words to show. */
export const wrong = (say: (t: string) => void, text: string) => { fx('fail'); say(text); };

export const k = StyleSheet.create({
  game: { gap: 12 },
  panel: { backgroundColor: INK, borderRadius: 14, padding: 12 },
  middle: { alignItems: 'center', justifyContent: 'center' },
  fill: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
});
