import { Tabs } from 'expo-router/js-tabs';
import type { ColorValue } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useGame } from '../../../../../src/game';
import { featuresOf } from '../../../../../src/shared';
import { useColours } from '../../../../../src/ui';

const icon = (d: string) => ({ color, size }: { color: ColorValue; size: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
);
const clue = icon('M6 3h9l4 4v14H6zM9 12h7M9 16h5');
const scan = icon('M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M4 12h16');
const meter = icon('M4 17a8 8 0 1 1 16 0M12 17l4-6');
const ranks = icon('M5 20v-7h4v7M10 20V5h4v15M15 20v-10h4v10M3 20h18');
const about = icon('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 11v5M12 8v.01');

export default function PlayTabs() {
  const c = useColours();
  const hunt = useGame().hunt;
  const f = hunt && featuresOf(hunt);
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: c.green, tabBarInactiveTintColor: c.body, tabBarStyle: { backgroundColor: c.card, borderTopColor: c.border } }}>
      <Tabs.Screen name="clue" options={{ title: 'Clue', tabBarIcon: clue }} />
      <Tabs.Screen name="scan" options={{ title: f?.qr ? 'Scan' : 'Code', tabBarIcon: scan }} />
      <Tabs.Screen name="hot-cold" options={{ title: hunt?.hotColdView === 'radar' ? 'Radar' : 'Hot / Cold', tabBarIcon: meter, href: f?.hotCold ? undefined : null }} />
      <Tabs.Screen name="ranks" options={{ title: 'Ranks', tabBarIcon: ranks, href: f?.leaderboard ? undefined : null }} />
      <Tabs.Screen name="about" options={{ title: 'About', tabBarIcon: about }} />
    </Tabs>
  );
}
