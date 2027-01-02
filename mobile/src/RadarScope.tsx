// The radar's scope: you at the centre, rings to scale, and the checkpoint with how sure GPS is of it.
// Turned the way the phone faces when it has a compass, north up when it doesn't. Drawn as the website's is.
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Line, Path, RadialGradient, Stop, Text } from 'react-native-svg';
import type { Reading } from './core/radar';
import { bandFor, compassPoint, fmtDistance, radarScale } from './shared';

const R = 130;
const rad = (deg: number) => (deg * Math.PI) / 180;
const point = (deg: number, r: number) => [150 + r * Math.sin(rad(deg)), 150 - r * Math.cos(rad(deg))] as const;
const label = (m: number) => fmtDistance(m).replace('under 10 m', '10 m');

export function RadarScope({ reading, heading, radiusM, spread, looking }: { reading: Reading | null; heading: number | null; radiusM: number; spread: number; looking: boolean }) {
  const scale = radarScale(reading?.dist ?? 100);
  const up = heading ?? 0;
  const dir = reading?.bearing != null ? reading.bearing - up : null;
  const r = reading ? Math.min(R, (reading.dist / scale) * R) : 0;
  const [bx, by] = point(dir ?? 0, r);
  const [nx, ny] = point(-up, R + 10);
  const fuzz = reading?.acc ? Math.min(R, (reading.acc / scale) * R) : 0;
  const band = reading && bandFor(reading.dist, radiusM);
  const blip = band === 'In the area' || band === 'Hot' ? '#FF6A3D' : band === 'Warm' ? '#F2C14E' : '#7FD1AE';
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={reading ? `Radar: checkpoint ${fmtDistance(reading.dist)} away${reading.bearing != null ? `, ${compassPoint(reading.bearing)}` : ''}` : 'Radar, no reading yet'}
      style={{ backgroundColor: '#16201B', borderRadius: 24, padding: 10 }}>
      <View style={{ width: '100%', maxWidth: 420, alignSelf: 'center', aspectRatio: 1 }}>
        <Svg width="100%" height="100%" viewBox="0 0 300 300">
          <Defs><RadialGradient id="glow"><Stop offset="0" stopColor="#1F3A2C" /><Stop offset="1" stopColor="#16201B" /></RadialGradient></Defs>
          <Circle cx={150} cy={150} r={R} fill="url(#glow)" stroke="#3E6B55" strokeWidth={1.5} />
          {[0.25, 0.5, 0.75].map((f) => <Circle key={f} cx={150} cy={150} r={R * f} fill="none" stroke="#2C4A3B" />)}
          <Line x1={150} y1={150 - R} x2={150} y2={150 + R} stroke="#2C4A3B" />
          <Line x1={150 - R} y1={150} x2={150 + R} y2={150} stroke="#2C4A3B" />
          {[0.5, 1].map((f) => <Text key={f} x={153 + R * f * 0.707} y={160 + R * f * 0.707} fontSize={10} fill="#6FA38A">{label(scale * f)}</Text>)}
          <Text x={nx} y={ny + 4.5} textAnchor="middle" fontSize={13} fontWeight="700" fill="#E9C46A">N</Text>
          {reading && dir !== null && (
            <>
              {fuzz > 2 && <Circle cx={bx} cy={by} r={fuzz} fill={blip} fillOpacity={0.12} stroke={blip} strokeOpacity={0.35} strokeDasharray="3 3" />}
              {spread >= 2 && <Path d={wedge(dir, spread)} fill={blip} fillOpacity={0.16} stroke={blip} strokeOpacity={0.4} />}
              <Line x1={150} y1={150} x2={bx} y2={by} stroke={blip} strokeWidth={2.5} strokeLinecap="round" strokeDasharray="2 6" />
              <Circle cx={bx} cy={by} r={9} fill={blip} />
            </>
          )}
          {reading && dir === null && <Circle cx={150} cy={150} r={Math.max(6, r)} fill="none" stroke={blip} strokeWidth={2} />}
          <Path d="M150 138 L159 160 L150 155 L141 160 Z" fill="#F3EBD8" />
        </Svg>
        {looking && <Sweep />}
      </View>
    </View>
  );
}

/** Goes round while the phone is finding itself. */
function Sweep() {
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const run = Animated.loop(Animated.timing(turn, { toValue: 1, duration: 2400, easing: Easing.linear, useNativeDriver: true, isInteraction: false }));
    run.start();
    return () => run.stop();
  }, [turn]);
  const [x, y] = point(36, R);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }]}>
      <Svg width="100%" height="100%" viewBox="0 0 300 300"><Path d={`M150 150 L150 ${150 - R} A${R} ${R} 0 0 1 ${x} ${y} Z`} fill="#7FD1AE" fillOpacity={0.22} /></Svg>
    </Animated.View>
  );
}

/** A slice from the centre, `half` degrees either side of `dir`; the whole disc from 180. */
function wedge(dir: number, half: number): string {
  if (half >= 179) return `M${150 - R} 150 A${R} ${R} 0 1 0 ${150 + R} 150 A${R} ${R} 0 1 0 ${150 - R} 150 Z`;
  const at = (deg: number) => point(deg, R).map((v) => v.toFixed(1)).join(' ');
  return `M150 150 L${at(dir - half)} A${R} ${R} 0 ${half > 90 ? 1 : 0} 1 ${at(dir + half)} Z`;
}
