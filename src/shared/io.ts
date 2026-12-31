// Builder import / export. A hunt file is one self-contained JSON package of the
// game's design: the draft hunt (stops, clues, challenges, scoring, phases,
// messages, site plan), the setup plan (items, spots, GPS and photos), the kit
// list, and every picture those use (uploaded pictures are carried inside the
// file, so it opens on any server). Never live data: no teams, players, events,
// scheduled announcements, or setup and packing progress, going out or coming in.
// Imports are checked and filled with defaults so a hand-edited file can't break play.
import { acceptedText } from './seal';
import { MATCH_RULES, type MatchRule } from './types';
import { isLockKind, maxWheels, WHEELS } from './locks';
import { isChimesMelody } from './xmas';
import { JIGSAW_LIMITS } from './puzzleJigsaw';
import { liftPuzzleTeams, PUZZLE_LIMITS, tidyPuzzleChoices, type MadePuzzle } from './puzzles';
import { SCYTALE_LIMITS } from './puzzleScytale';
import { SLICEFORM_LIMITS } from './puzzleSliceform';
import { TANGRAM_LIMITS } from './puzzleTangram';
import { WHEEL_LIMITS } from './puzzleWheel';
import { CHALLENGE_KINDS, DIAL_NUMBERS, cleanCipherWord } from './challenges';
import { ALL_ON } from './features';
import { GPS_SOURCE, stopGps } from './engine';
import { SIGHT_DEFAULTS, validEmbedding } from './sight';
import { MATERIAL_LIMITS } from './printMaterials';
import type { Challenge, ClueSet, Hunt, KitItem, Phase, PhotoRef, PhotoStop, QuickMessage, SetupItem, SightRef, SightStop, Stop, StopType, PlanFloor, PlanRoom, GeoAnchor, PrintPage } from './types';

export const FORMAT = 'cluehunt.hunt';
export const FORMAT_VERSION = 2;

export interface HuntFile {
  format: typeof FORMAT;
  version: number;
  exportedAt: string;
  hunt: Hunt;
  setup?: SetupItem[];
  kit?: KitItem[];
  /** Uploaded pictures the file refers to (e.g. "/api/media/m_…"), as data URLs. */
  media?: Record<string, string>;
}

export interface HuntPackage {
  hunt: Hunt;
  setup?: SetupItem[];
  kit?: KitItem[];
}

/** The setup plan without one day's progress: every item not placed yet. Spots, GPS and photos stay. */
export function plannedSetup(items: SetupItem[]): SetupItem[] {
  return items.map(({ id, item, code, stopId, spot, route, gps, photo }) => ({ id, item, code, stopId, spot, route, status: 'Not placed' as const, ...(gps ? { gps } : {}), ...(photo ? { photo } : {}) }));
}

/** The kit list with nothing packed. */
export function plannedKit(kit: KitItem[]): KitItem[] {
  return kit.map((k) => ({ ...k, packed: false }));
}

const MEDIA_REF = /^\/api\/media\/m_[0-9a-f-]{36}$/;
/** A PDF carried in a hunt file (an uploaded printable), stored as an upload when the hunt is saved. */
const INLINE_PDF = /^data:application\/pdf;base64,[A-Za-z0-9+/]+=*$/;
const MAX_INLINE_PDF = 7_000_000; // base64 of the server's 5 MB

/** Every uploaded-picture address a package uses. */
export function mediaRefs(pkg: HuntPackage): string[] {
  const found = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === 'string') {
      if (MEDIA_REF.test(v)) found.add(v);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(pkg.hunt);
  walk(pkg.setup);
  return [...found];
}

/**
 * The whole game as a hunt file. `fetchMedia` turns an uploaded picture's
 * address into a data URL so the file carries it; without it (or if a fetch
 * fails) the address is kept and the importer is warned.
 */
export async function exportPackage(pkg: HuntPackage, fetchMedia?: (url: string) => Promise<string>): Promise<string> {
  const media: Record<string, string> = {};
  if (fetchMedia) {
    for (const url of mediaRefs(pkg)) {
      try {
        media[url] = await fetchMedia(url);
      } catch {
        /* left as a link */
      }
    }
  }
  const file: HuntFile = {
    format: FORMAT,
    version: FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    hunt: pkg.hunt,
    ...(pkg.setup ? { setup: plannedSetup(pkg.setup) } : {}),
    ...(pkg.kit ? { kit: plannedKit(pkg.kit) } : {}),
    ...(Object.keys(media).length ? { media } : {}),
  };
  return JSON.stringify(file, null, 2);
}

/** The hunt and, optionally, its setup plan and kit list (no pictures fetched). */
export function exportHunt(hunt: Hunt, setup?: SetupItem[], kit?: KitItem[]): string {
  const file: HuntFile = {
    format: FORMAT,
    version: FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    hunt,
    ...(setup ? { setup: plannedSetup(setup) } : {}),
    ...(kit ? { kit: plannedKit(kit) } : {}),
  };
  return JSON.stringify(file, null, 2);
}

/** Replace picture addresses the file carries with the pictures themselves. */
function inlineMedia(v: unknown, media: Record<string, string>): unknown {
  if (typeof v === 'string') return media[v] ?? v;
  if (Array.isArray(v)) return v.map((x) => inlineMedia(x, media));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, inlineMedia(x, media)]));
  return v;
}

