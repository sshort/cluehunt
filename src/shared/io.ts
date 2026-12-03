// Builder import / export. A hunt file is JSON: the draft hunt (stops, clues,
// challenges, scoring) plus, optionally, the setup plan and kit list. Imports
// are checked and filled with defaults so a hand-edited file can't break play.
import { CHALLENGE_KINDS, DIAL_NUMBERS, cleanCipherWord } from './challenges';
import { ALL_ON } from './features';
import { GPS_SOURCE, stopGps } from './engine';
import type { Challenge, Hunt, KitItem, Phase, PhotoRef, PhotoStop, QuickMessage, SetupItem, Stop, StopType } from './types';

export const FORMAT = 'cluehunt.hunt';
export const FORMAT_VERSION = 1;

export interface HuntFile {
  format: typeof FORMAT;
  version: number;
  exportedAt: string;
  hunt: Hunt;
  setup?: SetupItem[];
  kit?: KitItem[];
}

export function exportHunt(hunt: Hunt, setup?: SetupItem[], kit?: KitItem[]): string {
  const file: HuntFile = {
    format: FORMAT,
    version: FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    hunt,
    // Photos are big data URLs; GPS, status and spots travel, photos don't.
    ...(setup ? { setup: setup.map(({ photo: _photo, ...rest }) => rest) } : {}),
    ...(kit ? { kit } : {}),
  };
  return JSON.stringify(file, null, 2);
}

