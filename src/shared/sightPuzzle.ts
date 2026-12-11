// A Sight checkpoint where teams assemble a picture puzzle (a jigsaw, or a tangram with a picture) and
// then point the camera at it: its reference photo can be the puzzle's own picture ("Use the jigsaw's
// picture"), remembered on the photo (SightRef.fromPuzzle). When the puzzle's picture changes, or that
// version now plays another picture puzzle, the photo is out of date: Builder → Issues says so and
// updates it.
import { puzzleFor, type MadePuzzle } from './puzzles';
import type { Hunt, SightStop } from './types';

/** The picture a puzzle is made from, if it's one players can point a camera at once it's assembled. */
export function puzzlePicture(p: MadePuzzle | undefined): string | undefined {
  if (p?.kind === 'jigsaw') return p.picture;
  if (p?.kind === 'tangram' && p.face === 'picture') return p.picture;
  return undefined;
}

/** A reference photo made from a puzzle picture that has changed since. */
export interface StalePuzzleRef {
  stopId: string;
  teamId: string; // '' for the default version
  index: number;
  puzzle: MadePuzzle;
  picture: string; // the puzzle's picture now
}

/** Where a Sight checkpoint's reference photos are kept: the default, and each Builder team with its own. */
function sightPlaces(h: Hunt, stopId: string): { teamId: string; sight: SightStop }[] {
  const stop = h.stops.find((s) => s.id === stopId);
  const out: { teamId: string; sight: SightStop }[] = [];
  if (stop?.sight) out.push({ teamId: '', sight: stop.sight });
  for (const c of h.clueSets ?? []) {
    const own = c.overrides[stopId]?.sight;
    if (own) out.push({ teamId: c.id, sight: own });
  }
  return out;
}

export function stalePuzzleRefs(h: Hunt): StalePuzzleRef[] {
  const out: StalePuzzleRef[] = [];
  for (const stop of h.stops) {
    if (stop.type !== 'Sight') continue;
    for (const { teamId, sight } of sightPlaces(h, stop.id)) {
      const puzzle = puzzleFor(h, stop.id, teamId);
      const picture = puzzlePicture(puzzle);
      if (!puzzle || !picture) continue;
      sight.refs.forEach((r, index) => {
        if (r.fromPuzzle && (r.fromPuzzle.id !== puzzle.id || r.fromPuzzle.picture !== picture)) out.push({ stopId: stop.id, teamId, index, puzzle, picture });
      });
    }
  }
  return out;
}
