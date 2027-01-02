// The venue's plan, when the hunt lets players open it: the pictures and room names, never the checkpoints.
import { useEffect, useRef, useState } from 'react';
import { Image, Modal, Text, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useWidth } from './games/kit';
import { pictureUri } from './pictures';
import { E, type Hunt } from './shared';
import { Button, Card, Choice, H2, Notice, Row, Small, useColours } from './ui';

type Floor = ReturnType<typeof E.floorsOf>[number];
const plansOf = (hunt: Hunt) => (hunt.playerPlan ? E.floorsOf(hunt).filter((f) => f.plan) : []);

export function VenuePlan({ hunt }: { hunt: Hunt }) {
  const c = useColours();
  const floors = plansOf(hunt);
  const [floorId, setFloor] = useState('');
  const [open, setOpen] = useState(false);
  const floor = floors.find((f) => f.id === floorId) ?? floors[0];
  if (!floor) return null;
  const choose = floors.length > 1 && <Choice value={floor.id} onChange={setFloor} options={floors.map((f) => [f.id, f.name])} />;
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}><H2>Venue plan</H2><Button small kind="outline" title="Full screen" onPress={() => setOpen(true)} /></Row>
      {choose}
      <Picture key={floor.id} floor={floor} />
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        {/* A modal is a screen of its own: taps and the notch need setting up again. */}
        <GestureHandlerRootView style={{ flex: 1 }}>
          <SafeAreaProvider>
            <SafeAreaView style={{ flex: 1, backgroundColor: c.bg, padding: 16, gap: 12 }}>
              <Row style={{ justifyContent: 'space-between' }}><H2 style={{ flex: 1 }}>{hunt.venue || 'Venue plan'}</H2><Button small kind="outline" title="Close" onPress={() => setOpen(false)} /></Row>
              {choose}
              <Zoom key={floor.id}><Picture floor={floor} /></Zoom>
            </SafeAreaView>
          </SafeAreaProvider>
        </GestureHandlerRootView>
      </Modal>
    </Card>
  );
}

/** One floor, as wide as there's room for. Room names sit in a space 100 wide and 70 high, stretched over the picture. */
function Picture({ floor }: { floor: Floor }) {
  const [w, onLayout] = useWidth(2000);
  const uri = pictureUri(floor.plan!);
  const shaped = !floor.fit || floor.fit === 'shape';
  const [ratio, setRatio] = useState(0.7);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!shaped) return;
    let here = true;
    Image.getSize(uri, (x, y) => { if (here && x && y) setRatio(Math.min(3, Math.max(0.2, y / x))); }, () => undefined);
    return () => { here = false; };
  }, [uri, shaped]);
  if (failed) return <Notice>The plan couldn’t be fetched. Try again when you have signal.</Notice>;
  return (
    <View onLayout={onLayout} style={{ width: '100%' }}>
      {w > 0 && (
        <View style={{ width: w, height: w * ratio, backgroundColor: '#FFFFFF', borderRadius: 8, overflow: 'hidden' }}>
          <Image accessibilityLabel={`Plan: ${floor.name}`} source={{ uri }} onError={() => setFailed(true)} resizeMode={shaped ? 'stretch' : floor.fit === 'fill' ? 'cover' : 'contain'} style={{ width: '100%', height: '100%' }} />
          {floor.rooms?.map((r, i) => (
            <View key={i} pointerEvents="none" style={{ position: 'absolute', left: (r.x / 100) * w - 60, top: (r.y / 70) * w * ratio - 9, width: 120, alignItems: 'center' }}>
              <Text numberOfLines={1} style={{ fontSize: 11, lineHeight: 16, fontWeight: '600', color: '#1F2A24', backgroundColor: 'rgba(255,255,255,.8)', borderRadius: 4, paddingHorizontal: 4, overflow: 'hidden' }}>{r.name}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const MOST = 6;
/** Pinch or double-tap to zoom, and drag to look round. The buttons do the same for anyone who can't pinch. */
function Zoom({ children }: { children: React.ReactNode }) {
  const [at, setAt] = useState({ k: 1, x: 0, y: 0 });
  const box = useRef({ w: 0, h: 0 });
  const from = useRef(at);
  const now = useRef(at);
  now.current = at;
  const go = (k: number, x: number, y: number) => {
    const size = Math.min(MOST, Math.max(1, k));
    const keep = (v: number, room: number) => Math.min(((size - 1) * room) / 2, Math.max(((1 - size) * room) / 2, v));
    setAt({ k: size, x: keep(x, box.current.w), y: keep(y, box.current.h) });
  };
  const by = (times: number) => go(now.current.k * times, now.current.x * times, now.current.y * times);
  const pinch = usePinchGesture({ runOnJS: true, disableReanimated: true, onActivate: () => { from.current = now.current; }, onUpdate: (e) => go(from.current.k * e.scale, now.current.x, now.current.y) });
  const last = useRef({ x: 0, y: 0 });
  const pan = usePanGesture({ runOnJS: true, disableReanimated: true, onActivate: () => { last.current = { x: 0, y: 0 }; }, onUpdate: (e) => {
    go(now.current.k, now.current.x + e.translationX - last.current.x, now.current.y + e.translationY - last.current.y);
    last.current = { x: e.translationX, y: e.translationY };
  } });
  const tap = useTapGesture({ runOnJS: true, disableReanimated: true, numberOfTaps: 2, onActivate: () => (now.current.k > 1 ? go(1, 0, 0) : by(2.5)) });
  return (
    <>
      <GestureDetector gesture={useSimultaneousGestures(pinch, pan, tap)}>
        <View collapsable={false} onLayout={(e) => { box.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }; }} style={{ flex: 1, overflow: 'hidden', justifyContent: 'center' }}>
          <View style={{ transform: [{ translateX: at.x }, { translateY: at.y }, { scale: at.k }] }}>{children}</View>
        </View>
      </GestureDetector>
      <Row style={{ justifyContent: 'center' }}>
        <Button small kind="outline" title="Smaller" disabled={at.k <= 1} onPress={() => by(1 / 1.5)} />
        <Button small kind="outline" title="Bigger" disabled={at.k >= MOST} onPress={() => by(1.5)} />
      </Row>
      <Small style={{ textAlign: 'center' }}>Pinch or double-tap to zoom, and drag to look round.</Small>
    </>
  );
}