function csvCell(v: unknown): string {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** One row per stop, for a spreadsheet or a printed run sheet. */
export function stopsCsv(hunt: Hunt, tagUrl: (code: string) => string): string {
  const head = ['#', 'Name', 'Phase', 'Location', 'Zone', 'Type', 'Code', 'Link (QR / NFC)', 'Challenge', 'Clue', 'Answer', 'Digit', 'Hint 1', 'Hint 2', 'Hint 3', 'Find me', 'Backup spot', 'Est. min', 'Hot or cold', 'Lat', 'Lng', 'GPS set by'];
  const rows = hunt.stops.map((s, i) => [
    i + 1, s.name, hunt.phases?.find((p) => p.id === s.phaseId)?.name ?? '', s.location, s.zone, s.type, s.code, tagUrl(s.code), s.challenge ? `${s.challenge.kind}: ${s.challenge.title}` : '', s.clue, s.answer?.value ?? '', s.digit ?? '',
    ...s.hints, s.findMe, s.backupSpot, s.estMin, s.hotCold.enabled ? `on, ${s.hotCold.radiusM} m` : 'off', stopGps(s)?.lat ?? '', stopGps(s)?.lng ?? '', stopGps(s) ? GPS_SOURCE[stopGps(s)!.by] : '',
  ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export type ImportResult =
  | { ok: true; hunt: Hunt; setup?: SetupItem[]; kit?: KitItem[]; warnings: string[] }
  | { ok: false; error: string };

const TYPES: StopType[] = ['QR', 'NFC', 'QR + NFC', 'Live staff', 'Hidden cache', 'Lockbox', 'Photo'];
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

/** A photo fingerprint from a file: right lengths, finite numbers, or dropped. */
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
    ...(thumb.startsWith('data:image/') && thumb.length < 200_000 ? { thumb } : {}),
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
    ...(typeof c.word === 'string' && cleanCipherWord(c.word) ? { word: cleanCipherWord(c.word) } : {}),
    ...(typeof c.shift === 'number' && Number.isFinite(c.shift) ? { shift: Math.min(25, Math.max(1, Math.round(c.shift))) } : {}),
    ...(typeof c.showKey === 'boolean' ? { showKey: c.showKey } : {}),
    ...(c.tumblers !== undefined ? { tumblers: Math.min(5, Math.max(2, Math.round(num(c.tumblers, 3)))) } : {}),
    ...(Array.isArray(c.target) && c.target.length >= 2
      ? { target: c.target.slice(0, 5).map((v) => Math.min(DIAL_NUMBERS - 1, Math.max(0, Math.round(num(v, 0))))) }
      : {}),
    ...(typeof c.clicks === 'boolean' ? { clicks: c.clicks } : {}),
  };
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
  const h = obj(root.hunt ?? root); // also accept a bare hunt object
  if (!Array.isArray(h.stops) || h.stops.length === 0) return { ok: false, error: 'No stops found in the file.' };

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
    const where = `Stop ${i + 1}`;
    const name = str(s.name).trim();
    const code = str(s.code).trim().toUpperCase();
    if (!name || !code) return { ok: false, error: `${where} needs a name and a code.` };
    if (codes.has(code)) return { ok: false, error: `${where}: code ${code} is used twice. Each stop needs its own code.` };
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
      ...(ans && str(ans.value) ? { answer: { value: str(ans.value), match: ['exact', 'list', 'number'].includes(ans.match) ? ans.match : 'exact', prompt: str(ans.prompt, 'What did you find?') } } : {}),
      ...(str(s.instruction) ? { instruction: str(s.instruction) } : {}),
      ...(Number.isInteger(s.digit) && s.digit >= 0 && s.digit <= 9 ? { digit: s.digit } : {}),
      hints: [hints[0] ?? '', hints[1] ?? '', hints[2] ?? ''],
      ...(typeof s.phaseId === 'string' && phaseIds.has(s.phaseId) ? { phaseId: s.phaseId } : {}),
      ...(s.challenge ? { challenge: cleanChallenge(s.challenge, warn, where) } : {}),
      ...(type === 'Photo' && s.photo ? { photo: cleanPhoto(s.photo, warn, where) } : {}),
      findMe: str(s.findMe),
      backupSpot: str(s.backupSpot),
      estMin: num(s.estMin, 5),
      hotCold: {
        enabled: !!hc.enabled,
        unlockMin: num(hc.unlockMin, 4),
        radiusM: num(hc.radiusM, 30),
      },
      ...(() => {
        // The stop's location; older files kept it as the hot-or-cold target.
        const g = obj(s.gps);
        if (typeof g.lat === 'number' && typeof g.lng === 'number' && Math.abs(g.lat) <= 90 && Math.abs(g.lng) <= 180) {
          return { gps: { lat: g.lat, lng: g.lng, by: ['walk', 'setup', 'manual', 'estimate'].includes(g.by) ? g.by : 'manual', ...(typeof g.acc === 'number' ? { acc: g.acc } : {}), ...(typeof g.at === 'number' ? { at: g.at } : {}) } };
        }
        if (typeof hc.lat === 'number' && typeof hc.lng === 'number') return { gps: { lat: hc.lat, lng: hc.lng, by: 'manual' as const } };
        return {};
      })(),
      map: { x: num(map.x, 50), y: num(map.y, 35) },
      notes: Array.isArray(s.notes) ? s.notes.map((x: unknown) => str(x)).filter(Boolean) : [],
    });
    if (stops[stops.length - 1].challenge === undefined) delete stops[stops.length - 1].challenge;
    if (hints.length < 3) warn(`${where}: fewer than 3 hints`);
    if (s.phaseId && !phaseIds.has(s.phaseId)) warn(`${where}: phase “${String(s.phaseId)}” isn’t in the file, so the stop is always active`);
  }
  if (stops[stops.length - 1].type !== 'Lockbox') warn('The last stop isn’t a Lockbox, so the finale works as an ordinary stop');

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
    scoring: {
      solvePts: num(sc.solvePts, base.scoring.solvePts),
      hintCosts: [0, 1, 2].map((i) => num(costs[i], base.scoring.hintCosts[i])) as [number, number, number],
      wrongPenalty: num(sc.wrongPenalty, base.scoring.wrongPenalty),
      flagAfterMin: num(sc.flagAfterMin, base.scoring.flagAfterMin),
      pingShowSec: num(sc.pingShowSec, base.scoring.pingShowSec),
      pingCooldownSec: num(sc.pingCooldownSec, base.scoring.pingCooldownSec),
    },
    ...(phases.length ? { phases } : {}),
    ...(cleanPicture(h.sitePlan, true) ? { sitePlan: cleanPicture(h.sitePlan, true) } : {}),
    ...(Array.isArray(h.quickMessages) ? { quickMessages: cleanQuickMessages(h.quickMessages, warn) } : {}),
    ...(h.features && typeof h.features === 'object' ? { features: cleanFeatures(h.features) } : {}),
    stops,
  };

  let setup: SetupItem[] | undefined;
  if (Array.isArray(root.setup)) {
    setup = (root.setup as unknown[]).map((raw, i) => {
      const it = obj(raw);
      const stopId = typeof it.stopId === 'string' && ids.has(it.stopId) ? it.stopId : null;
      if (it.stopId && !stopId) warn(`Setup item ${i + 1} points at a stop that isn’t in the file`);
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

  return { ok: true, hunt, setup, kit, warnings };
}
