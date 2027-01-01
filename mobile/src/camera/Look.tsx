// The camera as something to look through: shows the view and hands over a frame whenever the last one has been
// dealt with. QR codes have their own scanner (src/Scanner.tsx). Pictures never leave the phone.
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Camera, CommonResolutions, useCameraDevice, useFrameOutput, type Frame as CameraFrame } from 'react-native-vision-camera';
import { createSynchronizable, scheduleOnRN } from 'react-native-worklets';
import { PermissionRow, useCamera } from '../permissions';
import { Button, Card, Notice, P } from '../ui';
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
/** How long after an error to wait for a picture before saying the camera didn't start. */
const GIVE_UP_MS = 4000;

export function Look({ height, onFrame, restMs, paused, children }: Props) {
  const camera = useCamera();
  const focused = useIsFocused();
  const [front, setFront] = useState(AppState.currentState === 'active');
  // Left alone until it's used: even "off" is an error on an Android phone without a light, or whose camera is still starting.
  const [torch, setTorch] = useState<boolean>();
  const hasTorch = useCameraDevice('back')?.hasTorch;
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const doubt = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(doubt.current), []);
  // Plenty of errors pass by themselves. One only matters if no picture follows it.
  const onError = useCallback((e: Error) => {
    console.warn(`Camera: ${e.message}`);
    doubt.current ??= setTimeout(() => setError(true), GIVE_UP_MS); // from the first of a run of errors
  }, []);
  const [w, setW] = useState(0);
  useEffect(() => {
    const s = AppState.addEventListener('change', (now) => setFront(now === 'active'));
    return () => s.remove();
  }, []);
  const now = useRef({ onFrame, paused, box: { w, h: height } });
  now.current = { onFrame, paused, box: { w, h: height } };
  const look = useCallback(async (frame: Frame) => {
    clearTimeout(doubt.current);
    doubt.current = undefined;
    setError(false);
    if (!now.current.paused && now.current.box.w) await now.current.onFrame(frame, now.current.box).catch(() => {}); // the next may do better
  }, []);

  if (camera.state !== 'ready') return camera.state === 'checking' ? null : <Card><PermissionRow kind="camera" permission={camera} /></Card>;
  const on = focused && front;
  return (
    <View style={{ gap: 8 }}>
      <View style={[s.box, { height }]} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
        {on && (TEST_FRAMES ? <TestFrames from={TEST_FRAMES} look={look} restMs={restMs} /> : <Lens key={attempt} look={look} restMs={restMs} torch={torch} onError={onError} />)}
        {w > 0 && <View pointerEvents="none" style={StyleSheet.absoluteFill}>{children?.({ w, h: height })}</View>}
      </View>
      {error ? (
        <Notice kind="error">
          <P>The camera didn’t start. Try again, or type the code instead.</P>
          <Button small kind="outline" title="Try again" onPress={() => { setError(false); clearTimeout(doubt.current); doubt.current = undefined; setAttempt(attempt + 1); onError(new Error('trying again')); }} />
        </Notice>
      ) : hasTorch && <Button kind="plain" small title={torch ? 'Turn the light off' : 'Turn the light on'} onPress={() => setTorch(!torch)} />}
    </View>
  );
}

interface Looking {
  look: (frame: Frame) => Promise<void>;
  restMs: number;
}

function Lens({ look, restMs, torch, onError }: Looking & { torch?: boolean; onError: (e: Error) => void }) {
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
  // One frame that can't be read is no matter: say so, and have another.
  const unread = useCallback((why: string) => {
    if (gone.current) return;
    onError(new Error(why));
    timer.current = setTimeout(() => wanted.setBlocking(true), restMs);
  }, [onError, restMs, wanted]);
  const onFrame = useCallback((frame: CameraFrame) => {
    'worklet';
    try {
      if (!wanted.getBlocking()) return;
      wanted.setBlocking(false);
      // Android gives the pixels as one plane. Its whole-frame buffer locks the phone's graphics memory, which some refuse
      // as the camera already has it locked. An iPhone has no planes for a plain colour picture, only the whole frame.
      const planes = frame.getPlanes();
      const from = planes.length === 1 ? planes[0] : frame;
      scheduleOnRN(take, from.getPixelBuffer(), frame.width, frame.height, from.bytesPerRow, frame.pixelFormat === 'rgb-bgra-8-bit');
    } catch (e) {
      scheduleOnRN(unread, String(e));
    } finally {
      frame.dispose();
    }
  }, [take, unread, wanted]);
  // Small, upright and in plain colour. 4:3 is the whole sensor, which is also what the view on screen shows.
  const frames = useFrameOutput({ targetResolution: CommonResolutions.VGA_4_3, pixelFormat: 'rgb', enablePhysicalBufferRotation: true, onFrame, onFrameDropped: ignore });
  const outputs = useMemo(() => [frames], [frames]);
  return <Camera style={StyleSheet.absoluteFill} isActive device="back" orientationSource="interface" resizeMode="cover" outputs={outputs} torchMode={torch === undefined ? undefined : torch ? 'on' : 'off'} onError={onError} />;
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
