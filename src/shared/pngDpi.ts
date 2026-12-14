import { crc32 } from './zip';

/**
 * A PNG that says how big to print it: a pHYs chunk (pixels per metre) after its header, so
 * Design Space and print dialogs bring it in at its real size. An existing pHYs is replaced.
 */
export function withPngDpi(png: Uint8Array, dpi: number): Uint8Array<ArrayBuffer> {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  if (png.length < 33 || view.getUint32(12) !== 0x49484452) throw new Error('Not a PNG.'); // IHDR first
  const chunks: Uint8Array[] = [png.subarray(0, 33)];
  for (let at = 33; at + 12 <= png.length;) {
    const len = view.getUint32(at);
    const end = at + 12 + len;
    if (view.getUint32(at + 4) !== 0x70485973) chunks.push(png.subarray(at, end)); // not pHYs
    at = end;
  }
  const ppm = Math.round(dpi / 0.0254);
  const phys = new Uint8Array(21);
  const p = new DataView(phys.buffer);
  p.setUint32(0, 9);
  phys.set([0x70, 0x48, 0x59, 0x73], 4);
  p.setUint32(8, ppm); p.setUint32(12, ppm); phys[16] = 1; // per metre
  p.setUint32(17, crc32(phys.subarray(4, 17)));
  chunks.splice(1, 0, phys);
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
