// Radar maths: distance and direction from a GPS fix to the checkpoint, plus the
// hot-or-cold bands the Games Master sees (and that set the clicks and needle).

export type Band = 'Cold' | 'Warm' | 'Hot' | 'In the area';
export const BANDS: Band[] = ['Cold', 'Warm', 'Hot', 'In the area'];

export interface BandInfo {
  band: Band;
  angle: number; // needle angle in degrees
  clicksPerMin: number;
  jitterSec: number;
  blinkSec: number;
  color: string;
  chip: [string, string]; // bg, fg for history chips
}

export const BAND_INFO: Record<Band, BandInfo> = {
  Cold: { band: 'Cold', angle: -62, clicksPerMin: 24, jitterSec: 2.4, blinkSec: 2.5, color: '#3D6275', chip: ['#DCE6EC', '#2C4452'] },
  Warm: { band: 'Warm', angle: -22, clicksPerMin: 55, jitterSec: 1.4, blinkSec: 1.1, color: '#7A5A10', chip: ['#F6E7B8', '#6B4E0C'] },
  Hot: { band: 'Hot', angle: 22, clicksPerMin: 130, jitterSec: 0.7, blinkSec: 0.45, color: '#A3402D', chip: ['#F7D9C4', '#8A3F12'] },
  'In the area': { band: 'In the area', angle: 62, clicksPerMin: 300, jitterSec: 0.35, blinkSec: 0.2, color: '#A3402D', chip: ['#F4C7B8', '#8E2716'] },
};

/** Zones scale with the stop's target circle r: Cold > 2r, Warm ≤ 2r, Hot ≤ r, In the area ≤ r/2. */
export function bandFor(distanceM: number, radiusM: number): Band {
  if (distanceM <= radiusM / 2) return 'In the area';
  if (distanceM <= radiusM) return 'Hot';
  if (distanceM <= radiusM * 2) return 'Warm';
  return 'Cold';
}

export function bandSub(band: Band, radiusM: number, stopName: string): string {
  switch (band) {
    case 'Cold':
      return `More than ${radiusM * 2} m from ${stopName}`;
    case 'Warm':
      return `About ${radiusM} m from ${stopName}`;
    case 'Hot':
      return `About ${Math.round(radiusM / 2)} m from ${stopName}`;
    default:
      return 'You’re in the area. Use the clue.';
  }
}

export function compare(prev: Band | undefined, cur: Band): string | null {
  if (!prev) return null;
  const d = BANDS.indexOf(cur) - BANDS.indexOf(prev);
  if (d > 0) return 'Warmer than your last ping';
  if (d < 0) return 'Colder than your last ping';
  return 'Same as your last ping';
}

