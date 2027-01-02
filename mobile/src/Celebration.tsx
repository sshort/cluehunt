// A short burst of streamers, confetti and fireworks over the whole screen when a checkpoint is solved.
// It never takes a tap, plays once for each `id`, and not at all for people who ask their phone for less movement.
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Path as Line } from 'react-native-svg';
import { party, type Path } from './party';

const played = new Set<string>();

/** `big`: the grand finish (more fireworks, for longer). */
export function Celebration({ id, big }: { id: string; big?: boolean }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (played.has(id)) return;
    let here = true;
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((less) => {
      if (!here || less) return;
      played.add(id);
      setOn(true);
    });
    return () => { here = false; };
  }, [id]);
  return on ? <Burst big={big} onEnd={() => setOn(false)} /> : null;
}

function Burst({ big, onEnd }: { big?: boolean; onEnd: () => void }) {
  const { width, height } = useWindowDimensions();
  const [p] = useState(() => party(width, height, big));
  const [t] = useState(() => new Animated.Value(0)); // ms since the start
  useEffect(() => {
    // Played by the phone itself, so it stays smooth while the app is busy.
    const run = Animated.timing(t, { toValue: p.ms, duration: p.ms, easing: Easing.linear, useNativeDriver: true, isInteraction: false });
    run.start(({ finished }) => { if (finished) onEnd(); });
    return () => run.stop();
  }, []);

  const follow = ({ at, to }: Path) => t.interpolate({ inputRange: at, outputRange: to, extrapolate: 'clamp' });
  const turn = (degrees: number) => t.interpolate({ inputRange: [0, p.ms], outputRange: ['0deg', `${degrees}deg`] });
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { overflow: 'hidden', opacity: follow({ at: [p.ms - 900, p.ms], to: [1, 0] }) }]}>
      {p.rockets.map((r, i) => (
        <Animated.View key={`r${i}`} style={[s.piece, { opacity: follow(r.opacity), transform: [{ translateX: follow(r.x) }, { translateY: follow(r.y) }] }]}>
          <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: r.colour }} />
          <View style={{ width: 2, height: 14, marginLeft: 1.5, backgroundColor: 'rgba(227,184,97,.5)' }} />
        </Animated.View>
      ))}
      {p.sparks.map((k, i) => (
        <Animated.View key={`k${i}`} style={[s.piece, s.spark, { backgroundColor: k.colour, opacity: follow(k.opacity), transform: [{ translateX: follow(k.x) }, { translateY: follow(k.y) }] }]} />
      ))}
      {p.streamers.map((r, i) => (
        <Animated.View key={`s${i}`} style={[s.piece, { transform: [{ translateX: follow(r.x) }, { translateY: follow(r.y) }, { rotate: t.interpolate({ inputRange: r.sway.at, outputRange: r.sway.to.map((v) => `${(v * 14).toFixed(2)}deg`) }) }, { scaleX: follow(r.sway) }] }]}>
          <Svg width={28} height={r.len + r.w}><Line d={ribbon(r.len, r.w)} stroke={r.colour} strokeWidth={r.w} strokeLinecap="round" fill="none" /></Svg>
        </Animated.View>
      ))}
      {p.confetti.map((c, i) => (
        <Animated.View key={`c${i}`} style={[s.piece, { width: c.size, height: c.size, backgroundColor: c.colour, transform: [{ translateX: follow(c.x) }, { translateY: follow(c.y) }, { rotate: turn(c.turn) }, { rotateX: turn(c.flip) }] }]} />
      ))}
    </Animated.View>
  );
}

/** A wavy line hanging down. */
const ribbon = (len: number, w: number) => Array.from({ length: 11 }, (_, j) => `${j ? 'L' : 'M'}${(14 + Math.sin(j * 0.7) * 8).toFixed(1)} ${(w / 2 + (len * j) / 10).toFixed(1)}`).join('');

const s = StyleSheet.create({
  piece: { position: 'absolute', left: 0, top: 0 },
  spark: { width: 5, height: 5, borderRadius: 2.5 },
});
