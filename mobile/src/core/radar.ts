// What the radar says for a reading, as the website's (src/play/Radar.tsx). Only arithmetic and words here, so it's tested.
import * as E from '../../../src/shared/engine';
import { bearingSpreadDeg, compassPoint, fmtDistance, relativeWords } from '../../../src/shared/hotcold';
import type { HuntEvent } from '../../../src/shared/types';

/** Metres, degrees from north (null if unknown), GPS accuracy, when. */
export interface Reading { dist: number; bearing: number | null; acc: number | null; t: number }
/** Which way the phone faces, and how well calibrated its compass is: 3 is good, 0 is useless. */
export interface Heading { deg: number; level: number }

const USUAL_ACC = 10; // metres, for a checkpoint location saved without one
const COMPASS_ERR = [45, 45, 30, 10]; // degrees, for each level

/** The team's last logged reading: a teammate's radar, when this phone has none of its own. */
export function loggedReading(last: HuntEvent | undefined): Reading | null {
  const d = last?.data;
  return last && typeof d?.dist === 'number'
    ? { dist: d.dist, bearing: typeof d.bearing === 'number' ? d.bearing : null, acc: typeof d.acc === 'number' ? d.acc : null, t: last.t } : null;
}

/** How far either side of the arrow the checkpoint may really be (180: any direction). */
export function spreadOf(r: Reading | null, heading: Heading | null, targetAcc = USUAL_ACC): number {
  if (!r || r.bearing === null) return 180;
  return Math.min(180, bearingSpreadDeg(r.dist, r.acc ?? USUAL_ACC, targetAcc) + (heading ? COMPASS_ERR[heading.level] ?? 45 : 0));
}

export function radarWords({ status, reading, hasTarget, live, heading, spread, radiusM, checkpoint }: {
  status: E.HotColdStatus; reading: Reading | null; hasTarget: boolean; live: boolean; heading: Heading | null; spread: number; radiusM: number; checkpoint: string;
}): [headline: string, sub: string] {
  if (!status.available) {
    return status.reason === 'locked' ? ['Not yet', `Unlocks in ${E.fmtDuration(status.unlocksInMs ?? 0)}. Try the clue first.`]
      : ['Off', status.reason === 'not-started' ? 'Your hunt hasn’t started yet.' : status.reason === 'finished' ? 'Nothing left to find!' : 'This checkpoint is indoors, so there’s no radar. Use the clue and hints.'];
  }
  if (!live && !hasTarget) return ['No target', 'This checkpoint’s location hasn’t been set up, so the radar can’t point to it. Use the clue, or message the Games Master.'];
  if (!reading) return ['Finding you…', `Hold the phone up, in the open if you can, to see how far ${checkpoint} is`];
  const far = fmtDistance(reading.dist);
  if (reading.dist <= radiusM / 2) return [far, 'You’re in the area. Use the clue.'];
  if (spread >= 60) return [far, 'Close by. This near, GPS can’t tell the direction: use the clue.'];
  if (reading.bearing === null) return [far, 'away'];
  return [far, heading ? `${relativeWords(reading.bearing, heading.deg)} (${compassPoint(reading.bearing)})` : `to the ${compassPoint(reading.bearing)}`];
}
