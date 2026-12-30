// What a Builder team can have of its own at a checkpoint, one part at a time: its clue, hints,
// physical puzzle (with its team card), mini-game, question, photo or picture. Anything else follows
// the default. The checkpoint editor gives and clears parts with these; how a part is stored is ClueSetOverride.
import { savedFeatures } from './features';
import { placePuzzle, puzzleFor, puzzleVariants, tidyPuzzleChoices } from './puzzles';
import { SIGHT_DEFAULTS } from './sight';
import type { ClueSet, ClueSetOverride, Hunt, Stop } from './types';

export type TeamPart = 'clue' | 'hints' | 'photo' | 'sight' | 'puzzle' | 'challenge' | 'answer';
export const TEAM_PARTS: { part: TeamPart; name: string }[] = [
  { part: 'clue', name: 'clue' },
  { part: 'hints', name: 'hints' },
  { part: 'photo', name: 'photo' },
  { part: 'sight', name: 'picture' },
  { part: 'puzzle', name: 'puzzle' },
  { part: 'challenge', name: 'mini-game' },
  { part: 'answer', name: 'question' },
];

export function hasTeamPart(o: ClueSetOverride | undefined, part: TeamPart): boolean {
  if (!o) return false;
  if (part === 'puzzle') return o.puzzleId !== undefined || o.cardText !== undefined;
  return o[part] !== undefined;
}

/** The parts a team has of its own at a checkpoint, leaving out any its arrival method doesn't use. */
export function teamPartsAt(stop: Stop, team: ClueSet): TeamPart[] {
  const o = team.overrides[stop.id];
  return TEAM_PARTS.map((p) => p.part).filter((p) => hasTeamPart(o, p) && (p !== 'photo' || stop.type === 'Photo') && (p !== 'sight' || stop.type === 'Sight'));
}

/** The teams with this part of their own at a checkpoint. */
export const teamsWithPart = (hunt: Hunt, stop: Stop, part: TeamPart): ClueSet[] => (hunt.clueSets ?? []).filter((t) => teamPartsAt(stop, t).includes(part));

const find = (h: Hunt, stopId: string, teamId: string) => ({ stop: h.stops.find((s) => s.id === stopId), team: h.clueSets?.find((t) => t.id === teamId) });

/** Forget an override with nothing in it, so the checkpoint counts as following the default. */
function tidy(team: ClueSet, stopId: string) {
  const o = team.overrides[stopId];
  if (o && Object.values(o).every((v) => v === undefined)) delete team.overrides[stopId];
}

/**
 * Give a team its own version of one part, to edit from there. Words start as a copy of the default's;
 * hints start blank (each blank one uses the default's), and a photo or picture starts empty.
 * A puzzle is given by choosing one (choosePuzzleFor); a mini-game needs a default one to differ from.
 */
export function giveTeamPart(h: Hunt, stopId: string, teamId: string, part: Exclude<TeamPart, 'puzzle'>): void {
  const { stop, team } = find(h, stopId, teamId);
  if (!stop || !team || (part === 'challenge' && !stop.challenge)) return;
  const o = (team.overrides[stopId] ??= {});
  if (part === 'clue') o.clue = stop.clue;
  else if (part === 'hints') o.hints = ['', '', ''];
  else if (part === 'challenge') o.challenge = structuredClone(stop.challenge);
  else if (part === 'photo') o.photo = { decoys: [], strictness: stop.photo?.strictness ?? 'normal' };
  else if (part === 'sight') o.sight = { refs: [], showGhost: stop.sight?.showGhost ?? true, threshold: stop.sight?.threshold ?? SIGHT_DEFAULTS.threshold, radiusM: stop.sight?.radiusM ?? SIGHT_DEFAULTS.radiusM };
  else {
    o.answer = { value: stop.answer?.value ?? '', match: stop.answer?.match ?? 'exact', prompt: stop.answer?.prompt ?? 'What did you find?' };
    h.features = { ...savedFeatures(h), answers: true };
  }
}

/** Back to the default for one part. A puzzle nobody plays any more goes back to the hunt's Puzzles. */
export function clearTeamPart(h: Hunt, stopId: string, teamId: string, part: TeamPart): void {
  const { team } = find(h, stopId, teamId);
  const o = team?.overrides[stopId];
  if (!team || !o) return;
  if (part === 'puzzle') {
    const before = puzzleFor(h, stopId, teamId);
    delete o.puzzleId;
    delete o.cardText;
    tidyPuzzleChoices(h);
    if (before && !puzzleVariants(before, h).length) placePuzzle(h, before, '');
  } else delete o[part];
  tidy(team, stopId);
}

/** Back to the default for everything a team has at a checkpoint. */
export function clearTeamAt(h: Hunt, stopId: string, teamId: string): void {
  for (const { part } of TEAM_PARTS) clearTeamPart(h, stopId, teamId, part);
}

/** "Team Elves’", "Red’s". */
export const possessive = (name: string) => (name.endsWith('s') ? `${name}’` : `${name}’s`);
/** "clue, hints and question". */
export const listOf = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] ?? '');
export const teamName = (t: ClueSet) => t.name || 'Unnamed team';
