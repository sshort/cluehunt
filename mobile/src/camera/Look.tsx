// The camera as something to look through: shows the view and hands over a frame whenever the last one has been
// dealt with. QR codes have their own scanner (src/Scanner.tsx). Pictures never leave the phone.
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Camera, CommonResolutions, useFrameOutput, type Frame as CameraFrame } from 'react-native-vision-camera';
import { createSynchronizable, scheduleOnRN } from 'react-native-worklets';
import { PermissionRow, useCamera } from '../permissions';
import { Button, Card, Notice } from '../ui';
import type { Frame } from './frames';

interface Props {
  height: number;
  /** Look at a frame. The next comes `restMs` after this finishes. */
  onFrame: (frame: Frame, box: { w: number; h: number }) => Promise<void>;
  restMs: number;
  paused?: boolean;
  /** Drawn over the camera. */
  children?: (box: { w: number; h: number }) => ReactNode;
}

/** A build for the simulator, which has no camera, is given an address to fetch frames from instead (e2e/server.mts). */
const TEST_FRAMES = process.env.EXPO_PUBLIC_TEST_FRAMES;

export function Look({ height, onFrame, restMs, paused, children }: Props) {
  const camera = useCamera();
  const focused = useIsFocused();
  const [front, setFront] = useState(AppState.currentState === 'active');
  const [torch, setTorch] = useState(false);
  const [error, setError] = useState(false);
  const [w, setW] = useState(0);
  useEffect(() => {
    const s = AppState.addEventListener('change', (now) => setFront(now === 'active'));
    return () => s.remove();
  }, []);
  const now = useRef({ onFrame, paused, box: { w, h: height } });
  now.current = { onFrame, paused, box: { w, h: height } };
  const look = useCallback(async (frame: Frame) => {
    if (!now.current.paused && now.current.box.w) await now.current.onFrame(frame, now.current.box).catch(() => {}); // the next may do better
  }, []);

  if (camera.state !== 'ready') return camera.state === 'checking' ? null : <Card><PermissionRow kind="camera" permission={camera} /></Card>;
  const on = focused && front && !error;
  return (
    <View style={{ gap: 8 }}>
      <View style={[s.box, { height }]} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
        {on && (TEST_FRAMES ? <TestFrames from={TEST_FRAMES} look={look} restMs={restMs} /> : <Lens look={look} restMs={restMs} torch={torch} onError={() => setError(true)} />)}
        {w > 0 && <View pointerEvents="none" style={StyleSheet.absoluteFill}>{children?.({ w, h: height })}</View>}
      </View>
      {error ? <Notice kind="error">The camera didn’t start. Type the code instead, or close Cluehunt and open it again.</Notice>
        : <Button kind="plain" small title={torch ? 'Turn the light off' : 'Turn the light on'} onPress={() => setTorch(!torch)} />}
    </View>
  );
}

interface Looking {
  look: (frame: Frame) => Promise<void>;
  restMs: number;
}

function Lens({ look, restMs, torch, onError }: Looking & { torch: boolean; onError: () => void }) {
  // Set here when a frame is wanted, and cleared on the camera's own thread as it's taken: all the others are let go at once.
  const wanted = useMemo(() => createSynchronizable(true as boolean), []);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => { gone.current = true; clearTimeout(timer.current); };
  }, []);
  const take = useCallback((data: ArrayBuffer, width: number, height: number, stride: number, blueFirst: boolean) => {
    if (gone.current) return;
    void look({ data: new Uint8Array(data), width, height, stride, blueFirst }).finally(() => {
      if (!gone.current) timer.current = setTimeout(() => wanted.setBlocking(true), restMs);
    });
  }, [look, restMs, wanted]);
  const onFrame = useCallback((frame: CameraFrame) => {
    'worklet';
    try {
      if (!wanted.getBlocking()) return;
      wanted.setBlocking(false);
      scheduleOnRN(take, frame.getPixelBuffer(), frame.width, frame.height, frame.bytesPerRow, frame.pixelFormat === 'rgb-bgra-8-bit');
    } finally {
      frame.dispose();
    }
  }, [take, wanted]);
  // Small, upright and in plain colour. 4:3 is the whole sensor, which is also what the view on screen shows.
  const frames = useFrameOutput({ targetResolution: CommonResolutions.VGA_4_3, pixelFormat: 'rgb', enablePhysicalBufferRotation: true, onFrame, onFrameDropped: ignore });
  const outputs = useMemo(() => [frames], [frames]);
  return <Camera style={StyleSheet.absoluteFill} isActive device="back" orientationSource="interface" resizeMode="cover" outputs={outputs} torchMode={torch ? 'on' : 'off'} onError={onError} />;
}
const ignore = () => {};

function TestFrames({ from, look, restMs }: Looking & { from: string }) {
  useEffect(() => {
    let over = false;
    void (async () => {
      while (!over) {
        try {
          const data = new Uint8Array(await (await fetch(from)).arrayBuffer());
          if (!over) await look({ data, width: 480, height: 640, stride: 480 * 4, blueFirst: false });
        } catch { /* try again */ }
        await new Promise((r) => setTimeout(r, restMs));
      }
    })();
    return () => { over = true; };
  }, [from, look, restMs]);
  return null;
}

const s = StyleSheet.create({ box: { borderRadius: 18, overflow: 'hidden', backgroundColor: '#1B211E' } });
