// Locations from what organisers already have: a pasted map link, coordinates in any common form, a
// Plus Code, or the place a phone photo was taken (its EXIF GPS). All offline: nothing is looked up.

export interface LatLng { lat: number; lng: number }

const ok = (lat: number, lng: number): LatLng | null =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)
    ? { lat: +lat.toFixed(6), lng: +lng.toFixed(6) } : null;

const NUM = String.raw`[-+]?\d{1,3}(?:\.\d+)?`;

/** Degrees, minutes, seconds with N/S/E/W ("52°56'24.1"N 0°33'2"E"), as decimal degrees. */
function dms(text: string): LatLng | null {
  const part = String.raw`(\d{1,3}(?:\.\d+)?)\s*°\s*(?:(\d{1,2}(?:\.\d+)?)\s*['′]\s*)?(?:(\d{1,2}(?:\.\d+)?)\s*["″]\s*)?([NSEW])`;
  const m = new RegExp(`${part}[\\s,]+${part}`, 'i').exec(text);
  if (!m) return null;
  const val = (d: string, mi?: string, s?: string, h?: string) => (+d + (+(mi ?? 0)) / 60 + (+(s ?? 0)) / 3600) * (/[SW]/i.test(h ?? '') ? -1 : 1);
  const a = { v: val(m[1], m[2], m[3], m[4]), h: m[4].toUpperCase() };
  const b = { v: val(m[5], m[6], m[7], m[8]), h: m[8].toUpperCase() };
  return /[NS]/.test(a.h) ? ok(a.v, b.v) : ok(b.v, a.v);
}

/* ---- Plus Codes (Open Location Code), decoded locally ---- */

const OLC = '23456789CFGHJMPQRVWX';
const PAIR_RES = [20, 1, 0.05, 0.0025, 0.000125];

function olcEncode(lat: number, lng: number): string {
  let la = Math.min(Math.max(lat, -90), 90 - 1e-9) + 90;
  let ln = (((lng + 180) % 360) + 360) % 360;
  let code = '';
  for (const r of PAIR_RES) {
    const a = Math.floor(la / r); const b = Math.floor(ln / r);
    code += OLC[a] + OLC[b];
    la -= a * r; ln -= b * r;
    if (code.length === 8) code += '+';
  }
  return code;
}

function olcDecodeFull(code: string): LatLng & { res: number } | null {
  const digits = code.replace('+', '').replace(/0+$/, '').toUpperCase();
  if (digits.length < 2 || digits.length % 2 === 1 && digits.length < 10) return null;
  let lat = -90; let lng = -180; let rLat = 0; let rLng = 0;
  for (let i = 0; i < Math.min(digits.length, 10); i += 2) {
    const a = OLC.indexOf(digits[i]); const b = OLC.indexOf(digits[i + 1]);
    if (a < 0 || b < 0) return null;
    rLat = rLng = PAIR_RES[i / 2];
    lat += a * rLat; lng += b * rLng;
  }
  for (let i = 10; i < digits.length; i++) {
    const d = OLC.indexOf(digits[i]);
    if (d < 0) return null;
    rLat /= 5; rLng /= 4;
    lat += Math.floor(d / 4) * rLat; lng += (d % 4) * rLng;
  }
  return { lat: lat + rLat / 2, lng: lng + rLng / 2, res: PAIR_RES[Math.min(digits.length, 10) / 2 - 1] };
}

/** A Plus Code: a full one ("9F42WGVQ+8P"), or a short one ("WGVQ+8P Kings Lynn") near `near`. */
function plusCode(text: string, near?: LatLng): LatLng | null {
  const m = /(?:^|\s)([23456789CFGHJMPQRVWX0]{2,8}\+[23456789CFGHJMPQRVWX]{0,7})(?=\s|,|$)/i.exec(text);
  if (!m) return null;
  const code = m[1].toUpperCase();
  const sep = code.indexOf('+');
  if (sep === 8) { const d = olcDecodeFull(code); return d && ok(d.lat, d.lng); }
  if (!near || sep < 2 || sep % 2) return null;
  // A short code: borrow the leading digits from the nearby place, then pick the nearest match.
  const pad = 8 - sep;
  const d = olcDecodeFull(olcEncode(near.lat, near.lng).slice(0, pad) + code);
  if (!d) return null;
  const res = 20 ** (2 - pad / 2);
  let { lat, lng } = d;
  if (near.lat + res / 2 < lat && lat - res >= -90) lat -= res; else if (near.lat - res / 2 > lat && lat + res <= 90) lat += res;
  if (near.lng + res / 2 < lng) lng -= res; else if (near.lng - res / 2 > lng) lng += res;
  return ok(lat, lng);
}

export type ParsedLocation = { at: LatLng; from: string } | { error: string };

/**
 * Where a pasted location is: a Google or Apple Maps link, a geo: link, "52.94, 0.55", degrees and
 * minutes with N/S/E/W, or a Plus Code (a short one needs `near`, e.g. the hunt's other checkpoints).
 */
