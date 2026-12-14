/** A small ZIP writer for already compact printable files (stored without compression). */
export function zipFiles(files: { name: string; data: Uint8Array }[]): Uint8Array<ArrayBuffer> {
  if (files.length > 65535) throw new Error('Too many files for one ZIP.');
  const encoder = new TextEncoder();
  const entries = files.map(({ name, data }) => {
    if (!name || /[/\\]/.test(name)) throw new Error('Invalid ZIP filename.');
    const bytes = encoder.encode(name);
    if (bytes.length > 65535 || data.length > 0xffffffff) throw new Error('Printable file is too large.');
    return { bytes, data, crc: crc32(data), offset: 0 };
  });
  const total = 22 + entries.reduce((n, e) => n + 30 + e.bytes.length + e.data.length + 46 + e.bytes.length, 0);
  if (total > 0xffffffff) throw new Error('ZIP is too large.');
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let at = 0;
  const u16 = (n: number) => { view.setUint16(at, n, true); at += 2; };
  const u32 = (n: number) => { view.setUint32(at, n, true); at += 4; };
  const copy = (bytes: Uint8Array) => { out.set(bytes, at); at += bytes.length; };

  for (const entry of entries) {
    entry.offset = at;
    u32(0x04034b50); u16(20); u16(0); u16(0); u16(0); u16(0);
    u32(entry.crc); u32(entry.data.length); u32(entry.data.length);
    u16(entry.bytes.length); u16(0);
    copy(entry.bytes); copy(entry.data);
  }
  const directory = at;
  for (const entry of entries) {
    u32(0x02014b50); u16(20); u16(20); u16(0); u16(0); u16(0); u16(0);
    u32(entry.crc); u32(entry.data.length); u32(entry.data.length);
    u16(entry.bytes.length); u16(0); u16(0); u16(0); u16(0); u32(0); u32(entry.offset);
    copy(entry.bytes);
  }
  const directorySize = at - directory;
  u32(0x06054b50); u16(0); u16(0); u16(entries.length); u16(entries.length);
  u32(directorySize); u32(directory); u16(0);
  return out;
}

const TABLE = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i;
  for (let bit = 0; bit < 8; bit++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