export function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Compass bearing from a to b, in degrees clockwise from north. */
export function bearingDeg(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (x: number) => (x * Math.PI) / 180;
  const φ1 = toRad(a.lat), φ2 = toRad(b.lat), Δλ = toRad(b.lng - a.lng);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** "north-east" for 45°. */
export function compassPoint(deg: number): string {
  return POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

/** Where a bearing is from the way the phone points: "straight ahead", "to your left"… */
export function relativeWords(bearing: number, heading: number): string {
  const rel = ((bearing - heading + 540) % 360) - 180; // −180…180, negative = left
  const side = rel < 0 ? 'left' : 'right';
  const a = Math.abs(rel);
  if (a <= 20) return 'straight ahead';
  if (a <= 70) return `ahead, to your ${side}`;
  if (a <= 110) return `to your ${side}`;
  if (a <= 160) return `behind you, to your ${side}`;
  return 'behind you';
}

/** A GPS distance, rounded to what GPS can honestly tell: "35 m", "1.2 km". */
export function fmtDistance(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(m >= 10_000 ? 0 : 1)} km`;
  if (m < 10) return 'under 10 m';
  return `${Math.round(m / (m < 100 ? 5 : 10)) * (m < 100 ? 5 : 10)} m`;
}

/** The radar's outer ring: a round number comfortably beyond the distance. */
export function radarScale(m: number): number {
  return [25, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000].find((r) => r >= m * 1.15) ?? Math.ceil((m * 1.15) / 10_000) * 10_000;
}

export interface Fix {
  lat: number;
  lng: number;
  acc: number;
}

/** Accuracy-weighted mean of a few seconds of readings. */
export function smooth(fixes: Fix[]): Fix | null {
  if (!fixes.length) return null;
  let wSum = 0, lat = 0, lng = 0, acc = 0;
  for (const f of fixes) {
    const w = 1 / Math.max(1, f.acc) ** 2;
    wSum += w;
    lat += f.lat * w;
    lng += f.lng * w;
    acc += f.acc;
  }
  return { lat: lat / wSum, lng: lng / wSum, acc: acc / fixes.length / Math.sqrt(fixes.length) };
}

/**
 * A light Kalman filter for a walking player's GPS, as navigation apps use: each new
 * reading pulls the estimate towards it by how trustworthy it is (its accuracy) against
 * how far the player could have walked since (`walkMps`). Readings settle a jumpy
 * position without lagging far behind someone on the move.
 */
export class GpsFilter {
  private est: Fix | null = null;
  private varM2 = 0;
  private t = 0;
  constructor(private walkMps = 3) {} // brisk walking, turning and stopping: keeps the lag behind a walker to a few metres

  update(f: Fix, t: number): Fix {
    const r2 = Math.max(1, f.acc) ** 2;
    if (!this.est) {
      this.est = { ...f };
      this.varM2 = r2;
    } else {
      const dt = Math.max(0, (t - this.t) / 1000);
      this.varM2 += (this.walkMps * dt) ** 2 + 0.5 * dt; // could have walked this far
      const k = this.varM2 / (this.varM2 + r2);
      this.est = { lat: this.est.lat + k * (f.lat - this.est.lat), lng: this.est.lng + k * (f.lng - this.est.lng), acc: 0 };
      this.varM2 *= 1 - k;
    }
    this.t = t;
    this.est.acc = Math.sqrt(this.varM2);
    return { ...this.est };
  }

  reset() {
    this.est = null;
  }
}

/**
 * How far the arrow may be off, in degrees either side: the player's and the
 * checkpoint's GPS error together, seen from this distance. 180 means "any direction".
 */
export function bearingSpreadDeg(distM: number, playerAccM: number, targetAccM: number): number {
  const err = Math.hypot(playerAccM, targetAccM);
  if (distM <= err) return 180;
  return Math.min(180, (Math.asin(Math.min(1, err / distM)) * 180) / Math.PI);
}

/** Sample GPS for `ms` and return a smoothed fix. */
export function sampleGps(ms = 3000): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('This phone can’t share its location.'));
    const fixes: Fix[] = [];
    const id = navigator.geolocation.watchPosition(
      (p) => fixes.push({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
      (err) => {
        navigator.geolocation.clearWatch(id);
        reject(new Error(err.code === err.PERMISSION_DENIED ? 'Location permission was declined.' : 'Couldn’t get a GPS reading.'));
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: ms + 7000 },
    );
    setTimeout(() => {
      navigator.geolocation.clearWatch(id);
      const s = smooth(fixes);
      if (s) resolve(s);
      else reject(new Error('Couldn’t get a GPS reading. Try again in the open.'));
    }, ms);
  });
}

/* ---- Web Audio clicks (Geiger style), started on a user tap ---- */

export class Clicker {
  private ctx: AudioContext | null = null;
  private timer: number | null = null;

  start(clicksPerMin: number) {
    this.stop();
    this.ctx ??= new AudioContext();
    const ctx = this.ctx;
    const tick = () => {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 1800 + Math.random() * 600;
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.015);
      // Poisson-ish spacing so it sounds like a counter, not a metronome
      const mean = 60_000 / clicksPerMin;
      this.timer = window.setTimeout(tick, -Math.log(1 - Math.random()) * mean);
    };
    tick();
  }

  stop() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