function csvCell(v: unknown): string {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const cleanMatch = (x: unknown): MatchRule => MATCH_RULES.find((m) => m === x) ?? 'exact';

/** One row per stop, for a spreadsheet or a printed run sheet. */
export function stopsCsv(hunt: Hunt, tagUrl: (code: string) => string): string {
  const head = ['#', 'Name', 'Phase', 'Location', 'Zone', 'Type', 'Code', 'Link (QR / NFC)', 'Challenge', 'Clue', 'Answer', 'Digit', 'Hint 1', 'Hint 2', 'Hint 3', 'Find me', 'Backup spot', 'Est. min', 'Hot or cold', 'Lat', 'Lng', 'GPS set by'];
  const rows = hunt.stops.map((s, i) => [
    i + 1, s.name, hunt.phases?.find((p) => p.id === s.phaseId)?.name ?? '', s.location, s.zone, s.type, s.code, tagUrl(s.code), s.challenge ? `${s.challenge.kind}: ${s.challenge.title}` : '', s.clue, s.answer ? acceptedText(s.answer) : '', s.digit ?? '',
    ...s.hints, s.findMe, s.backupSpot, s.estMin, s.hotCold.enabled ? `on, ${s.hotCold.radiusM} m` : 'off', stopGps(s)?.lat ?? '', stopGps(s)?.lng ?? '', stopGps(s) ? GPS_SOURCE[stopGps(s)!.by] : '',
  ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export type ImportResult =
  | ({ ok: true; warnings: string[] } & HuntPackage)
  | { ok: false; error: string };

const TYPES: StopType[] = ['Clue', 'QR', 'NFC', 'QR + NFC', 'Live staff', 'Hidden cache', 'Lockbox', 'Photo', 'Mini-game', 'Sight'];
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const obj = (v: unknown): Record<string, any> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {});

/** Keep only known on/off switches; anything missing stays "on". */
function cleanFeatures(v: unknown): NonNullable<Hunt['features']> {
  const f = obj(v);
  const out: NonNullable<Hunt['features']> = {};
  for (const k of Object.keys(ALL_ON) as (keyof typeof ALL_ON)[]) {
    if (k === 'challenges') continue;
    if (typeof f[k] === 'boolean') out[k] = f[k];
  }
  const c = obj(f.challenges);
  const ch: Record<string, boolean> = {};
  for (const k of Object.keys(ALL_ON.challenges)) if (typeof c[k] === 'boolean') ch[k] = c[k];
  if (Object.keys(ch).length) out.challenges = ch;
  return out;
}

const nums = (v: unknown, n: number): number[] | null =>
  Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1.0001) ? (v as number[]) : null;

/** A reference photo's tie to the puzzle picture it was made from: a puzzle id and a picture, or none. */
function fromPuzzle(v: unknown): { fromPuzzle?: { id: string; picture: string } } {
  const o = obj(v);
  const id = str(o.id);
  const picture = cleanPicture(o.picture);
  return /^[A-Za-z0-9_-]{1,64}$/.test(id) && picture ? { fromPuzzle: { id, picture } } : {};
}

/** A photo fingerprint from a file: right lengths, finite numbers, or dropped. */
function cleanSight(v: unknown): SightStop {
  const o = obj(v);
  const refs: SightRef[] = (Array.isArray(o.refs) ? o.refs : []).slice(0, 6).flatMap((r: unknown) => {
    const x = obj(r);
    if (!validEmbedding(x.emb)) return [];
    const zoom = (Array.isArray(x.zoom) ? x.zoom : []).filter(validEmbedding).slice(0, 8);
    return [{ emb: x.emb, ...(zoom.length ? { zoom } : {}), ...(x.fp === 2 ? { fp: 2 } : {}), ...(typeof x.heading === 'number' && x.heading >= 0 && x.heading < 360 ? { heading: Math.round(x.heading) } : {}), ...(cleanPicture(x.photo) ? { photo: cleanPicture(x.photo) } : {}), ...fromPuzzle(x.fromPuzzle) }];
  });
  const t = num(o.threshold, SIGHT_DEFAULTS.threshold);
  const r = num(o.radiusM, SIGHT_DEFAULTS.radiusM);
  return {
    refs,
    ...(cleanPicture(o.ghost) ? { ghost: cleanPicture(o.ghost) } : {}),
    showGhost: o.showGhost !== false,
    threshold: Math.min(0.95, Math.max(0.3, t)),
    radiusM: Math.min(500, Math.max(5, r)),
  };
}

function cleanPhotoRef(v: unknown): PhotoRef | null {
  const r = obj(v);
  const sig = obj(r.sig);
  const g = nums(sig.g, 256), h = nums(sig.h, 128), c = nums(sig.c, 32);
  const aspect = num(r.aspect, 0);
  if (sig.v !== 1 || !g || !h || !c || !(aspect > 0.1 && aspect < 10)) return null;
  const thumb = str(r.thumb);
  return {
    sig: { v: 1, g, h, c, cn: Math.max(0, num(sig.cn, 0)) },
    aspect,
    // Inline, or stored as one of the game's pictures (the server moves inline pictures out on save).
    ...((thumb.startsWith('data:image/') && thumb.length < 200_000) || /^\/api\/media\/[A-Za-z0-9_-]+$/.test(thumb) ? { thumb } : {}),
    ...(str(r.label) ? { label: str(r.label).slice(0, 120) } : {}),
  };
}

function cleanPhoto(v: unknown, warn: (m: string) => void, where: string): PhotoStop {
  const p = obj(v);
  const target = p.target ? cleanPhotoRef(p.target) : null;
  if (p.target && !target) warn(`${where}: the photo’s fingerprint isn’t valid; add the photo again in the Builder`);
  const decoys = (Array.isArray(p.decoys) ? p.decoys : []).map(cleanPhotoRef);
  if (decoys.some((d) => !d)) warn(`${where}: ${decoys.filter((d) => !d).length} decoy photo(s) dropped (invalid fingerprint)`);
  return {
    ...(target ? { target } : {}),
    decoys: decoys.filter((d): d is PhotoRef => !!d).slice(0, 12),
    strictness: ['relaxed', 'normal', 'strict'].includes(p.strictness) ? p.strictness : 'normal',
    ...(cleanPicture(p.ghost) ? { ghost: cleanPicture(p.ghost) } : {}),
    ...(p.showGhost === false ? { showGhost: false } : {}),
  };
}

function cleanQuickMessages(list: unknown[], warn: (w: string) => void): QuickMessage[] {
  const out: QuickMessage[] = [];
  list.forEach((v, i) => {
    const m = obj(v);
    const text = str(m.text).trim();
    if (!text) return warn(`Quick message ${i + 1}: no text, dropped`);
    out.push({ id: str(m.id) || `qm-${i + 1}`, label: str(m.label).trim() || text.slice(0, 24), text, for: m.for === 'all' ? 'all' : 'team' });
  });
  return out;
}

/**
 * A picture reference: an uploaded picture, a web address, or a data URL that
 * isn't huge. `svg` also allows an SVG data URL (a drawn site plan; it is only
 * ever shown as a picture, so it can't run anything).
 */
export function cleanPicture(v: unknown, svg = false): string | undefined {
  if (typeof v !== 'string') return undefined;
  if (svg && /^data:image\/svg\+xml,[A-Za-z0-9%._~!*'()-]+$/.test(v) && v.length < 200_000) return v;
  if (/^\/api\/media\/m_[0-9a-f-]{36}$/.test(v)) return v;
  if (/^https:\/\/[^\s"'<>]+$/.test(v) && v.length < 2000) return v;
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(v) && v.length < 3_000_000) return v;
  return undefined;
}

function cleanChallenge(v: unknown, warn: (w: string) => void, where: string): Challenge | undefined {
  if (v === undefined || v === null) return undefined;
  const c = obj(v);
  if (!CHALLENGE_KINDS.some((k) => k.kind === c.kind)) {
    warn(`${where}: unknown challenge “${String(c.kind)}” dropped`);
    return undefined;
  }
  return {
    kind: c.kind,
    title: str(c.title, 'Challenge'),
    prompt: str(c.prompt),
    ...(c.holdSec !== undefined ? { holdSec: num(c.holdSec, 3) } : {}),
    ...(c.size !== undefined ? { size: num(c.size, 3) } : {}),
    ...(c.rounds !== undefined ? { rounds: num(c.rounds, 4) } : {}),
    ...(cleanPicture(c.image) ? { image: cleanPicture(c.image) } : {}),
    ...(typeof c.allowTilt === 'boolean' ? { allowTilt: c.allowTilt } : {}),
    ...(c.rollSpeed !== undefined ? { rollSpeed: Math.min(5, Math.max(1, num(c.rollSpeed, 3))) } : {}),
    ...(typeof c.word === 'string' && (c.kind === 'cryptex' ? c.word.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8) : cleanCipherWord(c.word)) ? { word: c.kind === 'cryptex' ? c.word.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8) : cleanCipherWord(c.word) } : {}),
    ...(typeof c.shift === 'number' && Number.isFinite(c.shift) ? { shift: Math.min(25, Math.max(1, Math.round(c.shift))) } : {}),
    ...(typeof c.showKey === 'boolean' ? { showKey: c.showKey } : {}),
    ...(c.tumblers !== undefined ? { tumblers: c.kind === 'cryptex' ? Math.min(8, Math.max(3, Math.round(num(c.tumblers, 4)))) : Math.min(5, Math.max(2, Math.round(num(c.tumblers, 3)))) } : {}),
    ...(Array.isArray(c.target) && c.target.length >= 2
      ? { target: c.target.slice(0, 5).map((v) => Math.min(DIAL_NUMBERS - 1, Math.max(0, Math.round(num(v, 0))))) }
      : {}),
    ...(typeof c.clicks === 'boolean' ? { clicks: c.clicks } : {}),
    ...(c.beats !== undefined ? { beats: Math.min(7, Math.max(4, Math.round(num(c.beats, 5)))) } : {}),
    ...(c.pace !== undefined ? { pace: Math.min(3, Math.max(1, Math.round(num(c.pace, 2)))) } : {}),
    ...(c.digits !== undefined ? { digits: Math.min(6, Math.max(3, Math.round(num(c.digits, 4)))) } : {}),
    ...(c.patches !== undefined ? { patches: Math.min(40, Math.max(20, Math.round(num(c.patches, 30)))) } : {}),
    ...(typeof c.bearing === 'number' && Number.isFinite(c.bearing) ? { bearing: Math.min(359, Math.max(0, Math.round(c.bearing))) } : {}),
    ...(c.tolerance !== undefined ? { tolerance: Math.min(25, Math.max(2, Math.round(num(c.tolerance, 5)))) } : {}),
    ...(c.shakes !== undefined ? { shakes: Math.min(10, Math.max(4, Math.round(num(c.shakes, 6)))) } : {}),
    // Christmas set
    ...(c.pulls !== undefined ? { pulls: Math.min(5, Math.max(2, Math.round(num(c.pulls, 3)))) } : {}),
    ...(['slow', 'medium', 'fast'].includes(c.speed) ? { speed: c.speed } : {}),
    ...(c.bulbs !== undefined ? { bulbs: Math.min(14, Math.max(6, Math.round(num(c.bulbs, 8)))) } : {}),
    ...(['multicolour', 'warm'].includes(c.palette) ? { palette: c.palette } : {}),
    ...(c.blocked !== undefined ? { blocked: Math.min(4, Math.max(0, Math.round(num(c.blocked, 2)))) } : {}),
    ...(isChimesMelody(c.melody) ? { melody: c.melody } : {}),
    ...(c.notes !== undefined ? { notes: Math.min(10, Math.max(4, Math.round(num(c.notes, 6)))) } : {}),
    ...(c.flaps !== undefined ? { flaps: Math.min(6, Math.max(3, Math.round(num(c.flaps, 4)))) } : {}),
    ...(['candy', 'tartan', 'holly'].includes(c.pattern) ? { pattern: c.pattern } : {}),
  };
}

/**
 * A puzzle to make, checked and trimmed (from a hunt file, or the Workshop): null if it isn't one.
 * `stopIds` and `setIds` are the hunt's checkpoints and Builder teams (empty for the Workshop, where
 * a puzzle has no checkpoint or teams yet).
 */
export function cleanPuzzle(raw: unknown, stopIds: Set<string>, setIds: Set<string>): MadePuzzle | null {
  const p = obj(raw);
  const clamp = (v: unknown, lo: number, hi: number, d: number) => Math.round(Math.min(hi, Math.max(lo, num(v, d))));
  const ids = stopIds;
  const teamAnswers = Object.fromEntries(Object.entries(obj(p.teamAnswers)).filter(([k, v]) => setIds.has(k) && typeof v === 'string' && v.trim()).map(([k, v]) => [k, (v as string).trim().slice(0, 60)]));
  const playedBy = setIds.size && Array.isArray(p.playedBy) ? [...new Set(p.playedBy.filter((k): k is string => typeof k === 'string' && (k === '' || setIds.has(k))))] : [];
  const base = {
    id: str(p.id).trim().slice(0, 64) || `pz_${Math.random().toString(36).slice(2, 10)}`,
    name: str(p.name).trim().slice(0, 60), stopId: ids.has(str(p.stopId)) ? str(p.stopId) : '', answer: str(p.answer).trim().slice(0, 60),
    ...(Object.keys(teamAnswers).length ? { teamAnswers } : {}), ...(playedBy.length ? { playedBy } : {}), seed: str(p.seed).trim().slice(0, 40) || Math.random().toString(36).slice(2, 10),
    ...(p.cutBy === 'print' || p.cutBy === 'printThenCut' || p.cutBy === 'hand' ? { cutBy: p.cutBy } : {}),
    ...(() => {
      // The card chosen for each part: a weight (gsm), a thickness (mm) and what it is, any of them.
      const materials = Object.fromEntries(Object.entries(obj(p.materials)).filter(([k]) => /^[a-z]{1,20}$/.test(k)).map(([k, v]) => {
        const m = obj(v);
        const gsm = Math.round(num(m.gsm, 0));
        const mm = Math.round(num(m.mm, 0) * 100) / 100;
        const note = str(m.note).trim().slice(0, 80);
        return [k, { ...(gsm >= MATERIAL_LIMITS.minGsm && gsm <= MATERIAL_LIMITS.maxGsm ? { gsm } : {}), ...(mm > 0 && mm <= MATERIAL_LIMITS.maxMm ? { mm } : {}), ...(note ? { note } : {}) }];
      }).filter(([, m]) => Object.keys(m).length));
      return Object.keys(materials).length ? { materials } : {};
    })(),
    ...(/^lib_[A-Za-z0-9_-]{1,60}$/.test(str(p.libraryId)) ? { libraryId: str(p.libraryId), ...(str(p.libraryAt).trim() ? { libraryAt: str(p.libraryAt).trim().slice(0, 40) } : {}) } : {}),
  };
  if (p.kind === 'gridMask') return {
    ...base, kind: 'gridMask', name: base.name || 'Letter grid',
    rows: clamp(p.rows, PUZZLE_LIMITS.minCells, PUZZLE_LIMITS.maxCells, 6), cols: clamp(p.cols, PUZZLE_LIMITS.minCells, PUZZLE_LIMITS.maxCells, 6),
    sizeMm: clamp(p.sizeMm, PUZZLE_LIMITS.minMm, PUZZLE_LIMITS.maxMm, 100),
    ...(p.hideOrientation === true ? { hideOrientation: true } : {}),
    ...(p.shareGrids === true ? (() => {
      const decoys = str(p.decoys).trim().slice(0, 300);
      const riddles = Object.fromEntries(Object.entries(obj(p.riddles)).filter(([k, v]) => (setIds.has(k) || /^kit-[1-6]$/.test(k) || k === '') && typeof v === 'string' && v.trim()).map(([k, v]) => [k, (v as string).trim().slice(0, 120)]));
      return { shareGrids: true, ...(p.kits !== undefined ? { kits: clamp(p.kits, 2, 6, 4) } : {}), ...(decoys ? { decoys } : {}), ...(Object.keys(riddles).length ? { riddles } : {}) };
    })() : {}),
  };
  if (p.kind === 'jigsaw') {
    const picture = cleanPicture(p.picture);
    return {
      ...base, kind: 'jigsaw', name: base.name || 'Jigsaw', ...(picture ? { picture } : {}),
      rows: clamp(p.rows, JIGSAW_LIMITS.minPieces, JIGSAW_LIMITS.maxPieces, 4), cols: clamp(p.cols, JIGSAW_LIMITS.minPieces, JIGSAW_LIMITS.maxPieces, 5),
      widthMm: clamp(p.widthMm, JIGSAW_LIMITS.minMm, JIGSAW_LIMITS.maxMm, 160), heightMm: clamp(p.heightMm, JIGSAW_LIMITS.minMm, JIGSAW_LIMITS.maxMm, 120),
      answerOnPicture: p.answerOnPicture !== false, guideLines: p.guideLines === true,
    };
  }
  if (p.kind === 'parcel') {
    const decoys = str(p.decoys).toUpperCase().replace(/[^A-Z ,]+/g, ' ').trim().slice(0, 200);
    return { ...base, kind: 'parcel', name: base.name || 'Folded parcel', ...(decoys ? { decoys } : {}), ...(p.cutWrappers === true ? { cutWrappers: true } : {}) };
  }
  if (p.kind === 'cipherWheel') {
    const clue = str(p.clue).trim().slice(0, 60);
    return { ...base, kind: 'cipherWheel', name: base.name || 'Cipher wheel', sizeMm: clamp(p.sizeMm, WHEEL_LIMITS.minMm, WHEEL_LIMITS.maxMm, 140), ...(clue ? { clue } : {}) };
  }
  if (p.kind === 'tangram') {
    const picture = cleanPicture(p.picture);
    return {
      ...base, kind: 'tangram', name: base.name || 'QR tangram', face: p.face === 'picture' ? 'picture' : 'qr', ...(picture ? { picture } : {}),
      sizeMm: clamp(p.sizeMm, TANGRAM_LIMITS.minMm, TANGRAM_LIMITS.maxMm, 120), answerOnPicture: p.answerOnPicture !== false, guideLines: p.guideLines === true,
    };
  }
  if (p.kind === 'scytale') {
    const object = str(p.object).trim().slice(0, 60) || 'a pencil';
    const strip = p.stripMm === undefined ? undefined : Math.min(SCYTALE_LIMITS.maxStrip, Math.max(SCYTALE_LIMITS.minStrip, num(p.stripMm, 10)));
    return {
      ...base, kind: 'scytale', name: base.name || 'Scytale', object,
      diameterMm: Math.round(Math.min(SCYTALE_LIMITS.maxDiameter, Math.max(SCYTALE_LIMITS.minDiameter, num(p.diameterMm, 8))) * 10) / 10,
      ...(strip !== undefined ? { stripMm: strip } : {}),
    };
  }
  if (p.kind === 'acrostic') {
    // Each version's words and clues: the default's ('') and the hunt's Builder teams'.
    const words = Object.fromEntries(Object.entries(obj(p.words)).filter(([k, v]) => (k === '' || setIds.has(k)) && typeof v === 'string' && v.trim()).map(([k, v]) => [k, (v as string).replace(/\r/g, '').trim().slice(0, 2000)]));
    const decoys = str(p.decoys).trim().slice(0, 200);
    return { ...base, kind: 'acrostic', name: base.name || 'Acrostic', ...(Object.keys(words).length ? { words } : {}), ...(decoys ? { decoys } : {}) };
  }
  if (p.kind === 'sliceform') {
    const L = SLICEFORM_LIMITS;
    return {
      ...base, kind: 'sliceform', name: base.name || 'Sliceform',
      widthMm: Math.round(clamp(p.widthMm, L.minMm, L.maxMm, 160)), strips: Math.round(clamp(p.strips, L.minStrips, L.maxStrips, 6)),
      cardMm: Math.round(Math.min(L.maxCard, Math.max(L.minCard, num(p.cardMm, 0.4))) * 100) / 100, ...(p.marked === true ? { marked: true } : {}),
    };
  }
  return null;
}

export function parseHuntFile(text: string, base: Hunt): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That file isn’t valid JSON. Export a hunt from the Builder to see the format.' };
  }
  const root = obj(data);
  if (root.format !== undefined && root.format !== FORMAT) return { ok: false, error: `Not a hunt file (format “${String(root.format)}”).` };
  if (num(root.version, 1) > FORMAT_VERSION) return { ok: false, error: `This file is from a newer version (v${root.version}) of the app.` };
  // Pictures carried in the file stand in for the addresses they were exported from.
  const media: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(root.media))) if (MEDIA_REF.test(k) && typeof v === 'string' && (cleanPicture(v) || INLINE_PDF.test(v))) media[k] = v;
  if (Object.keys(media).length) {
    root.hunt = inlineMedia(root.hunt, media);
    root.setup = inlineMedia(root.setup, media);
  }
  const h = obj(root.hunt ?? root); // also accept a bare hunt object
  if (!Array.isArray(h.stops) || h.stops.length === 0) return { ok: false, error: 'No checkpoints found in the file.' };

  const warnings: string[] = [];
  const warn = (w: string) => warnings.push(w);
  const TIME = /^\d{1,2}:\d{2}$/;
  const when = (v: unknown, where: string) => {
    if (typeof v !== 'string' || !v) return undefined;
    if (!Number.isFinite(new Date(v).getTime())) { warn(`${where}: date “${v}” not understood, ignored`); return undefined; }
    return v.slice(0, 16);
  };
  const phases: Phase[] = (Array.isArray(h.phases) ? (h.phases as unknown[]) : []).map((raw, i) => {
    const p = obj(raw);
    const where = `Phase ${i + 1}`;
    const daily = (Array.isArray(p.daily) ? p.daily : []).map(obj).filter((w: Record<string, any>) => {
      const ok = TIME.test(str(w.from)) && TIME.test(str(w.to));
      if (!ok) warn(`${where}: a daily window isn’t HH:MM–HH:MM, dropped`);
      return ok;
    }).map((w: Record<string, any>) => ({ from: str(w.from), to: str(w.to) }));
    return {
      id: str(p.id) || `ph_imp${i}`,
      name: str(p.name, `Phase ${i + 1}`),
      ...(when(p.start, where) ? { start: when(p.start, where) } : {}),
      ...(when(p.end, where) ? { end: when(p.end, where) } : {}),
      ...(daily.length ? { daily } : {}),
      beforeMsg: str(p.beforeMsg),
      betweenMsg: str(p.betweenMsg),
      afterMsg: str(p.afterMsg),
    };
  });
  const phaseIds = new Set(phases.map((p) => p.id));
  const ids = new Set<string>();
  const codes = new Set<string>();
  const stops: Stop[] = [];
  for (const [i, raw] of (h.stops as unknown[]).entries()) {
    const s = obj(raw);
    const where = `Checkpoint ${i + 1}`;
    const name = str(s.name).trim();
    const code = str(s.code).trim().toUpperCase();
    if (!name || !code) return { ok: false, error: `${where} needs a name and a code.` };
    if (codes.has(code)) return { ok: false, error: `${where}: code ${code} is used twice. Each checkpoint needs its own code.` };
    codes.add(code);
    let id = str(s.id).trim() || code.toLowerCase();
    while (ids.has(id)) id = `${id}-${i + 1}`;
    ids.add(id);
    const type = TYPES.includes(s.type) ? (s.type as StopType) : 'QR';
    if (s.type !== type) warn(`${where}: type “${String(s.type)}” not recognised, set to QR`);
    const hints = Array.isArray(s.hints) ? s.hints.map((x: unknown) => str(x)) : [];
    const hc = obj(s.hotCold);
    const ans = s.answer ? obj(s.answer) : null;
    const map = obj(s.map);
    stops.push({
      id,
      name,
      location: str(s.location),
      zone: str(s.zone, '').trim().slice(0, 60),
      type,
      clue: str(s.clue),
      code,
      ...(ans && (str(ans.value) || ans.match === 'any') ? { answer: { value: ans.match === 'any' ? '' : str(ans.value), match: cleanMatch(ans.match), prompt: str(ans.prompt, 'What did you find?') } } : {}),
      ...(str(s.instruction) ? { instruction: str(s.instruction) } : {}),
      ...(s.gmCheck === true ? { gmCheck: true } : {}),
      ...(Number.isInteger(s.digit) && s.digit >= 0 && s.digit <= 9 ? { digit: s.digit } : {}),
      ...(typeof s.letter === 'string' && /^[A-Za-z]$/.test(s.letter) ? { letter: s.letter.toUpperCase() } : {}),
      ...(type === 'Lockbox' && s.opensWith === 'word' ? { opensWith: 'word' as const } : {}),
      ...(type === 'Lockbox' && s.lock && isLockKind(s.lock.kind) ? { lock: {
        kind: s.lock.kind,
        finish: ['code', 'word', 'host'].includes(s.lock.finish) ? s.lock.finish : 'code',
        ...(Number.isInteger(s.lock.wheels) && s.lock.wheels >= WHEELS.min && s.lock.wheels <= maxWheels(s.opensWith === 'word') ? { wheels: s.lock.wheels } : {}),
        ...(typeof s.lock.second?.code === 'string' && /^[\d-]{1,17}$/.test(s.lock.second.code) ? { second: { code: s.lock.second.code } } : {}),
      } } : {}),
      hints: [hints[0] ?? '', hints[1] ?? '', hints[2] ?? ''],
      ...(typeof s.phaseId === 'string' && phaseIds.has(s.phaseId) ? { phaseId: s.phaseId } : {}),
      ...(s.challenge ? { challenge: cleanChallenge(s.challenge, warn, where) } : {}),
      ...(type === 'Photo' && s.photo ? { photo: cleanPhoto(s.photo, warn, where) } : {}),
      ...(type === 'Sight' && s.sight ? { sight: cleanSight(s.sight) } : {}),
      findMe: str(s.findMe),
      ...(cleanPicture(s.spotPhoto) ? { spotPhoto: cleanPicture(s.spotPhoto) } : {}),
      backupSpot: str(s.backupSpot),
      estMin: num(s.estMin, 5),
      hotCold: {
        enabled: !!hc.enabled,
        unlockMin: Math.max(0, num(hc.unlockMin, 0.5)),
        radiusM: num(hc.radiusM, 30),
      },
      ...(() => {
        // The stop's location; older files kept it as the hot-or-cold target.
        const g = obj(s.gps);
        if (typeof g.lat === 'number' && typeof g.lng === 'number' && Math.abs(g.lat) <= 90 && Math.abs(g.lng) <= 180) {
          return { gps: { lat: g.lat, lng: g.lng, by: ['walk', 'setup', 'manual', 'estimate', 'map', 'photo'].includes(g.by) ? g.by : 'manual', ...(typeof g.acc === 'number' ? { acc: g.acc } : {}), ...(typeof g.at === 'number' ? { at: g.at } : {}) } };
        }
        if (typeof hc.lat === 'number' && typeof hc.lng === 'number') return { gps: { lat: hc.lat, lng: hc.lng, by: 'manual' as const } };
        return {};
      })(),
      map: { x: num(map.x, 50), y: num(map.y, 35), ...(map.unplaced === true ? { unplaced: true as const } : {}), ...(typeof map.floor === 'string' && /^[\w-]{1,40}$/.test(map.floor) ? { floor: map.floor } : {}) },
      ...(str(s.puzzleId).trim() ? { puzzleId: str(s.puzzleId).trim().slice(0, 64) } : {}),
      ...(str(s.cardText).trim() ? { cardText: str(s.cardText).trim().slice(0, 160) } : {}),
      notes: Array.isArray(s.notes) ? s.notes.map((x: unknown) => str(x)).filter(Boolean) : [],
    });
    if (stops[stops.length - 1].challenge === undefined) delete stops[stops.length - 1].challenge;
    if (hints.length < 3) warn(`${where}: fewer than 3 hints`);
    if (s.phaseId && !phaseIds.has(s.phaseId)) warn(`${where}: phase “${String(s.phaseId)}” isn’t in the file, so the checkpoint is always active`);
  }
  if (h.features?.cryptex !== false && stops[stops.length - 1].type !== 'Lockbox') warn('The last checkpoint isn’t a Lockbox, so the finale works as an ordinary checkpoint');

  const rawSets = Array.isArray(h.clueSets) ? h.clueSets : [];
  if (rawSets.length > 6) return { ok: false, error: 'A hunt can have at most six Builder teams.' };
  const setIds = new Set<string>();
  const clueSets: ClueSet[] = [];
  for (const [i, raw] of rawSets.entries()) {
    const set = obj(raw);
    const id = str(set.id).trim();
    const name = str(set.name).trim();
    // Older files gave each set a join code: join codes belong to the Games Master's live teams now, so it's dropped.
    if (!id || setIds.has(id)) return { ok: false, error: `Builder team ${i + 1} needs a unique id.` };
    setIds.add(id);
    const overrides: ClueSet['overrides'] = {};
    for (const [stopId, value] of Object.entries(obj(set.overrides))) {
      const stop = stops.find((s) => s.id === stopId);
      if (!stop) continue;
      const override = obj(value);
      const answer = obj(override.answer);
      const clue = str(override.clue);
      const where = `${name || `Builder team ${i + 1}`} · ${stop.name}`;
      const challenge = override.challenge && stop.challenge ? cleanChallenge(override.challenge, warn, where) : undefined;
      const photo = override.photo && stop.type === 'Photo' ? cleanPhoto(override.photo, warn, where) : undefined;
      const sight = override.sight && stop.type === 'Sight' ? cleanSight(override.sight) : undefined;
      const puzzleId = str(override.puzzleId).trim().slice(0, 64);
      const cardText = str(override.cardText).trim().slice(0, 160);
      const own = Array.isArray(override.hints) ? [0, 1, 2].map((k) => str(override.hints[k]).trim()) : [];
      const hints = own.some(Boolean) ? own : undefined;
      if (clue || override.answer || challenge || photo || sight || puzzleId || cardText || hints) overrides[stopId] = {
        ...(puzzleId ? { puzzleId } : {}),
        ...(cardText ? { cardText } : {}),
        ...(clue ? { clue } : {}),
        ...(hints ? { hints } : {}),
        ...(override.answer ? { answer: { value: answer.match === 'any' ? '' : str(answer.value), prompt: str(answer.prompt, stop.answer?.prompt ?? 'What did you find?'), match: cleanMatch(answer.match) } } : {}),
        ...(challenge ? { challenge } : {}),
        ...(photo ? { photo } : {}),
        ...(sight ? { sight } : {}),
      };
    }
    const symbol = str(set.symbol).trim();
    const logo = cleanPicture(set.logo);
    clueSets.push({ id, name, overrides, ...(symbol && [...symbol].length <= 8 ? { symbol } : {}), ...(logo ? { logo } : {}) });
  }

  const joinCodes = (Array.isArray(h.joinCodes) ? h.joinCodes : []).map(obj).flatMap((c: Record<string, unknown>) => {
    const code = str(c.code).trim().toUpperCase().slice(0, 40);
    const label = str(c.label).trim().slice(0, 60);
    const clueSetId = str(c.clueSetId).trim().slice(0, 64);
    return code ? [{ code, label, ...(clueSetId ? { clueSetId } : {}) }] : [];
  }).slice(0, 60);

  const sc = obj(h.scoring);
  const costs = Array.isArray(sc.hintCosts) ? sc.hintCosts : [];
  const hunt: Hunt = {
    title: str(h.title, base.title),
    couple: str(h.couple, base.couple),
    date: str(h.date, base.date),
    venue: str(h.venue, base.venue),
    starterKey: str(h.starterKey, base.starterKey).toUpperCase(),
    windowStart: str(h.windowStart, base.windowStart),
    windowEnd: str(h.windowEnd, base.windowEnd),
    hideTopAfter: str(h.hideTopAfter, base.hideTopAfter),
    prize: str(h.prize, base.prize),
    ...(h.hotColdView === 'radar' ? { hotColdView: 'radar' as const } : {}),
    ...(num(h.timeLimitMin, 0) > 0 ? { timeLimitMin: Math.round(Math.min(num(h.timeLimitMin, 0), 24 * 60)) } : {}),
    scoring: {
      solvePts: num(sc.solvePts, base.scoring.solvePts),
      hintCosts: [0, 1, 2].map((i) => num(costs[i], base.scoring.hintCosts[i])) as [number, number, number],
      wrongPenalty: num(sc.wrongPenalty, base.scoring.wrongPenalty),
      flagAfterMin: num(sc.flagAfterMin, base.scoring.flagAfterMin),
      pingShowSec: num(sc.pingShowSec, base.scoring.pingShowSec),
      pingCooldownSec: num(sc.pingCooldownSec, base.scoring.pingCooldownSec),
    },
    ...(phases.length ? { phases } : {}),
    ...(clueSets.length ? { clueSets } : {}),
    ...(joinCodes.length ? { joinCodes } : {}),
    ...(() => {
      const m = obj(h.mysteryWord);
      const word = str(m.word).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 20);
      const title = str(m.title).trim().slice(0, 60);
      return h.mysteryWord && ids.has(str(m.stopId)) ? { mysteryWord: { word, stopId: str(m.stopId), ...(title ? { title } : {}) } } : {};
    })(),
    ...(Array.isArray(h.puzzles) ? (() => {
      const setIds = new Set(clueSets.map((s) => s.id));
      const puzzles = h.puzzles.flatMap((p: unknown) => { const x = cleanPuzzle(p, ids, setIds); return x ? [x] : []; }).slice(0, 30);
      return puzzles.length ? { puzzles } : {};
    })() : {}),
    ...(cleanPicture(h.sitePlan, true) ? { sitePlan: cleanPicture(h.sitePlan, true) } : {}),
    ...(h.sitePlanFit === 'fill' || h.sitePlanFit === 'fit' ? { sitePlanFit: h.sitePlanFit } : {}),
    ...(h.venueMap === 'gps' || h.venueMap === 'plan' || h.venueMap === 'both' ? { venueMap: h.venueMap } : {}),
    ...(typeof h.sitePlanName === 'string' && h.sitePlanName.trim() ? { sitePlanName: h.sitePlanName.trim().slice(0, 40) } : {}),
    ...(cleanRooms(h.planRooms) ? { planRooms: cleanRooms(h.planRooms) } : {}),
    ...(cleanAnchors(h.planGeo) ? { planGeo: cleanAnchors(h.planGeo) } : {}),
    ...(cleanFloors(h.moreFloors) ? { moreFloors: cleanFloors(h.moreFloors) } : {}),
    ...(h.playerPlan === true ? { playerPlan: true } : {}),
    ...(h.trackTeams === true ? { trackTeams: true } : {}),
    ...(h.playerTheme === 'outdoor' || h.playerTheme === 'indoor' || h.playerTheme === 'auto' ? { playerTheme: h.playerTheme } : {}),
    ...(Array.isArray(h.quickMessages) ? { quickMessages: cleanQuickMessages(h.quickMessages, warn) } : {}),
    ...(Array.isArray(h.printables) ? { printables: h.printables.map(obj).flatMap((file: Record<string, unknown>) => {
      const label = str(file.label).trim().slice(0, 80);
      const path = str(file.path).trim();
      const description = str(file.description).trim().slice(0, 240);
      const group = str(file.group).trim().slice(0, 80);
      const teamPack = str(file.teamPack).trim().slice(0, 60);
      const checkpointId = str(file.checkpointId).trim();
      const pages = cleanPrintPages(file.pages);
      // A file of this hunt's own (uploaded, or carried in the file) prints in one of the packs.
      const own = MEDIA_REF.test(path) || (INLINE_PDF.test(path) && path.length < MAX_INLINE_PDF) || !!cleanPicture(path);
      const bundled = /^\/printables\/[a-z0-9/_-]+\.(svg|pdf)$/i.test(path);
      if (!label || !(bundled || (own && !/^https:/.test(path)))) return [];
      const fileName = str(file.fileName).trim().replace(/[^\w .()-]/g, '').slice(0, 100);
      return [{ label, path, ...(description ? { description } : {}), ...(group ? { group } : {}), ...(file.teamPack !== undefined ? { teamPack } : {}), ...(file.checkpointId !== undefined ? { checkpointId: ids.has(checkpointId) ? checkpointId : '' } : {}), ...(file.hidden === true ? { hidden: true } : {}),
        ...(own && fileName ? { fileName } : {}),
        ...(own && pages.length ? { pages, pack: (['player', 'crew', 'organiser'] as const).find((k) => k === file.pack) ?? 'organiser', ...(file.perTeam === true ? { perTeam: true } : {}) } : {}) }];
    }).slice(0, 30) } : {}),
    ...(h.features && typeof h.features === 'object' ? { features: { ...cleanFeatures(h.features), ...(clueSets.length || joinCodes.length ? { teams: true } : {}) } } : {}),
    ...(obj(h.routes).rotate === true ? { routes: { rotate: true, ...(obj(h.routes).fixedFirst === true ? { fixedFirst: true } : {}), ...(obj(h.routes).alternate === true ? { alternate: true } : {}) } } : {}),
    stops,
  };

  let setup: SetupItem[] | undefined;
  if (Array.isArray(root.setup)) {
    setup = (root.setup as unknown[]).map((raw, i) => {
      const it = obj(raw);
      const stopId = typeof it.stopId === 'string' && ids.has(it.stopId) ? it.stopId : null;
      if (it.stopId && !stopId) warn(`Setup item ${i + 1} points at a checkpoint that isn’t in the file`);
      const g = obj(it.gps);
      return {
        id: str(it.id) || `si_imp${i}`,
        item: str(it.item, 'Item'),
        code: str(it.code),
        stopId,
        spot: str(it.spot),
        route: str(it.route, 'Main route'),
        status: ['Not placed', 'Placed', 'Verified', 'Problem'].includes(it.status) ? it.status : 'Not placed',
        ...(str(it.problem) ? { problem: str(it.problem) } : {}),
        ...(typeof g.lat === 'number' && typeof g.lng === 'number' ? { gps: { lat: g.lat, lng: g.lng, acc: num(g.acc, 50), ...(typeof g.at === 'number' ? { at: g.at } : {}) } } : {}),
        ...(it.gpsSkipped ? { gpsSkipped: true } : {}),
        ...(typeof obj(it.signal).at === 'number' ? { signal: { ms: typeof obj(it.signal).ms === 'number' ? obj(it.signal).ms : null, at: obj(it.signal).at } } : {}),
        ...(cleanPicture(it.photo) ? { photo: cleanPicture(it.photo) } : {}),
        ...(typeof it.placedAt === 'number' ? { placedAt: it.placedAt } : {}),
        ...(['confirmed', 'set', 'updated', 'mismatch'].includes(obj(it.gpsCheck).outcome) ? { gpsCheck: { outcome: obj(it.gpsCheck).outcome, ...(typeof obj(it.gpsCheck).distM === 'number' ? { distM: obj(it.gpsCheck).distM } : {}) } } : {}),
      };
    });
  }
  const kit: KitItem[] | undefined = Array.isArray(root.kit)
    ? (root.kit as unknown[]).map((raw, i) => {
        const k = obj(raw);
        return { id: str(k.id) || `k_imp${i}`, name: str(k.name, 'Item'), qty: num(k.qty, 1), packed: !!k.packed };
      })
    : undefined;

  // Live data from an older export is left behind.
  if (Array.isArray(root.teams) && root.teams.length) warn(`The file’s ${root.teams.length} team${root.teams.length === 1 ? ' was' : 's were'} left out: teams are set up per event in Games Master → Teams`);
  if (Array.isArray(root.scheduled) && root.scheduled.length) warn('Scheduled announcements in the file were left out: schedule them for this event in the Games Master');
  if (Object.keys(obj(root.media)).length > Object.keys(media).length) warn('Some pictures in the file couldn’t be read and were left out');
  // Only for a file: hunts the Builder saves to its own server refer to that server's pictures.
  const left = root.format === FORMAT ? mediaRefs({ hunt, setup }).length : 0;
  if (left) warn(`${left} picture${left === 1 ? ' is' : 's are'} only a link to another server and may not show here; upload ${left === 1 ? 'it' : 'them'} again`);

  liftPuzzleTeams(hunt); // older files kept who plays each puzzle, and its answers, on the puzzle
  tidyPuzzleChoices(hunt);
  return { ok: true, hunt, setup: setup && plannedSetup(setup), kit: kit && plannedKit(kit), warnings };
}

