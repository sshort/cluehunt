// Mini-games built natively so far. The rules and the checking are the website's (src/shared/challenges.ts).
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { C, layoutKey, nextLayout, type Challenge } from '../shared';
import { Button, Row, Small } from '../ui';

export interface GameProps {
  challenge: Challenge;
  seedKey: string;
  onDone: (proof: C.Proof) => void;
}

function Switches({ challenge, seedKey, onDone }: GameProps) {
  const [variant, setVariant] = useState(0);
  const [presses, setPresses] = useState<number[]>([]);
  const start = useMemo(() => C.switchStart(challenge, layoutKey(seedKey, variant)), [challenge, seedKey, variant]);
  const state = presses.reduce(C.pressSwitch, start);
  const solved = state.every(Boolean);
  const sent = useRef(false);
  useEffect(() => {
    if (!solved || sent.current) return;
    sent.current = true;
    onDone({ kind: 'switches', presses, variant });
  }, [solved, presses, variant, onDone]);
  return (
    <View style={{ gap: 12 }}>
      <View style={s.panel}>
        {state.map((on, i) => (
          <Pressable key={i} accessibilityRole="switch" accessibilityLabel={`Switch ${i + 1}`} accessibilityState={{ checked: on }} disabled={solved} style={s.switch}
            onPress={() => { void Haptics.selectionAsync(); setPresses([...presses, i]); }}>
            <View style={[s.lamp, on && s.lit]} />
            <View style={s.slot}><View style={[s.lever, on ? { top: 3, backgroundColor: '#E8E3D6' } : { bottom: 3 }]} /></View>
          </Pressable>
        ))}
      </View>
      <Row style={{ justifyContent: 'space-between' }}>
        <Small>{state.filter(Boolean).length} of {state.length} lit · {presses.length} moves</Small>
        <Row>
          <Button small kind="outline" title="Reset" disabled={solved || !presses.length} onPress={() => setPresses([])} />
          <Button small kind="outline" title="New layout" disabled={solved} onPress={() => { setVariant(nextLayout(variant, (v) => C.switchStart(challenge, layoutKey(seedKey, v)).join())); setPresses([]); }} />
        </Row>
      </Row>
    </View>
  );
}

function Activity({ onDone }: GameProps) {
  return <Button kind="brass" title="We’ve done it" onPress={() => onDone({ kind: 'activity' })} />;
}

export const GAMES: Partial<Record<Challenge['kind'], ComponentType<GameProps>>> = { switches: Switches, activity: Activity };

const s = StyleSheet.create({
  panel: { flexDirection: 'row', gap: 8, backgroundColor: '#1F2A24', borderRadius: 14, paddingVertical: 18, paddingHorizontal: 10 },
  switch: { flex: 1, alignItems: 'center', gap: 12 },
  lamp: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#3A463F' },
  lit: { backgroundColor: '#E3B861', shadowColor: '#E3B861', shadowOpacity: 0.8, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
  slot: { width: 32, height: 54, borderRadius: 8, backgroundColor: '#2C3832', borderWidth: 1, borderColor: '#56645B' },
  lever: { position: 'absolute', left: 3, right: 3, height: 23, borderRadius: 5, backgroundColor: '#8A938D' },
});
