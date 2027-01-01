// What the native app can't play yet, so it says so up front instead of leaving a team stuck.
import { CHALLENGE_KINDS } from '../../src/shared/challenges';
import { linkChallenge, physicalLock } from '../../src/shared/engine';
import type { Hunt, Stop } from '../../src/shared/types';

/** Why this checkpoint needs the website for now, or null if the app plays it. */
export function needsWebsite(hunt: Hunt, stop: Stop): string | null {
  const i = hunt.stops.findIndex((s) => s.id === stop.id);
  const game = linkChallenge(hunt, i);
  // One added to the website after this copy of the app was made.
  if (game && !CHALLENGE_KINDS.some((k) => k.kind === game.kind)) return 'a newer mini-game';
  if (stop.type === 'Photo') return 'finding a photo with the camera';
  if (stop.type === 'Sight') return 'recognising a place with the camera';
  if (i === hunt.stops.length - 1 && physicalLock(hunt)?.second) return 'a finale with two locks';
  return null;
}

/** Everything in the hunt that does, once each. */
export const websiteOnly = (hunt: Hunt): string[] => [...new Set(hunt.stops.flatMap((s) => needsWebsite(hunt, s) ?? []))];
