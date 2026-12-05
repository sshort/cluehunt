// Decodes QR frames off the page's main thread, so a phone's screen stays smooth
// while it scans. Gets an RGBA frame (its buffer transferred), answers with the text or ''.
import { decodeQr, lastDecoder } from './qrDecode';

self.onmessage = async (e: MessageEvent<{ id: number; buf: ArrayBuffer; w: number; h: number }>) => {
  const { id, buf, w, h } = e.data;
  let text = '';
  try {
    text = await decodeQr(new Uint8ClampedArray(buf), w, h);
  } catch {
    text = '';
  }
  (self as unknown as Worker).postMessage({ id, text, by: text ? lastDecoder : '' });
};
