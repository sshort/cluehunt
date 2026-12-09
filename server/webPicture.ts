// Fetch a picture from the web for an organiser: a Sight reference photo given as a web address on a
// site that doesn't let browsers read its pixels (no CORS header), so the Builder can't fingerprint it.
// The server fetches it, and the Builder stores it as the game's own picture.
//
// Guarded against being used to reach anything but public web pictures: https only, every address the
// name resolves to (on each redirect, at connect time) must be public, a few redirects at most, a size
// cap, a timeout, and only JPEG, PNG, WebP or GIF come back.
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { request } from 'node:https';
import { isIP } from 'node:net';
import type { LookupFunction } from 'node:net';

export const WEB_PICTURE_MAX_BYTES = 15_000_000;
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_REDIRECTS = 4;
const TIMEOUT_MS = 15_000;

export class WebPictureError extends Error {}

/** Whether an IP address is on the public internet (not loopback, private, link-local, …). */
export function isPublicAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224);
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    const mapped = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicAddress(mapped[1]);
    return !(x === '::' || x === '::1' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || x.startsWith('ff') || x.startsWith('64:ff9b') || x.startsWith('2001:db8'));
  }
  return false;
}

/** DNS lookup that refuses non-public addresses: checked when the connection is made, so a name can't change in between. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0);
    const list = addresses as LookupAddress[];
    if (!list.length || list.some((a) => !isPublicAddress(a.address))) return callback(new WebPictureError('That address isn’t a public web picture.'), '', 0);
    if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

function checkUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new WebPictureError('That isn’t a web address.');
  }
  if (url.protocol !== 'https:') throw new WebPictureError('Only https:// pictures can be fetched.');
  if (url.username || url.password) throw new WebPictureError('That web address has a password in it.');
  if (url.port && url.port !== '443') throw new WebPictureError('That web address uses an unusual port.');
  if (isIP(url.hostname.replace(/^\[|\]$/g, '')) && !isPublicAddress(url.hostname.replace(/^\[|\]$/g, ''))) throw new WebPictureError('That address isn’t a public web picture.');
  return url;
}

function getOnce(url: URL): Promise<{ redirect: string } | { type: string; bytes: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = request(url, { method: 'GET', lookup: publicLookup, timeout: TIMEOUT_MS, headers: { 'user-agent': 'Cluehunt picture fetch', accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8' } }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        return resolve({ redirect: new URL(res.headers.location, url).toString() });
      }
      if (status !== 200) {
        res.resume();
        return reject(new WebPictureError(`The picture’s site answered ${status}.`));
      }
      const type = String(res.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
      if (!TYPES.has(type)) {
        res.resume();
        return reject(new WebPictureError('That address isn’t a JPEG, PNG, WebP or GIF picture.'));
      }
      const size = Number(res.headers['content-length'] ?? 0);
      if (size > WEB_PICTURE_MAX_BYTES) {
        res.destroy();
        return reject(new WebPictureError('That picture is too big to fetch.'));
      }
      const chunks: Buffer[] = [];
      let total = 0;
      res.on('data', (c: Buffer) => {
        total += c.length;
        if (total > WEB_PICTURE_MAX_BYTES) {
          res.destroy();
          reject(new WebPictureError('That picture is too big to fetch.'));
        } else chunks.push(c);
      });
      res.on('end', () => resolve({ type, bytes: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new WebPictureError('The picture’s site took too long to answer.')));
    req.on('error', (e) => reject(e instanceof WebPictureError ? e : new WebPictureError(`Couldn’t reach the picture’s site (${e.message}).`)));
    req.end();
  });
}

/** A public https picture's bytes and type, following a few redirects. */
export async function fetchWebPicture(raw: string): Promise<{ type: string; bytes: Buffer }> {
  let url = checkUrl(raw);
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const r = await getOnce(url);
    if (!('redirect' in r)) return r;
    url = checkUrl(r.redirect);
  }
  throw new WebPictureError('The picture’s address redirects too many times.');
}
