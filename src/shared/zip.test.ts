import { describe, expect, it } from 'vitest';
import { zipFiles } from './zip';

describe('printable ZIP download', () => {
  it('stores multiple files with correct headers, lengths and CRCs', () => {
    const encoder = new TextEncoder();
    const zip = zipFiles([
      { name: 'first.svg', data: encoder.encode('123456789') },
      { name: 'second.svg', data: encoder.encode('<svg/>') },
    ]);
    const view = new DataView(zip.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(14, true)).toBe(0xcbf43926); // independent CRC-32 check value for 123456789
    expect(view.getUint32(zip.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(zip.length - 12, true)).toBe(2);
    const directoryOffset = view.getUint32(zip.length - 6, true);
    expect(view.getUint32(directoryOffset, true)).toBe(0x02014b50);
    expect(new TextDecoder().decode(zip)).toContain('first.svg');
    expect(new TextDecoder().decode(zip)).toContain('second.svg');
  });

  it('rejects names that could escape the archive folder', () => {
    expect(() => zipFiles([{ name: '../secret.svg', data: new Uint8Array() }])).toThrow('Invalid ZIP filename');
  });
});
