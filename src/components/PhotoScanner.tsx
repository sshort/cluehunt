// Photo stops: the camera with a frame to fit the photo in, matching on the phone
// (src/shared/photomatch.ts). Also used by the Builder's "Try it with the camera" meter.
import { useEffect, useRef, useState } from 'react';
import { describe, guideRect, PhotoMatcher, scoreFrame, type MatchEvent, type PhotoSig, type Strictness } from '../shared/photomatch';
import type { PhotoRef } from '../shared/types';
import { cameraFixText } from '../shared/permissionHelp';
import { GhostOutline } from './ghost';

export interface Candidate {
  id: string;
  sig: PhotoSig;
  aspect: number;
}

const FRAME_W = 240; // analysis width in pixels: enough detail, quick on a phone
const TICK_MS = 220;

export function PhotoScanner({ candidates, aspect, strictness, onMatch, onScores, paused = false, hint, height = 330, ghost }: {
  candidates: Candidate[];
  aspect: number; // the target's width / height, for the frame
  strictness: Strictness;
  onMatch?: (m: MatchEvent) => void;
  onScores?: (scores: Map<string, number>) => void;
  paused?: boolean;
  hint: string;
  height?: number;
  ghost?: string; // the photo's outline, drawn inside the frame to line it up
}) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [state, setState] = useState<'idle' | 'starting' | 'running' | 'error'>('idle');
  const [error, setError] = useState('');
  const [size, setSize] = useState({ w: 0, h: height });
  const live = useRef({ candidates, aspect, onMatch, onScores, paused });
  live.current = { candidates, aspect, onMatch, onScores, paused };
  const matcher = useRef(new PhotoMatcher(strictness));
  useEffect(() => {
    matcher.current = new PhotoMatcher(strictness);
  }, [strictness]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  async function start() {
    setState('starting');
    setError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser can’t open the camera here. Type the code instead.');
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
      stream.current = s;
      const v = video.current!;
      v.srcObject = s;
      await v.play();
      setState('running');
      loop();
    } catch (e) {
      setState('error');
      setError(e instanceof Error && e.name === 'NotAllowedError' ? `Camera is blocked. ${cameraFixText()} Or type the code instead.` : e instanceof Error ? e.message : 'Camera unavailable.');
    }
  }

  function loop() {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const tick = () => {
      if (!stream.current) return;
      const v = video.current, el = box.current;
      const { candidates: cands, aspect: a, paused: p } = live.current;
      if (v && el && !p && v.readyState >= 2 && v.videoWidth && cands.length) {
        // The part of the video the player sees (object-fit: cover), at analysis size.
        const W = el.clientWidth, H = el.clientHeight;
        const scale = Math.max(W / v.videoWidth, H / v.videoHeight);
        const visW = W / scale, visH = H / scale;
        const cw = FRAME_W, ch = Math.round((FRAME_W * visH) / visW);
        canvas.width = cw;
        canvas.height = ch;
        ctx.drawImage(v, (v.videoWidth - visW) / 2, (v.videoHeight - visH) / 2, visW, visH, 0, 0, cw, ch);
        const img = ctx.getImageData(0, 0, cw, ch);
        const scores = scoreFrame(img, guideRect(cw, ch, a), cands);
        live.current.onScores?.(scores);
        const m = matcher.current.push(scores);
        if (m) live.current.onMatch?.(m);
      } else if (p) {
        matcher.current.reset();
      }
      setTimeout(tick, TICK_MS);
    };
    tick();
  }

  const g = guideRect(size.w || 1, size.h || 1, aspect);
  return (
    <div ref={box} style={{ position: 'relative', height, borderRadius: 18, background: '#1B211E', overflow: 'hidden', flex: 'none' }}>
      <video ref={video} className="cam-video" playsInline muted disablePictureInPicture disableRemotePlayback controls={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: state === 'running' ? 1 : 0 }} />
      {state !== 'running' && <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at 50% 45%,#36413B 0%,#1B211E 70%)' }} />}
      {size.w > 0 && (
        <div aria-hidden style={{ position: 'absolute', left: g.x, top: g.y, width: g.w, height: g.h, border: '3px solid #fff', borderRadius: 10, boxShadow: '0 0 0 9999px rgba(0,0,0,.35)' }}>
          {ghost && state === 'running' && <GhostOutline src={ghost} fit="fill" />}
        </div>
      )}
      {state !== 'running' && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <button className="btn" onClick={start} disabled={state === 'starting'} style={{ background: '#fff', color: 'var(--ink)' }}>
            {state === 'starting' ? 'Opening camera…' : state === 'error' ? 'Try camera again' : 'Start camera'}
          </button>
        </div>
      )}
      <div style={{ position: 'absolute', left: 12, right: 12, bottom: 12, textAlign: 'center', color: state === 'error' ? '#F4C7B8' : '#fff', fontSize: 13, textShadow: '0 1px 2px rgba(0,0,0,.6)' }}>{state === 'error' ? error : hint}</div>
    </div>
  );
}

/** Read an image file into a photo reference: fingerprint, shape and a small thumbnail. */
export async function photoFromFile(file: File): Promise<PhotoRef> {
  if (!file.type.startsWith('image/')) throw new Error('That isn’t an image file.');
  const bmp = await createImageBitmap(file);
  try {
    const fit = (max: number) => {
      const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * k));
      c.height = Math.max(1, Math.round(bmp.height * k));
      c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
      return c;
    };
    const work = fit(480);
    const img = work.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, work.width, work.height);
    return {
      sig: describe(img),
      aspect: bmp.width / bmp.height,
      thumb: fit(320).toDataURL('image/jpeg', 0.8),
      label: file.name.slice(0, 120),
    };
  } finally {
    bmp.close();
  }
}

/** The candidates for a Photo stop: the target ('t'), each decoy ('d0', 'd1', …) and each other version's photo ('r0', …). */
export function photoCandidates(p: { target?: PhotoRef; decoys: PhotoRef[]; rivals?: PhotoRef[] }): Candidate[] {
  return [
    ...(p.target ? [{ id: 't', sig: p.target.sig, aspect: p.target.aspect }] : []),
    ...p.decoys.map((d, i) => ({ id: `d${i}`, sig: d.sig, aspect: d.aspect })),
    ...(p.rivals ?? []).map((d, i) => ({ id: `r${i}`, sig: d.sig, aspect: d.aspect })),
  ];
}
