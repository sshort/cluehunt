// QR camera: native BarcodeDetector where available, jsQR as the fallback
// (iOS Safari). Always paired with a manual-code input by the caller.
import jsQR from 'jsqr';
import { useEffect, useRef, useState } from 'react';
import { IconTorch } from './Icons';

interface BarcodeDetectorLike {
  detect(src: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
  }
}

export function Scanner({ onResult, hint, height = 330, paused = false }: { onResult: (text: string) => void; hint: string; height?: number; paused?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'idle' | 'starting' | 'running' | 'error'>('idle');
  const [error, setError] = useState('');
  const [torch, setTorch] = useState(false);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const stream = useRef<MediaStream | null>(null);
  const cb = useRef(onResult);
  cb.current = onResult;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const stop = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };

  useEffect(() => stop, []);

  async function start() {
    setState('starting');
    setError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser can’t open the camera here. Type the code instead.');
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      stream.current = s;
      const track = s.getVideoTracks()[0];
      const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
      setTorchAvailable(!!caps.torch);
      const v = video.current!;
      v.srcObject = s;
      await v.play();
      setState('running');
      loop();
    } catch (e) {
      setState('error');
      setError(e instanceof Error && e.name === 'NotAllowedError' ? 'Camera permission was declined. Type the code instead.' : e instanceof Error ? e.message : 'Camera unavailable.');
    }
  }

  function loop() {
    const v = video.current;
    if (!v || !stream.current) return;
    const detector = window.BarcodeDetector ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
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
      if (!stream.current) return;
      if (!pausedRef.current && v.readyState >= 2) {
        try {
          if (detector) {
            const codes = await detector.detect(v);
            if (codes[0]) emit(codes[0].rawValue);
          } else {
            const w = 480;
            const h = Math.round((v.videoHeight / v.videoWidth) * w) || 360;
            canvas.width = w;
            canvas.height = h;
            ctx.drawImage(v, 0, 0, w, h);
            const img = ctx.getImageData(0, 0, w, h);
            const code = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
            if (code?.data) emit(code.data);
          }
        } catch {
          /* keep scanning */
        }
      }
      setTimeout(tick, 200);
    };
    tick();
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
    <div style={{ position: 'relative', height, borderRadius: 18, background: '#1B211E', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
      <video ref={video} playsInline muted style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: state === 'running' ? 1 : 0 }} />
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
      {torchAvailable && (
        <button aria-label="Torch" aria-pressed={torch} onClick={toggleTorch} style={{ position: 'absolute', right: 12, top: 12, width: 44, height: 44, borderRadius: 22, border: 0, background: torch ? '#E3B861' : 'rgba(255,255,255,.16)', color: torch ? '#2A1E06' : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <IconTorch size={20} />
        </button>
      )}
    </div>
  );
}
