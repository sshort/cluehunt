// Per-game features: which triggers, mini-games and mechanics a game uses.
// effectiveHunt() strips whatever is switched off, so the engine and the player
// app see one consistent hunt; the Builder keeps the raw draft (switching a
// feature back on restores what was there).
import { SIGHT_FP } from './sight';
import { CHALLENGE_KINDS } from './challenges';
import type { ChallengeKind, Features, Hunt, Stop, StopType } from './types';

const ALL_CHALLENGES = Object.fromEntries(CHALLENGE_KINDS.map((c) => [c.kind, true])) as Record<ChallengeKind, boolean>;

export const ALL_ON: Features = {
  qr: true, nfc: true, staff: true, cache: true, photo: true, sight: true, challenges: ALL_CHALLENGES, answers: true, hints: true,
  hotCold: true, leaderboard: true, teams: true, phases: true, starterKey: true, cryptex: true, ar: true,
};

const FINDING_METHODS = ['qr', 'nfc', 'staff', 'cache', 'photo', 'sight'] as const;

/** Whether a game has no enabled checkpoint finding method. */
export function noTrigger(f: Features): boolean {
  return !FINDING_METHODS.some((key) => f[key]);
}

/** The hunt's features with anything unset treated as on. */
export function featuresOf(h: Pick<Hunt, 'features'>): Features {
  const f = h.features ?? {};
  return { ...ALL_ON, ...f, challenges: { ...ALL_CHALLENGES, ...(f.challenges ?? {}) } };
}

type Flag = Exclude<keyof Features, 'challenges'>;

export const FEATURE_GROUPS: { title: string; items: { key: Flag; label: string; blurb: string }[] }[] = [
  { title: 'How players find checkpoints', items: [
    { key: 'qr', label: 'QR codes', blurb: 'Printed codes scanned with the camera' },
    { key: 'nfc', label: 'NFC tags', blurb: 'Tap a phone on a tag hidden in the decor' },
    { key: 'staff', label: 'Live staff', blurb: 'A password given out by briefed staff' },
    { key: 'cache', label: 'Hidden caches', blurb: 'Containers with a code inside' },
    { key: 'photo', label: 'Photo checkpoints', blurb: 'Point the camera at the correct photo, e.g. one framed photo among several' },
    { key: 'sight', label: 'Sight checkpoints', blurb: 'Point the camera at a real thing (a sculpture, building, tree or sign) to find the checkpoint' },
  ] },
  { title: 'Puzzles', items: [
    { key: 'answers', label: 'Answers', blurb: 'A question to answer after finding a checkpoint' },
    { key: 'cryptex', label: 'Cryptex finale', blurb: 'Checkpoints give digits; the last checkpoint is a combination lock' },
  ] },
  { title: 'Help and competition', items: [
    { key: 'hints', label: 'Hints', blurb: 'Three tiered hints per checkpoint, with point costs' },
    { key: 'hotCold', label: 'Hot or cold', blurb: 'GPS meter on outdoor checkpoints' },
    { key: 'leaderboard', label: 'Leaderboard', blurb: 'Team and player rankings' },
  ] },
  { title: 'Joining and timing', items: [
    { key: 'teams', label: 'Teams', blurb: 'Join a team with a code (off: everyone plays solo)' },
    { key: 'starterKey', label: 'Starter key', blurb: '4-letter key from the online prelude, needed to join' },
    { key: 'phases', label: 'Phases', blurb: 'Open and close checkpoints by date and time' },
    { key: 'ar', label: 'AR toast', blurb: 'Link to the AR photo filter when the hunt is finished' },
  ] },
];

/** Stop types a game can use, given its features. */
export function stopTypes(f: Features): StopType[] {
  const t: StopType[] = ['Clue'];
  if (CHALLENGE_KINDS.some((c) => f.challenges[c.kind])) t.push('Mini-game');
  if (f.qr) t.push('QR');
  if (f.nfc) t.push('NFC');
  if (f.qr && f.nfc) t.push('QR + NFC');
  if (f.staff) t.push('Live staff');
  if (f.cache) t.push('Hidden cache');
  if (f.photo) t.push('Photo');
  if (f.sight) t.push('Sight');
  if (f.cryptex) t.push('Lockbox');
  return t;
}

export function typeAllowed(type: StopType, f: Features): boolean {
  return stopTypes(f).includes(type);
}

