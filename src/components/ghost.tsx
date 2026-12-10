// The ghost outline: a see-through tracing of a reference picture's edges, laid over the camera
// so players can line their view up (Sight checkpoints over the whole view, Photo inside its frame).
import { ghostOutline } from '../shared/sight';

/** An outline of the picture as a transparent PNG (white edges), about 480 px across. */
export function traceGhost(img: CanvasImageSource & { width: number; height: number }, w = img.width, h = img.height): string {
  const k = Math.min(1, 480 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const out = ghostOutline(ctx.getImageData(0, 0, c.width, c.height));
  ctx.putImageData(new ImageData(out, c.width, c.height), 0, 0);
  return c.toDataURL('image/png');
}

/** The outline in yellow over whatever is behind it. `fit`: cover the box (a camera view) or stretch to it (a photo's frame). */
export function GhostOutline({ src, fit = 'cover' }: { src: string; fit?: 'cover' | 'fill' }) {
  const mask = `url(${JSON.stringify(src)})`;
  const size = fit === 'cover' ? 'cover' : '100% 100%';
  return (
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.9, filter: 'drop-shadow(1px 0 0 #FFE14D) drop-shadow(-1px 0 0 #FFE14D) drop-shadow(0 1px 0 #FFE14D) drop-shadow(0 -1px 0 #FFE14D) drop-shadow(0 0 1.5px rgba(0,0,0,.9))' }}>
      <div style={{ position: 'absolute', inset: 0, background: '#FFE14D', maskImage: mask, WebkitMaskImage: mask, maskSize: size, WebkitMaskSize: size, maskPosition: 'center', WebkitMaskPosition: 'center', maskRepeat: 'no-repeat', WebkitMaskRepeat: 'no-repeat' }} />
    </div>
  );
}
