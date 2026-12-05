// One QR decoder for the live scanner (in its worker) and for photos. ZXing, compiled
// to WebAssembly, reads small, tilted, blurred and low-contrast codes that jsQR misses.
// Its ~1 MB .wasm is a hashed build asset served from this site (cached for offline
// play by the service worker). jsQR stays as the fallback: a browser that can't run
// the .wasm still scans as before.
import jsQR from 'jsqr';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

let zxing: 'unloaded' | 'ready' | 'broken' = 'unloaded';
let loading: Promise<void> | null = null;

function loadZxing(): Promise<void> {
  loading ??= (async () => {
    try {
      await prepareZXingModule({
        overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? new URL(wasmUrl, self.location.href).href : prefix + path) },
        fireImmediately: true,
      });
      zxing = 'ready';
    } catch {
      zxing = 'broken';
    }
  })();
  return loading;
}

/** Which decoder answered last (for tests and diagnostics). */
export let lastDecoder: 'zxing' | 'jsqr' | '' = '';

/** The QR code's text in an RGBA frame, or '' if there isn't one. `thorough` also tries light-on-dark codes. */
export async function decodeQr(data: Uint8ClampedArray, w: number, h: number, thorough = false): Promise<string> {
  if (zxing === 'unloaded') await loadZxing();
  if (zxing === 'ready') {
    try {
      const [r] = await readBarcodes(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, w, h), { formats: ['QRCode'], tryHarder: true, tryInvert: thorough, tryRotate: true, maxNumberOfSymbols: 1 });
      if (r?.isValid && r.text) {
        lastDecoder = 'zxing';
        return r.text;
      }
    } catch {
      /* fall through to jsQR */
    }
  }
  const text = jsQR(data, w, h, { inversionAttempts: thorough ? 'attemptBoth' : 'dontInvert' })?.data ?? '';
  if (text) lastDecoder = 'jsqr';
  return text;
}