/** Selecting a checkpoint type makes its required game feature available. */
export function featuresForStopType(f: Features, type: StopType): Features {
  switch (type) {
    case 'QR': return { ...f, qr: true };
    case 'NFC': return { ...f, nfc: true };
    case 'QR + NFC': return { ...f, qr: true, nfc: true };
    case 'Live staff': return { ...f, staff: true };
    case 'Hidden cache': return { ...f, cache: true };
    case 'Photo': return { ...f, photo: true };
    case 'Sight': return { ...f, sight: true };
    case 'Lockbox': return { ...f, cryptex: true };
    case 'Clue': return { ...f, answers: true };
    case 'Mini-game': return Object.values(f.challenges).some(Boolean) ? f : { ...f, challenges: { ...f.challenges, button: true } };
  }
}

export function challengeKinds(f: Features): ChallengeKind[] {
  return CHALLENGE_KINDS.map((c) => c.kind).filter((k) => f.challenges[k]);
}

/** The player's "I found it" button text, by the triggers in use (and the current stop). */
export function findItText(f: Features, stop?: Stop | null): string {
  if (stop?.type === 'Mini-game') return 'Play the mini-game';
  if (stop?.type === 'Photo' && f.photo && stop.photo?.target) return 'Found it? Scan the photo';
  if (stop?.type === 'Sight' && f.sight && stop.sight?.refs.length) return 'Found it? Point your camera at it';
  if (f.qr && f.nfc) return 'Found it? Scan the code or tap the tag';
  if (f.qr) return 'Found it? Scan the code';
  if (f.nfc) return 'Found it? Tap the tag';
  return 'Found it? Enter the code';
}

/** The hunt as players and the engine see it: switched-off features removed. */
export function effectiveHunt(h: Hunt): Hunt {
  const f = featuresOf(h);
  const strip = (s: Stop): Stop => {
    const out: Stop = { ...s };
    if (out.challenge && !f.challenges[out.challenge.kind]) delete out.challenge;
    if (out.type === 'Mini-game' && !out.challenge) out.type = 'QR'; // keep a manual-code path if its game was switched off
    if (!f.answers) delete out.answer;
    if (!f.cryptex) delete out.digit;
    if (!f.phases) delete out.phaseId;
    if (!f.hotCold && out.hotCold.enabled) out.hotCold = { ...out.hotCold, enabled: false };
    if (!f.photo || out.type !== 'Photo') delete out.photo;
    if (!f.sight || out.type !== 'Sight') delete out.sight;
    return out;
  };
  const stops = h.stops.map(strip);
  // The finale opens the number cryptex directly: a link mini-game there is ignored (E.linkChallenge).
  const last = stops.at(-1);
  if (f.cryptex && last?.type === 'Lockbox' && last.challenge) stops[stops.length - 1] = { ...last, challenge: undefined };
  return { ...h, stops, ...(f.phases ? {} : { phases: undefined }) };
}

/**
 * Whether every team has a photo (or sight) to find at a checkpoint: the default, or failing
 * that every Builder team's own. (Live teams must have a Builder team before their wave starts.)
 */
export function photoCovered(hunt: Hunt, stop: Stop): boolean {
  return !!stop.photo?.target || (!!hunt.clueSets?.length && hunt.clueSets.every((s) => !!s.overrides[stop.id]?.photo?.target));
}
export function sightCovered(hunt: Hunt, stop: Stop): boolean {
  return !!stop.sight?.refs.length || (!!hunt.clueSets?.length && hunt.clueSets.every((s) => !!s.overrides[stop.id]?.sight?.refs.length));
}

/** Where a warning is fixed: a checkpoint's tab (in one team's version, if only that one needs it), Features or Goal. */
export type WarningFix = { stopId: string; tab: 'arrival' | 'activity'; teamId?: string } | 'features' | 'goal';
export interface GameWarning { text: string; fix: WarningFix }

