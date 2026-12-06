// QR camera: the native BarcodeDetector where it really supports QR, and ZXing
// (WebAssembly; jsQR if that can't load; see qrDecode.ts) on every other frame
// regardless, for iOS Safari, desktop and Androids without the detector's QR module.
// Each frame tries one region in turn (scanRegions), so a small, distant or close
// code still reads. Always paired with a manual-code input by the caller.
import { decodeQr } from './qrDecode';
import { useEffect, useRef, useState } from 'react';
import { IconTorch } from './Icons';
import { cameraAllowed, openCamera, releaseCamera } from './camera';
import { cameraFixText } from '../shared/permissionHelp';

interface BarcodeDetectorLike {
  detect(src: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
interface BarcodeDetectorClass {
  new (opts: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: BarcodeDetectorClass;
  }
}

/** The native detector, only if it says it reads QR (some Androids have the API but no QR model). */
async function nativeDetector(): Promise<BarcodeDetectorLike | null> {
  const BD = window.BarcodeDetector;
  if (!BD) return null;
  try {
    const formats = (await BD.getSupportedFormats?.()) ?? ['qr_code'];
    return formats.includes('qr_code') ? new BD({ formats: ['qr_code'] }) : null;
  } catch {
    return null;
  }
}

/**
 * The decoder in a background worker, one frame at a time, so decoding (tens of ms a frame
 * on a phone) doesn't stall the page. Falls back to the main thread if workers fail.
 */
type Decode = (data: Uint8ClampedArray, w: number, h: number) => Promise<string>;
function makeDecoder(): { decode: Decode; close: () => void } {
  const local: Decode = (data, w, h) => decodeQr(data, w, h);
  let worker: Worker | null = null;
  try {
    worker = new Worker(new URL('./qrWorker.ts', import.meta.url), { type: 'module' });
  } catch {
    return { decode: local, close: () => {} };
  }
  let next = 0;
  const waiting = new Map<number, (text: string) => void>();
  let broken = false;
  worker.onmessage = (e: MessageEvent<{ id: number; text: string }>) => {
    waiting.get(e.data.id)?.(e.data.text);
    waiting.delete(e.data.id);
  };
  worker.onerror = () => {
    broken = true; // e.g. a browser that can't start module workers: decode here instead
    waiting.forEach((done) => done(''));
    waiting.clear();
  };
  return {
    decode: (data, w, h) => {
      if (broken || !worker) return local(data, w, h);
      const id = ++next;
      return new Promise<string>((done) => {
        // A worker that never answers (it shouldn't) mustn't stop the scanning: decode here from then on.
        const late = setTimeout(() => {
          if (waiting.delete(id)) {
            broken = true;
            done('');
          }
        }, 4000); // the first frame also loads the decoder
        waiting.set(id, (text) => {
          clearTimeout(late);
          done(text);
        });
        worker!.postMessage({ id, buf: data.buffer, w, h }, [data.buffer]);
      });
    },
    close: () => worker?.terminate(),
  };
}

/**
 * Where the decoder looks in a w×h frame, one region a frame in turn: the middle square
 * (where the viewfinder is) at up to 800 px; the whole frame at up to 1280 px wide;
 * a tight middle crop at full resolution, for a small or distant code; and the
 * whole frame shrunk to 480 px, which reads a big, close or slightly blurred code
 * that the full-size frames miss.
 */
export function scanRegions(w: number, h: number): { sx: number; sy: number; sw: number; sh: number; dw: number; dh: number }[] {
  const side = Math.round(Math.min(w, h) * 0.75);
  const cs = Math.min(side, 800);
  const fw = Math.min(w, 1280);
  const tight = Math.round(Math.min(w, h) * 0.4);
  const sw = Math.min(w, 480);
  return [
    { sx: Math.round((w - side) / 2), sy: Math.round((h - side) / 2), sw: side, sh: side, dw: cs, dh: cs },
    { sx: 0, sy: 0, sw: w, sh: h, dw: fw, dh: Math.round((h / w) * fw) },
    { sx: Math.round((w - tight) / 2), sy: Math.round((h - tight) / 2), sw: tight, sh: tight, dw: Math.min(tight, 600), dh: Math.min(tight, 600) },
    { sx: 0, sy: 0, sw: w, sh: h, dw: sw, dh: Math.round((h / w) * sw) },
  ];
}

/**
 * Read a QR code from a photo (the phone's own camera, which focuses properly):
 * the whole picture at several sizes, then the middle, trying light-on-dark too.
 */
export async function decodePhoto(file: Blob): Promise<string> {
  const img = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const long = Math.max(img.width, img.height);
  // Small first: shrinking is quick and averages out a photo's grain. Then larger, for a
  // small code in a big picture, then the middle of the picture. A softened pass (grain) comes early.
  const tries: [number, number, number, number, number, string][] = []; // sx, sy, sw, sh, target long side, filter
  const m = Math.round(Math.min(img.width, img.height) * 0.6);
  const mid: [number, number, number, number] = [Math.round((img.width - m) / 2), Math.round((img.height - m) / 2), m, m];
  tries.push([0, 0, img.width, img.height, Math.min(800, long), 'none'], [0, 0, img.width, img.height, Math.min(800, long), 'blur(1px)']);
  for (const size of [500, 1200, 1600]) tries.push([0, 0, img.width, img.height, Math.min(size, long), 'none']);
  for (const size of [800, 500]) tries.push([...mid, Math.min(size, m), 'none']);
  tries.push([0, 0, img.width, img.height, Math.min(1200, long), 'blur(1px)']);
  try {
    for (const [sx, sy, sw, sh, target, filter] of tries) {
      const k = target / Math.max(sw, sh);
      canvas.width = Math.max(1, Math.round(sw * k));
      canvas.height = Math.max(1, Math.round(sh * k));
      ctx.filter = filter; // ignored where unsupported: that pass is then just a repeat
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      ctx.filter = 'none';
      const found = await decodeQr(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, true);
      if (found) return found;
    }
  } finally {
    img.close();
  }
  return '';
}

export function Scanner({ onResult, hint, height = 330, paused = false }: { onResult: (text: string) => void; hint: string; height?: number; paused?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'idle' | 'starting' | 'running' | 'error'>('idle');
  const [error, setError] = useState('');
  const [torch, setTorch] = useState(false);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [photoNote, setPhotoNote] = useState('');
  const photoInput = useRef<HTMLInputElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const cb = useRef(onResult);
  cb.current = onResult;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const holding = useRef(false);
  const stop = () => {
    stream.current = null;
    if (holding.current) {
      holding.current = false;
      const track = video.current?.srcObject instanceof MediaStream ? video.current.srcObject.getVideoTracks()[0] : undefined;
      track?.applyConstraints({ advanced: [{ torch: false } as MediaTrackConstraintSet] }).catch(() => {});
      releaseCamera();
    }
  };

  useEffect(() => {
    // Already allowed: start straight away, no tap needed.
    let on = true;
    void cameraAllowed().then((ok) => {
      if (on && ok) void start();
    });
    return () => {
      on = false;
      stop();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function start() {
    if (stream.current) return;
    setState('starting');
    setError('');
    try {
      const s = await openCamera();
      holding.current = true;
      if (!video.current) return stop(); // closed while the camera opened
      stream.current = s;
      const track = s.getVideoTracks()[0];
      const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean; zoom?: { min: number; max: number } };
      setTorchAvailable(!!caps.torch);
      if (caps.zoom && caps.zoom.max >= 2) setZoomRange({ min: caps.zoom.min, max: caps.zoom.max });
      const v = video.current;
      v.srcObject = s;
      await v.play();
      setState('running');
      void loop();
    } catch (e) {
      setState('error');
      setError(e instanceof Error && e.name === 'NotAllowedError' ? `Camera is blocked. ${cameraFixText()} Or type the code instead.` : e instanceof Error ? e.message : 'Camera unavailable.');
    }
  }

  async function loop() {
    const v = video.current;
    if (!v || !stream.current) return;
    const detector = await nativeDetector();
    const decoder = makeDecoder();
    let n = 0;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    let last = '';
    let lastAt = 0;
    const emit = (text: string) => {
      const now = Date.now();
      if (text === last && now - lastAt < 3000) return; // de-bounce repeats
      last = text;
      lastAt = now;
      cb.current(text);
    };
    const tick = async () => {
      if (!stream.current) return decoder.close();
      if (!pausedRef.current && v.readyState >= 2) {
        try {
          n++;
          let found = '';
          if (detector && n % 2) found = (await detector.detect(v))[0]?.rawValue ?? '';
          else if (v.videoWidth) {
            const regions = scanRegions(v.videoWidth, v.videoHeight);
            const r = regions[Math.floor(n / 2) % regions.length];
            canvas.width = r.dw;
            canvas.height = r.dh;
            ctx.drawImage(v, r.sx, r.sy, r.sw, r.sh, 0, 0, r.dw, r.dh);
            found = await decoder.decode(ctx.getImageData(0, 0, r.dw, r.dh).data, r.dw, r.dh);
          }
          if (found) emit(found);
        } catch {
          /* keep scanning */
        }
      }
      setTimeout(tick, 120);
    };
    tick();
  }

  /** 1× → 2× → 3× → 1×: a code across the room fills more of the picture, and stays in focus. */
  async function nextZoom() {
    const track = stream.current?.getVideoTracks()[0];
    if (!track || !zoomRange) return;
    const steps = [1, 2, 3].filter((z) => z >= zoomRange.min && z <= zoomRange.max);
    const to = steps[(steps.indexOf(zoom) + 1) % steps.length] ?? 1;
    try {
      await track.applyConstraints({ advanced: [{ zoom: to } as MediaTrackConstraintSet] });
      setZoom(to);
    } catch {
      setZoomRange(null);
    }
  }

  /** A tap on the picture refocuses there, where the camera allows it (Android Chrome). */
  function focusAt(e: React.PointerEvent<HTMLDivElement>) {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    const r = e.currentTarget.getBoundingClientRect();
    const point = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    track.applyConstraints({ advanced: [{ pointsOfInterest: [point], focusMode: 'single-shot' } as MediaTrackConstraintSet] })
      .then(() => setTimeout(() => track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {}), 1500))
      .catch(() => {});
  }

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setPhotoNote('Reading the photo…');
    try {
      const text = await decodePhoto(file);
      if (text) {
        setPhotoNote('');
        cb.current(text);
      } else setPhotoNote('No QR code found in that photo. Fill the picture with the code, keep it sharp, and try again.');
    } catch {
      setPhotoNote('Couldn’t open that photo. Try again.');
    }
  }

  async function toggleTorch() {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      setTorchAvailable(false);
    }
  }

  return (
    <div className="col" style={{ gap: 8, flex: 'none' }}>
    <div onPointerUp={state === 'running' ? focusAt : undefined} style={{ position: 'relative', height, borderRadius: 18, background: '#1B211E', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
      <video ref={video} className="cam-video" playsInline muted disablePictureInPicture disableRemotePlayback controls={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: state === 'running' ? 1 : 0 }} />
      {state !== 'running' && <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at 50% 45%,#36413B 0%,#1B211E 70%)' }} />}
      <div style={{ position: 'relative', width: 200, height: 200 }}>
        {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
          <span key={c} style={{ position: 'absolute', width: 36, height: 36, [c[0] === 't' ? 'top' : 'bottom']: 0, [c[1] === 'l' ? 'left' : 'right']: 0, [`border${c[0] === 't' ? 'Top' : 'Bottom'}`]: '4px solid #fff', [`border${c[1] === 'l' ? 'Left' : 'Right'}`]: '4px solid #fff', [`border${c[0] === 't' ? 'Top' : 'Bottom'}${c[1] === 'l' ? 'Left' : 'Right'}Radius`]: 12 }} />
        ))}
        <span style={{ position: 'absolute', left: 12, right: 12, top: 98, height: 2, background: '#9FD6B8', animation: state === 'running' ? 'scanline 2.4s ease-in-out infinite' : 'none' }} />
        {state !== 'running' && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <button className="btn" onClick={start} disabled={state === 'starting'} style={{ background: '#fff', color: 'var(--ink)' }}>
              {state === 'starting' ? 'Opening camera…' : state === 'error' ? 'Try camera again' : 'Start camera'}
            </button>
          </div>
        )}
      </div>
      <div style={{ position: 'absolute', left: 12, right: 12, bottom: 16, textAlign: 'center', color: state === 'error' ? '#F4C7B8' : '#fff', fontSize: 13 }}>{state === 'error' ? error : hint}</div>
      {zoomRange && (
        <button aria-label={`Zoom ${zoom}×: change`} onClick={nextZoom} style={{ position: 'absolute', left: 12, top: 12, height: 44, minWidth: 44, padding: '0 10px', borderRadius: 22, border: 0, background: zoom > 1 ? '#E3B861' : 'rgba(255,255,255,.16)', color: zoom > 1 ? '#2A1E06' : '#fff', fontWeight: 600 }}>
          {zoom}×
        </button>
      )}
      {torchAvailable && (
        <button aria-label="Torch" aria-pressed={torch} onClick={toggleTorch} style={{ position: 'absolute', right: 12, top: 12, width: 44, height: 44, borderRadius: 22, border: 0, background: torch ? '#E3B861' : 'rgba(255,255,255,.16)', color: torch ? '#2A1E06' : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <IconTorch size={20} />
        </button>
      )}
    </div>
    <input ref={photoInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = ''; }} />
    <button type="button" className="mini" style={{ alignSelf: 'center' }} onClick={() => photoInput.current?.click()}>Camera struggling? Take a photo of the code</button>
    {photoNote && <span className="small" role="status" style={{ textAlign: 'center' }}>{photoNote}</span>}
    </div>
  );
}
