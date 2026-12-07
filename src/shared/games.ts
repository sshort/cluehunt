// Making new games: a blank hunt, a copy of an existing game, or one from a
// hunt file. Pure functions; store.ts saves the result. Nothing here knows any
// venue: example hunts are hunt files (hunts/), imported like any other.
import { ALL_ON, featuresOf } from './features';
import { isPlannedTeam, type HuntPackage } from './io';
import type { DB, Features, Hunt, QuickMessage, RehearsalCheck, SetupItem, Stop } from './types';

const rid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export type NewGameFrom = 'blank' | 'copy' | 'file' | 'example';

/** Ready-made Games Master messages a new game starts with ({team} and {stop} are filled in). */
export const DEFAULT_QUICK_MESSAGES: QuickMessage[] = [
  { id: 'qm-hint', for: 'team', label: 'Try a hint', text: '{team}, you’ve been at {stop} a while. Tap “Hint” on your clue screen for a nudge.' },
  { id: 'qm-close', for: 'team', label: 'You’re close', text: 'You’re very close! Look carefully around {stop}: high, low and behind things.' },
  { id: 'qm-coming', for: 'team', label: 'Help is coming', text: 'Help is on the way. Stay where you are and we’ll find you.' },
  { id: 'qm-checking', for: 'team', label: 'Checking the tag', text: 'We’re checking the tag at {stop}. If it won’t scan, type the code printed beside it on the Scan screen.' },
  { id: 'qm-unlocked', for: 'team', label: 'Unlocked for you', text: 'We’ve unlocked that checkpoint for you. Your next clue is ready.' },
  { id: 'qm-pause', for: 'all', label: 'Pausing soon', text: 'The hunt pauses in 10 minutes for an announcement. We’ll tell you when it starts again.' },
  { id: 'qm-last', for: 'all', label: '15 minutes left', text: 'Fifteen minutes left! Head for the finale.' },
  { id: 'qm-weather', for: 'all', label: 'Rain plan', text: 'Rain on the way: outdoor checkpoints are paused. Stay inside and keep going with the indoor checkpoints.' },
];

export function newStop(fields: Partial<Stop> & Pick<Stop, 'code'>): Stop {
  return {
    id: rid('stop'), name: '[New checkpoint]', location: '[Location]', zone: '', type: 'QR', clue: '[CLUE TEXT for this checkpoint]',
    hints: ['[HINT 1]', '[HINT 2]', '[HINT 3]'], findMe: '[Short description of the exact spot]', backupSpot: '', estMin: 6,
    hotCold: { enabled: false, unlockMin: 0.5, radiusM: 30 }, map: { x: 50, y: 35 }, notes: [],
    ...fields,
  };
}

/** A manual code no checkpoint in the hunt uses yet: CP-01, CP-02, … */
export function freeStopCode(hunt: Hunt, prefix = 'CP'): string {
  const used = new Set(hunt.stops.map((s) => s.code.toUpperCase()));
  for (let n = 1; ; n++) {
    const code = `${prefix}-${String(n).padStart(2, '0')}`;
    if (!used.has(code)) return code;
  }
}

/** "Checkpoint N" for the next checkpoint, skipping a name already taken. */
export function nextStopName(hunt: Hunt): string {
  const names = new Set(hunt.stops.map((s) => s.name.trim().toLowerCase()));
  for (let n = Math.max(1, hunt.stops.length); ; n++) if (!names.has(`checkpoint ${n}`)) return `Checkpoint ${n}`;
}

/**
 * Add a checkpoint before the finale (the last checkpoint stays last), in the same
 * zone as the one before it. Returns its id.
 */
export function insertStop(hunt: Hunt, fields: Partial<Stop> = {}): string {
  const n = hunt.stops.length;
  const s = newStop({ code: freeStopCode(hunt), zone: hunt.stops[n - 2]?.zone ?? '', ...fields });
  hunt.stops.splice(Math.max(0, n - 1), 0, s);
  return s.id;
}

/**
 * Move the checkpoint at `from` to position `to`. The finale stays last: it can't move,
 * and nothing moves after it. False when nothing changed.
 */
export function moveStop(hunt: Hunt, from: number, to: number): boolean {
  const last = hunt.stops.length - 1;
  if (from === last || from < 0 || from > last) return false;
  const target = Math.max(0, Math.min(to, last - 1));
  if (target === from) return false;
  const [s] = hunt.stops.splice(from, 1);
  hunt.stops.splice(target, 0, s);
  return true;
}

/** A minimal hunt: one stop and the finale (a cryptex, or an ordinary last stop). */
export function blankHunt(title: string, features: Features = ALL_ON): Hunt {
  const type = features.qr ? 'QR' : features.nfc ? 'NFC' : features.staff ? 'Live staff' : features.cache ? 'Hidden cache' : features.photo ? 'Photo' : features.sight ? 'Sight' : 'Clue';
  const first = newStop({ code: 'STP-01', type, name: '[First checkpoint]', ...(features.cryptex ? { digit: 1 } : {}) });
  const last = features.cryptex
    ? newStop({ code: 'FIN-02', type: 'Lockbox', name: '[Finale]', clue: '[FINAL CLUE: where the cryptex is]', instruction: 'Set the cryptex to your digits, in checkpoint order.', map: { x: 50, y: 60 } })
    : newStop({ code: 'FIN-02', type, name: '[Last checkpoint]', clue: '[FINAL CLUE]', map: { x: 50, y: 60 } });
  return {
    title: title.trim() || 'New hunt',
    couple: '',
    date: '',
    venue: '',
    starterKey: 'HUNT',
    windowStart: '18:00',
    windowEnd: '20:00',
    hideTopAfter: '21:00',
    prize: '[Prize message shown at the end]',
    hotColdView: 'radar', // new games use the radar; older ones keep the meter until switched
    scoring: { solvePts: 50, hintCosts: [0, 10, 25], wrongPenalty: 5, flagAfterMin: 12, pingShowSec: 20, pingCooldownSec: 15 },
    quickMessages: structuredClone(DEFAULT_QUICK_MESSAGES),
    features: structuredClone(features),
    stops: [first, last],
  };
}