/** An uploaded printable's pages: pictures, each with its printed size in mm (up to 40 pages, 5–600 mm a side). */
function cleanPrintPages(v: unknown): PrintPage[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 40).flatMap((raw) => {
    const p = obj(raw);
    const src = cleanPicture(p.src);
    const mm = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.round(Math.max(5, Math.min(600, x)) * 10) / 10 : 0);
    const w = mm(p.w); const h = mm(p.h);
    return src && !/^https:/.test(src) && w && h ? [{ src, w, h }] : [];
  });
}

/** Room names on a plan: up to 40, each a short name at a point in the plan's 100 × 70 space. */
function cleanRooms(v: unknown): PlanRoom[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.flatMap((r) => {
    const o = r && typeof r === 'object' ? r as Record<string, unknown> : {};
    const name = typeof o.name === 'string' ? o.name.trim().slice(0, 40) : '';
    return name && Number.isFinite(o.x) && Number.isFinite(o.y) ? [{ name, x: Math.max(0, Math.min(100, o.x as number)), y: Math.max(0, Math.min(1000, o.y as number)) }] : [];
  }).slice(0, 40);
  return out.length ? out : undefined;
}

/** More plan pictures (floors): up to 8. */
function cleanFloors(v: unknown): PlanFloor[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const seen = new Set<string>();
  const out = v.flatMap((f): PlanFloor[] => {
    const o = f && typeof f === 'object' ? f as Record<string, unknown> : {};
    const id = typeof o.id === 'string' && /^[\w-]{1,40}$/.test(o.id) ? o.id : '';
    if (!id || seen.has(id)) return [];
    seen.add(id);
    const plan = cleanPicture(o.plan, true);
    const rooms = cleanRooms(o.rooms);
    const geo = cleanAnchors(o.geo);
    return [{ id, name: typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 40) : 'Floor', ...(plan ? { plan } : {}), ...(o.fit === 'fill' || o.fit === 'fit' ? { fit: o.fit } : {}), ...(rooms ? { rooms } : {}), ...(geo ? { geo } : {}) }];
  }).slice(0, 8);
  return out.length ? out : undefined;
}

/** Plan-to-map anchors: up to 8 pairs of a plan point and a place. */
function cleanAnchors(v: unknown): GeoAnchor[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.flatMap((p) => {
    const o = p && typeof p === 'object' ? p as Record<string, unknown> : {};
    const [x, y, lat, lng] = [o.x, o.y, o.lat, o.lng];
    return typeof x === 'number' && typeof y === 'number' && typeof lat === 'number' && typeof lng === 'number' && [x, y, lat, lng].every(Number.isFinite) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
      ? [{ x, y, lat, lng }] : [];
  }).slice(0, 8);
  return out.length ? out : undefined;
}
