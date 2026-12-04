import { afterEach, describe, expect, it, vi } from 'vitest';

function fakeCamera() {
  let opens = 0;
  const tracks: { readyState: string; stop: () => void; applyConstraints: () => Promise<void> }[] = [];
  const getUserMedia = async () => {
    opens++;
    const t = { readyState: 'live', stop() { t.readyState = 'ended'; }, applyConstraints: async () => {} };
    tracks.push(t);
    return { getVideoTracks: () => [t], getTracks: () => [t] } as unknown as MediaStream;
  };
  const store = new Map<string, string>();
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  return { opens: () => opens, tracks };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
});

describe('shared camera', () => {
  it('reuses one open camera across scanners and closes it a minute after the last', async () => {
    vi.useFakeTimers();
    const cam = fakeCamera();
    const { openCamera, releaseCamera, cameraAllowed, HOLD_MS } = await import('./camera');
    expect(await cameraAllowed()).toBe(false);
    await openCamera();
    releaseCamera();
    vi.advanceTimersByTime(HOLD_MS - 1000);
    await openCamera(); // the next screen's scanner, within the minute
    expect(cam.opens()).toBe(1);
    expect(await cameraAllowed()).toBe(true);
    releaseCamera();
    vi.advanceTimersByTime(HOLD_MS);
    expect(cam.tracks[0].readyState).toBe('ended');
    expect(await cameraAllowed()).toBe(true); // remembered: the next scanner starts without a tap
    await openCamera();
    expect(cam.opens()).toBe(2);
  });
});
