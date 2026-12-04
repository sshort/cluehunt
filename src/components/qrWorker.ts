// Decodes QR frames off the page's main thread, so a phone's screen stays smooth
// while it scans. Gets an RGBA frame (its buffer transferred), answers with the text or ''.
import jsQR from 'jsqr';

self.onmessage = (e: MessageEvent<{ id: number; buf: ArrayBuffer; w: number; h: number }>) => {
  const { id, buf, w, h } = e.data;
  let text = '';
  try {
    text = jsQR(new Uint8ClampedArray(buf), w, h, { inversionAttempts: 'dontInvert' })?.data ?? '';
  } catch {
    text = '';
  }
  (self as unknown as Worker).postMessage({ id, text });
};
