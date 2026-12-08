// Sight checkpoints in the camera: wait until the player is near (the geofence), then
// compare the camera's view with the checkpoint's reference views about twice a second
// (src/shared/sight.ts), with the ghost outline over the picture to line it up.
// Also the Builder's "Try it" meter (test: no geofence, raw scores shown).
import { useEffect, useRef, useState } from 'react';
import { getEmbedder } from './embedder';
import { cameraViews } from './sightViews';
import { cameraAllowed, openCamera, releaseCamera } from './camera';
import { plannedGps } from '../shared/engine';
import { meterPercent, SightMatcher, sightCandidates, sightFence, SIGHT_DEFAULTS, type Fence, type SightFrame } from '../shared/sight';
import type { Hunt, Stop } from '../shared/types';

const TICK_MS = 500;
const TROUBLE_AFTER_MS = 30_000;

export function SightScanner({ hunt, stop, onMatch, onHelp, test = false, height = 340 }: {
  hunt: Hunt;
  stop: Stop;
  onMatch?: () => void;
  onHelp?: () => void;
  test?: boolean;
  height?: number;
}) {
  const sight = stop.sight!;
  const at = plannedGps(stop);
  const [fence, setFence] = useState<Fence>(test || !at ? { open: true, reason: 'no-gps' } : { open: false, distanceM: -1 });
  const [state, setState] = useState<'idle' | 'loading' | 'running' | 'matched' | 'error'>('idle');
  const [error, setError] = useState('');
  const [frame, setFrame] = useState<SightFrame | null>(null);
  const [bestScore, setBestScore] = useState(0);
  const [ghostOn, setGhostOn] = useState(sight.showGhost);
  const [trouble, setTrouble] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const running = useRef(false);
  const threshold = sight.threshold || SIGHT_DEFAULTS.threshold;

  // The geofence: watch the position until the scanner may open (it stays open after).
  useEffect(() => {
    if (fence.open || !at || !('geolocation' in navigator)) {
      if (!fence.open && !('geolocation' in navigator)) setFence({ open: true, reason: 'vague' });
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (p) => setFence(sightFence({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }, at, sight.radiusM)),
      () => setFence({ open: true, reason: 'vague' }), // declined or unavailable: never lock anyone out
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [fence.open, at?.lat, at?.lng, sight.radiusM]);

  // Auto-start where the camera was allowed before (no extra tap), once inside the fence.
  useEffect(() => {
    if (fence.open && state === 'idle') void cameraAllowed().then((ok) => { if (ok) void start(); });
  }, [fence.open]);

  useEffect(() => () => {
    running.current = false;
  }, []);

  async function start() {
    if (running.current) return;
    setState('loading');
    setError('');
    try {
      const [embedder, stream] = await Promise.all([getEmbedder(), openCamera()]);
      const v = video.current;
      if (!v) return releaseCamera();
      v.srcObject = stream;
      await v.play().catch(() => {});
      const { target, others } = sightCandidates(hunt, stop);
      const matcher = new SightMatcher(target, others, threshold);
      const views = cameraViews();
      running.current = true;
      setState('running');
      const started = Date.now();
      const tick = () => {
        if (!running.current) return releaseCamera();
        if (v.readyState >= 2 && v.videoWidth) {
          try {
            const f = matcher.feed(views(v).map((c) => embedder.embed(c)));
            setFrame(f);
            setBestScore((b) => Math.max(b, f.score));
            if (f.matched && !test) {
              running.current = false;
              setState('matched');
              releaseCamera();
              onMatch?.();
              return;
            }
            if (f.matched && test) onMatch?.();
          } catch {
            /* keep trying */
          }
        }
        if (!test && Date.now() - started > TROUBLE_AFTER_MS) setTrouble(true);
        setTimeout(tick, TICK_MS);
      };
      tick();
    } catch (e) {
      running.current = false;
      setState('error');
      setError(e instanceof Error ? e.message : 'The camera didn’t start.');
    }
  }

  if (!fence.open) {
    const d = fence.distanceM;
    return (
      <section className="card r16" style={{ gap: 6, textAlign: 'center', alignItems: 'center', padding: '22px 18px' }}>
        <b style={{ fontSize: 16 }}>{d < 0 ? 'Finding where you are…' : `About ${d} m away`}</b>
        <span className="small muted" style={{ lineHeight: 1.45 }}>The camera opens when you’re within {sight.radiusM} m. Follow the clue, and look out for it on the way.</span>
      </section>
    );
  }

  const pct = frame ? meterPercent(frame.score, threshold) : 0;
  return (
    <div className="col" style={{ gap: 8 }}>
      <div style={{ position: 'relative', height, borderRadius: 18, overflow: 'hidden', background: '#1B1E1C' }}>
        <video ref={video} className="cam-video" playsInline muted disablePictureInPicture disableRemotePlayback controls={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: state === 'running' || state === 'matched' ? 'block' : 'none' }} />
        {ghostOn && sight.ghost && (state === 'running' || state === 'loading') && (
          <GhostOutline src={sight.ghost} />
        )}
        {state !== 'running' && state !== 'matched' && (
          <div className="col" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 20, color: '#fff', textAlign: 'center' }}>
            {state === 'loading' ? (
              <span style={{ fontSize: 14 }}>Getting the camera and picture recognition ready… (the first time downloads about 8 MB)</span>
            ) : (
              <>
                {state === 'error' && <span style={{ fontSize: 14 }}>{error}</span>}
                <button className="btn" onClick={() => void start()}>{state === 'error' ? 'Try again' : 'Open the camera'}</button>
              </>
            )}
          </div>
        )}
        {state === 'running' && (
          <div style={{ position: 'absolute', left: 12, right: 12, bottom: 12 }}>
            <div aria-label="How close the view is" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} style={{ height: 8, borderRadius: 4, background: 'rgba(255,255,255,.25)', overflow: 'hidden' }}>
              <div style={{ width: `${pct}%`, height: '100%', background: frame?.near ? '#7BD88F' : '#E3B861', transition: 'width .3s' }} />
            </div>
            <span style={{ display: 'block', marginTop: 6, color: '#fff', fontSize: 13, textShadow: '0 1px 2px rgba(0,0,0,.6)' }}>
              {frame?.near ? 'That’s it! Hold still…' : sight.ghost && ghostOn ? 'Line the outline up with what you see' : 'Point at it, from where you’re standing'}
            </span>
          </div>
        )}
      </div>
      {state === 'running' && (
        <div className="row wrap" style={{ gap: 8, justifyContent: 'center' }}>
          {sight.ghost && <button className="mini" onClick={() => setGhostOn((g) => !g)}>{ghostOn ? 'Hide the outline' : 'Show the outline'}</button>}
        </div>
      )}
      {test && frame && (
        <span className="small" role="status" style={{ textAlign: 'center' }}>
          Match {frame.score.toFixed(2)} (needs {threshold.toFixed(2)}) · best so far {bestScore.toFixed(2)} · nearest other Sight {frame.rival.toFixed(2)}{frame.near ? ' · recognised' : ''}
        </span>
      )}
      {trouble && state === 'running' && (
        <section className="card r16" style={{ gap: 6, padding: '12px 14px' }}>
          <b style={{ fontSize: 14 }}>Having trouble?</b>
          <span className="small" style={{ lineHeight: 1.45 }}>Stand where the outline lines up, step back so all of it is in view, and hold still. A hint can help too.{onHelp ? ' Still stuck? Ask the Games Master: they can open the checkpoint for you.' : ''}</span>
          {onHelp && <button className="mini" style={{ alignSelf: 'flex-start' }} onClick={onHelp}>Ask the Games Master for help</button>}
        </section>
      )}
    </div>
  );
}

/**
 * The ghost outline, bold enough for daylight: the traced edges (a white-on-clear
 * picture) used as a mask over bright yellow, thickened by a yellow spread and edged
 * in dark, so the lines show over a bright sky and a dark doorway alike.
 */
function GhostOutline({ src }: { src: string }) {
  const mask = `url(${JSON.stringify(src)})`;
  return (
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.9, filter: 'drop-shadow(1px 0 0 #FFE14D) drop-shadow(-1px 0 0 #FFE14D) drop-shadow(0 1px 0 #FFE14D) drop-shadow(0 -1px 0 #FFE14D) drop-shadow(0 0 1.5px rgba(0,0,0,.9))' }}>
      <div style={{ position: 'absolute', inset: 0, background: '#FFE14D', maskImage: mask, WebkitMaskImage: mask, maskSize: 'cover', WebkitMaskSize: 'cover', maskPosition: 'center', WebkitMaskPosition: 'center', maskRepeat: 'no-repeat', WebkitMaskRepeat: 'no-repeat' }} />
    </div>
  );
}
