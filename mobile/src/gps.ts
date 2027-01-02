import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import type { Play } from './core/play';
import type { Heading } from './core/radar';
import { smooth, type Fix } from './shared';

const toFix = (p: Location.LocationObject): Fix => ({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy ?? 50 });

/** A few seconds of readings, smoothed into one. Waits longer for the first if the phone is slow to find itself. */
export async function sampleGps(ms = 3000, firstWithin = 10_000): Promise<Fix> {
  if (!(await Location.hasServicesEnabledAsync())) throw new Error('Location is switched off on this phone. Turn it on in Settings, then try again.');
  const fixes: Fix[] = [];
  let first = () => {};
  const got = new Promise<void>((r) => { first = r; });
  const started = Date.now();
  const sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, timeInterval: 500, distanceInterval: 0 }, (p) => {
    if (p.timestamp < started - 5000) return; // an old position from before
    fixes.push(toFix(p));
    first();
  });
  try {
    await Promise.race([got, new Promise((r) => setTimeout(r, firstWithin))]);
    if (fixes.length) await new Promise((r) => setTimeout(r, ms));
  } finally {
    sub.remove();
  }
  const fix = smooth(fixes);
  if (!fix) throw new Error('Couldn’t get a GPS reading. Try again in the open.');
  return fix;
}

/** Where the phone is, as it moves, until the returned function is called. */
export function watchFix(onFix: (f: Fix) => void, onError: () => void): () => void {
  let sub: Location.LocationSubscription | null = null;
  let stopped = false;
  Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 }, (p) => {
    if (!stopped && p.timestamp > Date.now() - 10_000) onFix(toFix(p)); // not an old position from somewhere else
  }).then((s) => { if (stopped) s.remove(); else sub = s; }, () => { if (!stopped) onError(); });
  return () => { stopped = true; sub?.remove(); };
}

/** Which way the phone faces while `on`, from true north, as a bearing between two places is. `none`: it has no compass. Never asks. */
export function useHeading(on: boolean): { heading: Heading | null; none: boolean } {
  const [heading, setHeading] = useState<Heading | null>(null);
  const [none, setNone] = useState(false);
  useEffect(() => {
    if (!on) return;
    let sub: Location.LocationSubscription | null = null;
    let over = false;
    let last: Heading | null = null;
    setNone(false);
    const missing = setTimeout(() => { if (!last) setNone(true); }, 3000);
    Location.watchHeadingAsync((h) => {
      const deg = ((h.trueHeading >= 0 ? h.trueHeading : h.magHeading) + 360) % 360;
      // A phone held still wavers by a degree or so: not worth drawing again for.
      if (over || (last && last.level === h.accuracy && Math.abs(((deg - last.deg + 540) % 360) - 180) < 2)) return;
      last = { deg, level: h.accuracy };
      setNone(false);
      setHeading(last);
    }).then((s) => { if (over) s.remove(); else sub = s; }, () => { if (!over) setNone(true); });
    return () => { over = true; clearTimeout(missing); sub?.remove(); setHeading(null); };
  }, [on]);
  return { heading, none };
}

/** Hunts that share positions: while the hunt is open, tell the Games Master where the team is, about once a minute. Never asks: joining did. */
export function useShareWhere(play: Play, on: boolean) {
  useEffect(() => {
    if (!on) return;
    let sub: Location.LocationSubscription | null = null;
    let stopped = false;
    void (async () => {
      if (!(await Location.getForegroundPermissionsAsync()).granted) return;
      const s = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, timeInterval: 20_000, distanceInterval: 0 }, (p) => play.where(toFix(p)));
      if (stopped) s.remove();
      else sub = s;
    })().catch(() => {});
    return () => {
      stopped = true;
      sub?.remove();
    };
  }, [play, on]);
}