const ITEM: Record<Stop['type'], string> = {
  Clue: 'Nothing to place: the clue is on the phone', QR: 'QR card', NFC: 'NFC tag', 'QR + NFC': 'QR plaque + NFC tag', 'Live staff': 'Staff cheat sheet', 'Hidden cache': 'Cache container', Lockbox: 'Cryptex', Photo: 'Framed photo', Sight: 'Nothing to place: the landmark itself (check it’s visible)', 'Mini-game': 'Mini-game card or prop',
};

/** One setup item per stop, none placed yet. */
export function setupFor(hunt: Hunt): SetupItem[] {
  return hunt.stops.map((s) => ({
    id: `si_${s.id}`,
    item: ITEM[s.type],
    code: s.type === 'Lockbox' ? 'Combination: digits in checkpoint order' : s.code,
    stopId: s.id,
    spot: s.findMe,
    route: s.zone || 'Main route',
    status: 'Not placed',
  }));
}

/** Tech-rehearsal checks for each stop, all still to do. */
export function rehearsalFor(hunt: Hunt): RehearsalCheck[] {
  const f = featuresOf(hunt);
  return hunt.stops.flatMap((s) => {
    const game = s.type === 'Mini-game' && s.challenge;
    const c: RehearsalCheck[] = [
      game
        ? { id: `r_${s.id}_code`, stopId: s.id, label: `The clue opens the ${s.challenge!.title} game and it can be solved`, how: 'tick', status: 'todo' }
        : { id: `r_${s.id}_code`, stopId: s.id, label: `${s.code} opens the clue`, how: 'auto', code: s.code, status: 'todo' },
      { id: `r_${s.id}_signal`, stopId: s.id, label: 'Mobile signal at the spot', how: 'auto', status: 'todo' },
    ];
    if (f.nfc && s.type.includes('NFC')) c.push({ id: `r_${s.id}_nfc`, stopId: s.id, label: 'NFC tag reads on iPhone and Android', how: 'tick', status: 'todo' });
    if (f.cryptex && s.digit !== undefined) c.push({ id: `r_${s.id}_digit`, stopId: s.id, label: `Digit card readable (${s.digit})`, how: 'tick', status: 'todo' });
    if (f.photo && s.type === 'Photo') c.push({ id: `r_${s.id}_photo`, stopId: s.id, label: 'Photo is recognised by the camera (and decoys aren’t)', how: 'tick', status: 'todo' });
    if (f.sight && s.type === 'Sight') c.push({ id: `r_${s.id}_sight`, stopId: s.id, label: 'Sight is recognised in today’s light, from where players stand (try each side)', how: 'tick', status: 'todo' });
    if (f.staff && s.type === 'Live staff') c.push({ id: `r_${s.id}_staff`, stopId: s.id, label: 'Staff know the password', how: 'tick', status: 'todo' });
    if (!game && s.challenge && f.challenges[s.challenge.kind]) c.push({ id: `r_${s.id}_challenge`, stopId: s.id, label: `Link opens the ${s.challenge.title} challenge and it can be solved`, how: 'tick', status: 'todo' });
    if (f.hotCold && s.hotCold.enabled) c.push({ id: `r_${s.id}_gps`, stopId: s.id, label: 'GPS reading usable', how: 'auto', status: 'todo' });
    return c;
  });
}

function emptyDB(hunt: Hunt, now: number): DB {
  return { schema: 2, draft: hunt, draftSavedAt: now, versions: [], teams: [], players: [], events: [], scheduled: [], setup: setupFor(hunt), kit: [], rehearsal: rehearsalFor(hunt), rehearsalNotes: [] };
}

export function blankDB(title: string, features: Features = ALL_ON, now = Date.now()): DB {
  return emptyDB(blankHunt(title, features), now);
}

/**
 * A new game from an existing one: its draft (with a new title and the chosen
 * features), team names and codes, and kit list. No players, events or
 * published versions; the setup plan and rehearsal start again.
 */
export function copyDB(src: DB, title: string, features: Features = featuresOf(src.draft), now = Date.now()): DB {
  const hunt: Hunt = { ...structuredClone(src.draft), title: title.trim() || `${src.draft.title} (copy)`, features: structuredClone(features) };
  hunt.stops.forEach((s) => { s.notes = []; });
  const db = emptyDB(hunt, now);
  db.teams = src.teams.filter((t) => t.session === 'live' && isPlannedTeam(t)).map((t) => ({ ...t }));
  db.kit = src.kit.map((k) => ({ ...k, packed: false }));
  return db;
}

/**
 * A new game from a hunt file: its hunt, setup plan and kit list (a file
 * carries no teams or progress). The rehearsal checklist starts again; nothing
 * is published yet.
 */
export function dbFromPackage(pkg: HuntPackage, title?: string, now = Date.now()): DB {
  const hunt: Hunt = { ...structuredClone(pkg.hunt), ...(title?.trim() ? { title: title.trim() } : {}) };
  const db = emptyDB(hunt, now);
  if (pkg.setup?.length) db.setup = structuredClone(pkg.setup);
  if (pkg.kit) db.kit = structuredClone(pkg.kit);
  return db;
}
