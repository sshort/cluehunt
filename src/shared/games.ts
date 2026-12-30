// Making new games: a blank hunt, a copy of an existing game, or one from a
// hunt file. Pure functions; store.ts saves the result. Nothing here knows any
// venue: example hunts are hunt files (hunts/), imported like any other.
import { sameJson } from './sameJson';
import { ALL_ON, featuresOf, savedFeatures } from './features';
import type { HuntPackage } from './io';
import type { DB, Features, Hunt, RehearsalCheck, SetupItem, Stop } from './types';

const rid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export type NewGameFrom = 'blank' | 'copy' | 'file' | 'example';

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
  // Not on the site plan until someone puts it there (the Venue map's tray lists it).
  const s = newStop({ code: freeStopCode(hunt), zone: hunt.stops[n - 2]?.zone ?? '', map: { x: 50, y: 35, unplaced: true }, ...fields });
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
    // The event day is the Games Master's (Games Master → Event day): blank here.
    windowStart: '',
    windowEnd: '',
    hideTopAfter: '',
    prize: '[Prize message shown at the end]',
    hotColdView: 'radar', // new games use the radar; older ones keep the meter until switched
    scoring: { solvePts: 50, hintCosts: [0, 10, 25], wrongPenalty: 5, flagAfterMin: 12, pingShowSec: 20, pingCooldownSec: 15 },
    quickMessages: [],
    features: structuredClone(features),
    stops: [first, last],
  };
}

const ITEM: Record<Stop['type'], string> = {
  Clue: 'Nothing to place: the clue is on the phone', QR: 'QR card', NFC: 'NFC tag', 'QR + NFC': 'QR plaque + NFC tag', 'Live staff': 'Staff cheat sheet', 'Hidden cache': 'Cache container', Lockbox: 'Cryptex', Photo: 'Framed photo', Sight: 'Nothing to place: the landmark itself (check it’s visible)', 'Mini-game': 'Mini-game card or prop',
};

/**
 * The Builder teams with something of their own to place or check at a stop: a framed photo
 * (Photo), a mini-game card or prop (Mini-game), or a landmark (Sight). Clues and answers are
 * on the phone, so they need nothing. `allOwn`: every Builder team has its own and the stop has
 * no default, so the default item isn't needed.
 */
function teamThings(hunt: Hunt, s: Stop): { sets: { id: string; name: string }[]; allOwn: boolean } {
  const sets = hunt.clueSets ?? [];
  const own = (o: NonNullable<typeof sets[number]['overrides'][string]> | undefined) =>
    s.type === 'Photo' ? !!o?.photo?.target : s.type === 'Sight' ? !!o?.sight?.refs.length : s.type === 'Mini-game' ? !!o?.challenge : false;
  const mine = sets.filter((c) => own(c.overrides[s.id]));
  const hasDefault = s.type === 'Photo' ? !!s.photo?.target : s.type === 'Sight' ? !!s.sight?.refs.length : !!s.challenge;
  return { sets: mine, allOwn: !!sets.length && mine.length === sets.length && !hasDefault };
}

/** One setup item per stop, plus one per Builder team with its own photo, prop or landmark there; none placed yet. */
export function setupFor(hunt: Hunt): SetupItem[] {
  return hunt.stops.flatMap((s) => {
    const base: SetupItem = {
      id: `si_${s.id}`,
      item: ITEM[s.type],
      code: s.type === 'Lockbox' ? 'Combination: digits in checkpoint order' : s.code,
      stopId: s.id,
      spot: s.findMe,
      route: s.zone || 'Main route',
      status: 'Not placed',
    };
    const { sets, allOwn } = teamThings(hunt, s);
    const forTeam = sets.map((c): SetupItem => ({
      ...base,
      id: `si_${s.id}__${c.id}`,
      item: s.type === 'Sight' ? `${c.name}’s landmark: check it’s visible` : `${ITEM[s.type]} for ${c.name}`,
    }));
    return allOwn ? forTeam : [base, ...forTeam];
  });
}

