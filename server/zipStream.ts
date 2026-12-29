// A ZIP written as it's sent, one file at a time, so a big one never sits in memory (the API has little).
// Files are stored without compression: pictures don't shrink.
import { crc32 } from 'node:zlib';

export interface ZipEntry { name: string; data: Uint8Array }
/** Without the ZIP64 extension, addresses are 32-bit. */
export const ZIP_MAX_BYTES = 0xffffffff;

const header = (sig: number, tail: [16 | 32, number][]) => {
  const b = Buffer.alloc(4 + tail.reduce((n, [bits]) => n + bits / 8, 0));
  let at = b.writeUInt32LE(sig, 0);
  for (const [bits, v] of tail) at = bits === 16 ? b.writeUInt16LE(v, at) : b.writeUInt32LE(v, at);
  return b;
};
const UTF8 = 0x800; // names are UTF-8

export async function* zipStream(files: AsyncIterable<ZipEntry>): AsyncGenerator<Uint8Array> {
  const directory: Buffer[] = [];
  let at = 0;
  for await (const { name, data } of files) {
    const n = Buffer.from(name, 'utf8');
    const about: [16 | 32, number][] = [[16, 20], [16, UTF8], [16, 0], [16, 0], [16, 0x21], [32, crc32(data)], [32, data.length], [32, data.length], [16, n.length], [16, 0]];
    if (at + data.length > ZIP_MAX_BYTES || directory.length >= 65535) throw new Error('ZIP is too large.');
    directory.push(header(0x02014b50, [[16, 20], ...about, [16, 0], [16, 0], [16, 0], [32, 0], [32, at]]), n);
    const h = header(0x04034b50, about);
    yield h; yield n;
    if (data.length) yield data;
    at += h.length + n.length + data.length;
  }
  const d = Buffer.concat(directory);
  yield d;
  yield header(0x06054b50, [[16, 0], [16, 0], [16, directory.length / 2], [16, directory.length / 2], [32, d.length], [32, at], [16, 0]]);
}
