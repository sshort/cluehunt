import { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { pictureUri } from '../pictures';

const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** A picture's traced edges in yellow with a dark rim, to line the view up: bold enough for a bright sky and a dark doorway alike. */
export function Outline({ src, fit = 'cover' }: { src: string; fit?: 'cover' | 'stretch' }) {
  const source = useMemo(() => ({ uri: pictureUri(src) }), [src]);
  const layer = (x: number, y: number, tintColor: string, key: string) => <Image key={key} source={source} resizeMode={fit} style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', tintColor, transform: [{ translateX: x }, { translateY: y }] }]} />;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { opacity: 0.9 }]}>
      {AROUND.map(([x, y]) => layer(x * 2, y * 2, '#000000', `dark${x}${y}`))}
      {AROUND.map(([x, y]) => layer(x, y, '#FFE14D', `line${x}${y}`))}
    </View>
  );
}