/** Things in the draft for the Builder to point out (mostly something switched off), each with where it's fixed. */
export function gameWarnings(h: Hunt): GameWarning[] {
  const f = featuresOf(h);
  const w: GameWarning[] = [];
  const at = (stops: Stop[], tab: 'arrival' | 'activity'): WarningFix => (stops[0] ? { stopId: stops[0].id, tab } : 'features');
  // `what` picks {one|many} by the count: "1 stop has…", "3 stops have…".
  const count = (stops: Stop[] | number, what: string, then: string, fix: WarningFix) => {
    const n = typeof stops === 'number' ? stops : stops.length;
    if (n) w.push({ text: `${n} checkpoint${n > 1 ? 's' : ''} ${what.replace(/\{([^|}]*)\|([^}]*)\}/g, n > 1 ? '$2' : '$1')}: ${then}`, fix });
  };
  const offType = h.stops.filter((s) => !typeAllowed(s.type, f));
  count(offType, '{has|have} a type that’s switched off', 'they still work by typing their code, but change their type', at(offType, 'arrival'));
  const offGame = h.stops.filter((s) => s.challenge && !f.challenges[s.challenge.kind]);
  count(offGame, '{uses|use} a switched-off mini-game', 'their links open straight to the clue', at(offGame, 'activity'));
  const noGame = h.stops.filter((s) => s.type === 'Mini-game' && !s.challenge);
  count(noGame, '{is|are} a Mini-game checkpoint with no game', 'choose one on the checkpoint’s At the checkpoint tab', at(noGame, 'activity'));
  if (!f.answers) count(h.stops.filter((s) => s.answer).length, '{has|have} an answer', 'it’s skipped, so finding the checkpoint solves it', 'features');
  if (h.clueSets?.length && !f.teams) w.push({ text: 'Builder teams need Teams switched on.', fix: 'features' });
  if (h.clueSets?.length && !f.answers && h.clueSets.some((set) => Object.values(set.overrides).some((o) => o.answer))) w.push({ text: 'Team answer overrides need Answers switched on.', fix: 'features' });
  if (!f.cryptex) count(h.stops.filter((s) => s.digit !== undefined).length, '{gives|give} a digit', 'digits are hidden and there’s no cryptex', 'goal');
  if (!f.hotCold) count(h.stops.filter((s) => s.hotCold.enabled).length, '{uses|use} hot or cold', 'the meter is hidden', 'features');
  if (!f.phases) count(h.stops.filter((s) => s.phaseId).length, '{belongs|belong} to a phase', 'they’re open all the time', 'features');
  if (f.photo) {
    const none = h.stops.filter((s) => s.type === 'Photo' && !photoCovered(h, s));
    count(none, '{is a Photo checkpoint|are Photo checkpoints} with no photo yet', 'add the photo on the checkpoint’s Arrival tab (or one in every team’s version); until then players type the code', at(none, 'arrival'));
  }
  if (f.sight) {
    const none = h.stops.filter((s) => s.type === 'Sight' && !sightCovered(h, s));
    count(none, '{is a Sight checkpoint|are Sight checkpoints} with no reference photo yet', 'take one on the checkpoint’s Arrival tab (or one in every team’s version); until then players type its code', at(none, 'arrival'));
    // Reference photos fingerprinted before the square views (SightRef.fp) match tilted or distant views less well.
    const stale = (x?: { refs: { photo?: string; fp?: number }[] }) => !!x?.refs.some((r) => !!r.photo && r.fp !== SIGHT_FP);
    const old = h.stops.filter((s) => s.type === 'Sight' && (stale(s.sight) || (h.clueSets ?? []).some((c) => stale(c.overrides[s.id]?.sight))));
    // The first that needs it: the default version, or else the first team's that does.
    const first = old[0];
    const team = first && !stale(first.sight) ? h.clueSets?.find((c) => stale(c.overrides[first.id]?.sight)) : undefined;
    count(old, '{has|have} reference photos with older fingerprints', 'the camera matches them less well when tilted or further away. Update their fingerprints, then publish',
      first ? { stopId: first.id, tab: 'arrival', ...(team ? { teamId: team.id } : {}) } : 'features');
  }
  const last = h.stops[h.stops.length - 1];
  if (f.cryptex && last?.type === 'Lockbox' && last.challenge) w.push({ text: 'The final Lockbox has a link mini-game. It’s ignored: players go straight to the number cryptex. Set its link to “Clue only”.', fix: { stopId: last.id, tab: 'activity' } });
  if (f.cryptex && last?.type !== 'Lockbox') w.push({ text: 'The last checkpoint isn’t a Lockbox, so the cryptex finale is skipped.', fix: 'goal' });
  return w;
}

/** The warnings' text (gameWarnings has where each is fixed). */
export function featureWarnings(h: Hunt): string[] {
  return gameWarnings(h).map((x) => x.text);
}
