import { describe, expect, it } from 'vitest';
import { withPngDpi } from './pngDpi';
import { crc32 } from './zip';

// A 1×1 PNG (IHDR, IDAT, IEND).
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

const chunks = (png: Uint8Array) => {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const out: { type: string; data: Uint8Array; crcOk: boolean }[] = [];
  for (let at = 8; at < png.length;) {
    const len = view.getUint32(at);
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    out.push({ type, data: png.subarray(at + 8, at + 8 + len), crcOk: crc32(png.subarray(at + 4, at + 8 + len)) === view.getUint32(at + 8 + len) });
    at += 12 + len;
  }
  return out;
};

describe('withPngDpi', () => {
  it('adds a pHYs chunk after the header, in pixels per metre', () => {
    const out = chunks(withPngDpi(PNG, 300));
    expect(out.map((c) => c.type)).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND']);
    expect(out.every((c) => c.crcOk)).toBe(true);
    const phys = new DataView(out[1].data.buffer, out[1].data.byteOffset);
    expect([phys.getUint32(0), phys.getUint32(4), out[1].data[8]]).toEqual([11811, 11811, 1]);
  });

  it('replaces a pHYs that is already there', () => {
    const out = chunks(withPngDpi(withPngDpi(PNG, 72), 300));
    expect(out.map((c) => c.type)).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND']);
    expect(new DataView(out[1].data.buffer, out[1].data.byteOffset).getUint32(0)).toBe(11811);
  });

  it('refuses what is not a PNG', () => {
    expect(() => withPngDpi(new Uint8Array(40), 300)).toThrow();
  });
});
