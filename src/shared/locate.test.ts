import { describe, expect, it } from 'vitest';
import { metresBetween, parseLocation, readPhotoGps } from './locate';

const at = (text: string, near?: { lat: number; lng: number }) => { const r = parseLocation(text, near); return 'at' in r ? r.at : r.error; };

describe('a pasted location', () => {
  it('reads Google Maps links: the place’s pin before the view’s centre', () => {
    expect(at('https://www.google.com/maps/place/Sandringham/@52.8290,0.5100,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d52.82935!4d0.51327')).toEqual({ lat: 52.82935, lng: 0.51327 });
    expect(at('https://www.google.com/maps/@52.9412,0.5536,18z')).toEqual({ lat: 52.9412, lng: 0.5536 });
    expect(at('https://www.google.com/maps/search/?api=1&query=52.9412%2C0.5536')).toEqual({ lat: 52.9412, lng: 0.5536 });
    expect(at('https://maps.google.com/?q=51.5007,-0.1246')).toEqual({ lat: 51.5007, lng: -0.1246 });
  });
  it('reads Apple Maps and geo: links', () => {
    expect(at('https://maps.apple.com/?ll=52.9412,0.5536&q=Dropped%20Pin')).toEqual({ lat: 52.9412, lng: 0.5536 });
    expect(at('geo:52.9412,0.5536?z=19')).toEqual({ lat: 52.9412, lng: 0.5536 });
  });
  it('explains a short share link, which hides the place', () => {
    expect(at('https://maps.app.goo.gl/AbCdEf123')).toMatch(/short share link/);
  });
  it('reads plain and degree-minute-second coordinates', () => {
    expect(at('52.9412, 0.5536')).toEqual({ lat: 52.9412, lng: 0.5536 });
    expect(at('(51.5007 -0.1246)')).toEqual({ lat: 51.5007, lng: -0.1246 });
    const d = at(`52°56'28.3"N 0°33'13.0"E`) as { lat: number; lng: number };
    expect(d.lat).toBeCloseTo(52.941194, 5);
    expect(d.lng).toBeCloseTo(0.553611, 5);
    expect(at(`0°7'28"W, 51°30'3"N`)).toEqual({ lat: 51.500833, lng: -0.124444 });
  });
  it('decodes Plus Codes, a short one near another place', () => {
    const full = at('8FVC9G8F+6W') as { lat: number; lng: number };
    expect(full.lat).toBeCloseTo(47.365562, 5);
    expect(full.lng).toBeCloseTo(8.524813, 5);
    const short = at('9G8F+6W Zurich', { lat: 47.4, lng: 8.6 }) as { lat: number; lng: number };
    expect(short.lat).toBeCloseTo(47.365562, 5);
    expect(short.lng).toBeCloseTo(8.524813, 5);
    expect(at('9G8F+6X')).toMatch(/needs a place/);
  });
  it('refuses what isn’t a location', () => {
    expect(at('the big oak tree')).toMatch(/Not a location/);
    expect(at('95, 10')).toMatch(/Not a location/);
  });
  it('measures metres between places', () => {
    expect(Math.round(metresBetween({ lat: 52.9412, lng: 0.5536 }, { lat: 52.9421, lng: 0.5536 }))).toBe(100);
  });
});

/** A tiny JPEG: start, an EXIF block with a GPS location, end. */
function jpegWithGps(lat: number[], latRef: string, lng: number[], lngRef: string, le = false): ArrayBuffer {
  const t: number[] = [];
  const u16 = (n: number) => (le ? [n & 255, n >> 8] : [n >> 8, n & 255]);
  const u32 = (n: number) => (le ? [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24] : [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]);
  // TIFF header; IFD0 at 8 with one entry (GPS pointer) → GPS IFD at 26 with 4 entries → rationals at 80.
  t.push(...(le ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8));
  t.push(...u16(1), ...u16(0x8825), ...u16(4), ...u32(1), ...u32(26), ...u32(0));
  const ent = (tag: number, type: number, count: number, value: number[]) => [...u16(tag), ...u16(type), ...u32(count), ...value];
  t.push(...u16(4),
    ...ent(1, 2, 2, [latRef.charCodeAt(0), 0, 0, 0]), ...ent(2, 5, 3, u32(80)),
    ...ent(3, 2, 2, [lngRef.charCodeAt(0), 0, 0, 0]), ...ent(4, 5, 3, u32(104)), ...u32(0));
  for (const x of [...lat, ...lng]) t.push(...u32(Math.round(x * 1000)), ...u32(1000));
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, ...t];
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, ...[(exif.length + 2) >> 8, (exif.length + 2) & 255], ...exif, 0xff, 0xd9]).buffer;
}

describe('where a photo was taken', () => {
  it('reads the GPS a phone wrote into the photo', () => {
    expect(readPhotoGps(jpegWithGps([52, 56, 28.3], 'N', [0, 33, 13], 'E'))).toEqual({ lat: 52.941194, lng: 0.553611 });
    expect(readPhotoGps(jpegWithGps([51, 30, 3], 'N', [0, 7, 28], 'W', true))).toEqual({ lat: 51.500833, lng: -0.124444 });
  });
  it('gives nothing for a photo without a location, or not a JPEG', () => {
    expect(readPhotoGps(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer)).toBeNull();
    expect(readPhotoGps(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer)).toBeNull();
  });
});