/** The fields a published change rewrites while an item is still to be placed (later, the crew's record stands). */
const PLAN_FIELDS = ['item', 'code', 'stopId', 'spot', 'route'] as const;

/**
 * Setup items after publishing `hunt`: one for each checkpoint (and per-team photo, prop or
 * landmark) now in it, in checkpoint order. Items the crew have touched keep their record;
 * untouched ones take the new plan. An item for something no longer in the hunt stays only
 * if it was placed (it still has to be packed up); items added by hand (no checkpoint) stay.
 */
export function refreshSetup(current: SetupItem[], hunt: Hunt): SetupItem[] {
  const had = new Map(current.map((i) => [i.id, i]));
  const touched = (i: SetupItem) => i.status !== 'Not placed' || !!i.placedAt || !!i.gps || !!i.photo || !!i.collectedAt;
  const fresh = setupFor(hunt).map((n) => {
    const o = had.get(n.id);
    if (!o) return n;
    const plan = Object.fromEntries(PLAN_FIELDS.map((k) => [k, n[k]]));
    return touched(o) ? { ...o, stopId: n.stopId } : { ...o, ...plan };
  });
  const ids = new Set(fresh.map((i) => i.id));
  return [...fresh, ...current.filter((i) => !ids.has(i.id) && (!i.stopId || touched(i)))];
}

/** Rehearsal checks after publishing `hunt`: results kept for checks still asked, new ones to do, the rest dropped. */
export function refreshRehearsal(current: RehearsalCheck[], hunt: Hunt): RehearsalCheck[] {
  const had = new Map(current.map((c) => [c.id, c]));
  return rehearsalFor(hunt).map((n) => {
    const o = had.get(n.id);
    return o ? { ...n, status: o.status, ...(o.note ? { note: o.note } : {}), ...(o.at ? { at: o.at } : {}) } : n;
  });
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
    // Each Builder team's own photo, landmark or mini-game is tested too.
    for (const set of hunt.clueSets ?? []) {
      const o = set.overrides[s.id];
      if (f.photo && s.type === 'Photo' && o?.photo?.target) c.push({ id: `r_${s.id}_photo__${set.id}`, stopId: s.id, label: `${set.name}’s photo is recognised by the camera (and decoys aren’t)`, how: 'tick', status: 'todo' });
      if (f.sight && s.type === 'Sight' && o?.sight?.refs.length) c.push({ id: `r_${s.id}_sight__${set.id}`, stopId: s.id, label: `${set.name}’s sight is recognised in today’s light, from where players stand`, how: 'tick', status: 'todo' });
      if (o?.challenge && f.challenges[o.challenge.kind]) c.push({ id: `r_${s.id}_challenge__${set.id}`, stopId: s.id, label: `${set.name}’s ${o.challenge.title} ${s.type === 'Mini-game' ? 'game' : 'challenge'} opens and can be solved`, how: 'tick', status: 'todo' });
    }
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
 * The blank "New hunt" every browser starts with (the store always keeps one game open), never worked
 * on. Anything changed at all, even its title, makes it someone's work.
 */
export function isUntouchedBlank(d: DB): boolean {
  const plain = (h: Hunt) => ({ ...h, stops: h.stops.map((s) => ({ ...s, id: '' })) });
  return !d.versions.length && !d.teams.length && !d.players.length && !d.events.length && sameJson(plain(d.draft), plain(blankHunt('New hunt')));
}

/**
 * A new game from an existing one: its draft (with a new title and the chosen
 * features) and kit list. No teams, players, events or
 * published versions; the setup plan and rehearsal start again.
 */
export function copyDB(src: DB, title: string, features: Features = savedFeatures(src.draft), now = Date.now()): DB {
  const hunt: Hunt = { ...structuredClone(src.draft), title: title.trim() || `${src.draft.title} (copy)`, features: structuredClone(features) };
  hunt.stops.forEach((s) => { s.notes = []; });
  const db = emptyDB(hunt, now);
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
