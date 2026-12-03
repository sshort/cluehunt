// Making new games: a blank hunt, or a copy of an existing game. (The Sedgeford
// sample is seedDB() in seed.ts.) Pure functions; store.ts saves the result.
import { ALL_ON, featuresOf } from './features';
import { seedQuickMessages } from './seed';
import type { DB, Features, Hunt, RehearsalCheck, SetupItem, Stop } from './types';

const rid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export type NewGameFrom = 'blank' | 'copy' | 'sample';

export function newStop(fields: Partial<Stop> & Pick<Stop, 'code'>): Stop {
  return {
    id: rid('stop'), name: '[New stop]', location: '[Location]', zone: '', type: 'QR', clue: '[CLUE TEXT for this stop]',
    hints: ['[HINT 1]', '[HINT 2]', '[HINT 3]'], findMe: '[Short description of the exact spot]', backupSpot: '', estMin: 6,
    hotCold: { enabled: false, unlockMin: 4, radiusM: 30 }, map: { x: 50, y: 35 }, notes: [],
    ...fields,
  };
}

/** A minimal hunt: one stop and the finale (a cryptex, or an ordinary last stop). */
export function blankHunt(title: string, features: Features = ALL_ON): Hunt {
  const type = features.qr ? 'QR' : features.nfc ? 'NFC' : features.staff ? 'Live staff' : 'Hidden cache';
  const first = newStop({ code: 'STP-01', type, name: '[First stop]', ...(features.cryptex ? { digit: 1 } : {}) });
  const last = features.cryptex
    ? newStop({ code: 'FIN-02', type: 'Lockbox', name: '[Finale]', clue: '[FINAL CLUE: where the cryptex is]', instruction: 'Set the cryptex to your digits, in stop order.', map: { x: 50, y: 60 } })
    : newStop({ code: 'FIN-02', type, name: '[Last stop]', clue: '[FINAL CLUE]', map: { x: 50, y: 60 } });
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
    scoring: { solvePts: 50, hintCosts: [0, 10, 25], wrongPenalty: 5, flagAfterMin: 12, pingShowSec: 20, pingCooldownSec: 60 },
    quickMessages: seedQuickMessages().map((m) => ({ ...m, text: m.text.replace(/ Stop 9 reopens at 20:00\./, '').replace(/ in the Dining Room/g, '') })),
    features: structuredClone(features),
    stops: [first, last],
  };
}

const ITEM: Record<Stop['type'], string> = {
  QR: 'QR card', NFC: 'NFC tag', 'QR + NFC': 'QR plaque + NFC tag', 'Live staff': 'Staff cheat sheet', 'Hidden cache': 'Cache container', Lockbox: 'Cryptex', Photo: 'Framed photo',
};

/** One setup item per stop, none placed yet. */
export function setupFor(hunt: Hunt): SetupItem[] {
  return hunt.stops.map((s) => ({
    id: `si_${s.id}`,
    item: ITEM[s.type],
    code: s.type === 'Lockbox' ? 'Combination: digits in stop order' : s.code,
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
    const c: RehearsalCheck[] = [
      { id: `r_${s.id}_code`, stopId: s.id, label: `${s.code} opens the clue`, how: 'auto', code: s.code, status: 'todo' },
      { id: `r_${s.id}_signal`, stopId: s.id, label: 'Mobile signal at the spot', how: 'auto', status: 'todo' },
    ];
    if (f.nfc && s.type.includes('NFC')) c.push({ id: `r_${s.id}_nfc`, stopId: s.id, label: 'NFC tag reads on iPhone and Android', how: 'tick', status: 'todo' });
    if (f.cryptex && s.digit !== undefined) c.push({ id: `r_${s.id}_digit`, stopId: s.id, label: `Digit card readable (${s.digit})`, how: 'tick', status: 'todo' });
    if (f.photo && s.type === 'Photo') c.push({ id: `r_${s.id}_photo`, stopId: s.id, label: 'Photo is recognised by the camera (and decoys aren’t)', how: 'tick', status: 'todo' });
    if (f.staff && s.type === 'Live staff') c.push({ id: `r_${s.id}_staff`, stopId: s.id, label: 'Staff know the password', how: 'tick', status: 'todo' });
    if (s.challenge && f.challenges[s.challenge.kind]) c.push({ id: `r_${s.id}_challenge`, stopId: s.id, label: `Link opens the ${s.challenge.title} challenge and it can be solved`, how: 'tick', status: 'todo' });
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
  db.teams = src.teams.filter((t) => t.session === 'live' && !t.bot && !t.code.startsWith('SOLO-')).map((t) => ({ ...t }));
  db.kit = src.kit.map((k) => ({ ...k, packed: false }));
  return db;
}
