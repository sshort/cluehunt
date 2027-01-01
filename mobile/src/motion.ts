// The phone's movement as the games want it. Only arithmetic here, so it's tested; the sensors are read in games/kit.tsx.

/** An accelerometer reading in g. At rest it's gravity: iPhones point it at the ground, Android phones at the sky. */
export interface Reading { x: number; y: number; z: number }
export const towardsGround = (r: Reading, os: string): Reading => (os === 'android' ? { x: -r.x, y: -r.y, z: -r.z } : r);

/** How far the phone is tipped, in degrees: [right side down, bottom edge down]. Flat on a table is [0, 0]. */
export function tiltOf(g: Reading): [number, number] {
  const size = Math.hypot(g.x, g.y, g.z) || 1;
  const deg = (v: number) => (Math.asin(Math.max(-1, Math.min(1, v / size))) * 180) / Math.PI || 0;
  return [deg(g.x), deg(-g.y)];
}

/** Settle a jumpy reading: mostly what it was, partly what it is now. */
export const settle = (was: Reading | null, now: Reading, part = 0.25): Reading => (was ? { x: was.x + (now.x - was.x) * part, y: was.y + (now.y - was.y) * part, z: was.z + (now.z - was.z) * part } : now);

/** Shaken: pushed by more than 14 m/s², on top of gravity (as on the website). */
export const isShake = (now: Reading, rest: Reading): boolean => Math.hypot(now.x - rest.x, now.y - rest.y, now.z - rest.z) * 9.81 > 14;

/** Which way a marble rolls, or null when the board is near level. Keeps the last way when two are almost equal. */
export function rollOf([x, y]: [number, number], last: 'up' | 'down' | 'left' | 'right' | null) {
  const ax = Math.abs(x), ay = Math.abs(y);
  if (ax < 10 && ay < 10) return null;
  if (Math.max(ax, ay) < 15 || (last && Math.abs(ax - ay) < 3)) return last;
  return ax > ay ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down';
}
