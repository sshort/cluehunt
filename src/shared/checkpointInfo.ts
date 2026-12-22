// A checkpoint in a few words, for the Builder's list and its Overview: what players do there, and
// what it still needs before it works (each with the tab where that's set).
import { plannedGps } from './engine';
import { featuresOf, photoCovered, sightCovered } from './features';
import { lockType } from './locks';
import { puzzleFor } from './puzzles';
import { sameCode } from './tags';
import type { Hunt, Stop, StopType } from './types';

export type CheckpointTab = 'overview' | 'arrival' | 'activity' | 'place';
export interface Need { text: string; tab: CheckpointTab }

const ARRIVAL: Partial<Record<StopType, string>> = { QR: 'QR code', NFC: 'NFC tag', 'QR + NFC': 'QR code or NFC tag', 'Live staff': 'staff password', 'Hidden cache': 'hidden cache', Photo: 'photo', Sight: 'camera' };

/** "Camera, puzzle, question": how they arrive, then what any version of the checkpoint has them do. */
export function checkpointSummary(hunt: Hunt, stop: Stop): string {
  if (stop.type === 'Lockbox') return stop.lock ? `Real ${lockType(stop.lock).name}` : 'Cryptex on the phone';
  const f = featuresOf(hunt);
  const overrides = (hunt.clueSets ?? []).map((t) => t.overrides[stop.id]);
  const parts = [
    ARRIVAL[stop.type],
    ['', ...(hunt.clueSets ?? []).map((t) => t.id)].some((key) => puzzleFor(hunt, stop.id, key)) && 'puzzle',
    stop.challenge && f.challenges[stop.challenge.kind] && 'mini-game',
    f.answers && (stop.answer || overrides.some((o) => o?.answer)) && 'question',
  ].filter(Boolean).join(', ');
  return parts ? parts[0].toUpperCase() + parts.slice(1) : 'Nothing to do yet';
}

/** What a checkpoint still needs: for every team, or (teamId) for one team's version of it. */
export function checkpointNeeds(hunt: Hunt, stop: Stop, teamId = ''): Need[] {
  const f = featuresOf(hunt);
  const out: Need[] = [];
  const teams = hunt.clueSets ?? [];
  const team = teams.find((t) => t.id === teamId);
  const o = team?.overrides[stop.id];
  if (!(o?.clue ?? stop.clue)?.trim()) out.push({ text: 'Needs a clue', tab: 'overview' });
  if (!stop.code.trim()) out.push({ text: 'Needs a code', tab: 'arrival' });
  else if (sameCode(hunt, stop)) out.push({ text: 'Code used twice', tab: 'arrival' });
  if (stop.type === 'Photo' && f.photo && !(team ? (o?.photo ?? stop.photo)?.target : photoCovered(hunt, stop))) out.push({ text: 'Needs a photo', tab: 'arrival' });
  if (stop.type === 'Sight' && f.sight && !(team ? (o?.sight ?? stop.sight)?.refs.length : sightCovered(hunt, stop))) out.push({ text: 'Needs a picture', tab: 'arrival' });
  // With no arrival check, players need a question or a mini-game: every team's version, where there are teams.
  if (stop.type === 'Clue' || stop.type === 'Mini-game') {
    const busy = (own?: { answer?: unknown }) => !!stop.challenge || (f.answers && !!(own?.answer ?? stop.answer));
    const versions = team ? [o] : teams.length ? teams.map((t) => t.overrides[stop.id]) : [undefined];
    if (!versions.every(busy)) out.push({ text: 'Needs something to do', tab: 'activity' });
  }
  if (f.hotCold && stop.hotCold.enabled && !plannedGps(stop)) out.push({ text: 'Needs GPS', tab: 'place' });
  return out;
}