export function parseLocation(input: string, near?: LatLng): ParsedLocation {
  const text = input.trim();
  if (!text) return { error: 'Paste a map link, coordinates or a Plus Code.' };
  let url: URL | null = null;
  try { url = /^(https?|geo):/i.test(text) ? new URL(text) : null; } catch { url = null; }
  if (url && /^(maps\.app\.goo\.gl|goo\.gl)$/i.test(url.hostname)) {
    return { error: 'That’s a short share link, which hides the location. Open it, then copy the full address from the browser’s address bar (or right-click the spot in Google Maps and copy the numbers).' };
  }
  const pair = (s: string | null | undefined) => {
    const m = s && new RegExp(`^\\s*(${NUM})\\s*,\\s*(${NUM})`).exec(decodeURIComponent(s));
    return m ? ok(+m[1], +m[2]) : null;
  };
  if (url) {
    const whole = decodeURIComponent(url.href);
    // Google's place data is the pin itself (!3d lat !4d lng); @lat,lng is only the view's centre.
    const pin = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(whole);
    if (pin) { const at = ok(+pin[1], +pin[2]); if (at) return { at, from: 'Google Maps place' }; }
    if (url.protocol === 'geo:') { const at = pair(url.pathname); if (at) return { at, from: 'geo link' }; }
    for (const k of ['q', 'query', 'll', 'sll', 'destination', 'daddr', 'coordinate', 'center', 'cp']) {
      const at = pair(url.searchParams.get(k)?.replace('~', ','));
      if (at) return { at, from: /apple/i.test(url.hostname) ? 'Apple Maps link' : 'map link' };
    }
    const view = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(whole);
    if (view) { const at = ok(+view[1], +view[2]); if (at) return { at, from: 'Google Maps view (its centre)' }; }
    return { error: 'No location in that link. In Google Maps, right-click the spot and copy the numbers, or share the place and paste the full link.' };
  }
  const plus = plusCode(text, near);
  if (plus) return { at: plus, from: 'Plus Code' };
  if (/^[23456789CFGHJMPQRVWX]{4,6}\+/i.test(text)) return { error: 'A short Plus Code needs a place to go with it: set another checkpoint first, or use the full code.' };
  const d = dms(text);
  if (d) return { at: d, from: 'coordinates' };
  const m = new RegExp(`^(${NUM})\\s*[,;\\s]\\s*(${NUM})$`).exec(text.replace(/[()]/g, ''));
  if (m) { const at = ok(+m[1], +m[2]); if (at) return { at, from: 'coordinates' }; }
  return { error: 'Not a location I recognise. Paste a Google or Apple Maps link, numbers like 52.9412, 0.5536, or a Plus Code.' };
}

/** Metres between two places (haversine). */
export function metresBetween(a: LatLng, b: LatLng): number {
  const R = 6371000; const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad; const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/* ---- Where a photo was taken: the GPS in a JPEG's EXIF ---- */

/** The place a JPEG says it was taken, if it says (phones usually do; screenshots and edited copies don't). */
export function readPhotoGps(buf: ArrayBuffer): (LatLng & { acc?: number }) | null {
  const v = new DataView(buf);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
  let p = 2;
  while (p + 4 <= v.byteLength) {
    if (v.getUint8(p) !== 0xff) return null;
    const marker = v.getUint8(p + 1);
    const len = v.getUint16(p + 2);
    if (marker === 0xda || marker === 0xd9) return null; // the image itself: no EXIF before it
    if (marker === 0xe1 && p + 10 <= v.byteLength && v.getUint32(p + 4) === 0x45786966 && v.getUint16(p + 8) === 0) return tiffGps(v, p + 10);
    p += 2 + len;
  }
  return null;
}

function tiffGps(v: DataView, t: number): (LatLng & { acc?: number }) | null {
  try {
    const le = v.getUint16(t) === 0x4949;
    const u16 = (o: number) => v.getUint16(t + o, le);
    const u32 = (o: number) => v.getUint32(t + o, le);
    const entries = (ifd: number) => Array.from({ length: u16(ifd) }, (_, i) => ifd + 2 + i * 12);
    const gpsAt = entries(u32(4)).find((e) => u16(e) === 0x8825);
    if (gpsAt === undefined) return null;
    const tags = new Map(entries(u32(gpsAt + 8)).map((e) => [u16(e), e] as const));
    const ref = (tag: number) => { const e = tags.get(tag); return e === undefined ? '' : String.fromCharCode(v.getUint8(t + e + 8)); };
    const rationals = (tag: number, n: number) => {
      const e = tags.get(tag);
      if (e === undefined) return null;
      const at = u32(e + 8);
      return Array.from({ length: n }, (_, i) => { const d = u32(at + i * 8 + 4); return d ? u32(at + i * 8) / d : 0; });
    };
    const lat = rationals(2, 3); const lng = rationals(4, 3);
    if (!lat || !lng) return null;
    const deg = (x: number[]) => x[0] + x[1] / 60 + x[2] / 3600;
    const at = ok(deg(lat) * (ref(1) === 'S' ? -1 : 1), deg(lng) * (ref(3) === 'W' ? -1 : 1));
    const err = rationals(31, 1)?.[0]; // GPSHPositioningError, metres, when the phone records it
    return at && { ...at, ...(err && err > 0 ? { acc: Math.round(err) } : {}) };
  } catch {
    return null;
  }
}
