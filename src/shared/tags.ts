// Checkpoint tags: the printed QR card and the NFC tag at a checkpoint. Both hold the same link,
// /g/<slug>/t/<CODE>, so what ties a card to its checkpoint is the checkpoint's code (in the published
// hunt), not its name or place in the list. Print → Tags prints and writes them, and records which
// link each was made with on the checkpoint's setup item, so a code changed since asks for a new one.
import { finaleIndex, normalizeCode } from './engine';
import { featuresOf } from './features';
import { tagPath } from './slug';
import type { Hunt, SetupItem, Stop } from './types';

export type TagKind = 'qr' | 'nfc';

export const TAG_ARRIVALS = [
  { kind: 'qr', label: 'QR code' },
  { kind: 'nfc', label: 'NFC tag' },
  { kind: 'cache', label: 'Hidden cache' },
  { kind: 'backup', label: 'Backup' },
] as const;
export type TagArrival = (typeof TAG_ARRIVALS)[number]['kind'];

/** The kinds of tag this hunt uses. */
export function tagKinds(hunt: Hunt): TagKind[] {
  const f = featuresOf(hunt);
  return [...(f.qr ? ['qr' as const] : []), ...(f.nfc ? ['nfc' as const] : [])];
}

/** Whether a checkpoint can have this kind of tag. None for a staff password, the finale, or one played from its clue. */
export function canTag(hunt: Hunt, stop: Stop, kind: TagKind): boolean {
  if (hunt.stops.indexOf(stop) === finaleIndex(hunt) || ['Clue', 'Mini-game', 'Live staff', 'Lockbox'].includes(stop.type)) return false;
  return kind === 'qr' || stop.type !== 'Hidden cache';
}

/** How players arrive, for picking checkpoints. Backup: they use the camera there, and the code only if it fails. */
export function tagArrivals(stop: Stop): TagArrival[] {
  if (stop.type === 'Hidden cache') return ['cache'];
  const out: TagArrival[] = [...(stop.type.includes('QR') ? ['qr' as const] : []), ...(stop.type.includes('NFC') ? ['nfc' as const] : [])];
  return out.length ? out : ['backup'];
}

/** Whether players use this kind of tag to arrive (so it starts ticked), rather than as a spare. */
export function needsTag(hunt: Hunt, stop: Stop, kind: TagKind): boolean {
  return canTag(hunt, stop, kind) && (stop.type.includes(kind === 'qr' ? 'QR' : 'NFC') || (kind === 'qr' && stop.type === 'Hidden cache'));
}

const tagLink = (slug: string, code: string) => tagPath(slug, normalizeCode(code));

/** The setup item that keeps a checkpoint's tag record (its first; made when the hunt is published). */
const itemFor = (setup: SetupItem[], stopId: string) => setup.find((i) => i.stopId === stopId);

/** A checkpoint's tag: when it was made, and whether its link is out of date. Undefined: not made. */
export function madeTag(setup: SetupItem[], slug: string, stop: Stop, kind: TagKind): { at: number; old: boolean } | undefined {
  const made = itemFor(setup, stop.id)?.tags?.[kind];
  return made && { at: made.at, old: made.link !== tagLink(slug, stop.code) };
}

/** Record (or, with no time, forget) that checkpoints' tags were made with the codes they have now. */
export function markTags(setup: SetupItem[], slug: string, stops: Stop[], kind: TagKind, at: number | undefined): void {
  for (const stop of stops) {
    const item = itemFor(setup, stop.id);
    if (!item) continue;
    const tags = { ...item.tags };
    if (at === undefined) delete tags[kind];
    else tags[kind] = { link: tagLink(slug, stop.code), at };
    if (Object.keys(tags).length) item.tags = tags;
    else delete item.tags;
  }
}

/** Checkpoints with a card or tag made before their code (or the hunt's link) changed. */
export function oldTags(hunt: Hunt, setup: SetupItem[], slug: string): Stop[] {
  return hunt.stops.filter((s) => (['qr', 'nfc'] as const).some((k) => canTag(hunt, s, k) && madeTag(setup, slug, s, k)?.old));
}

/** Checkpoints whose code isn't in the published hunt as theirs: scanning a tag wouldn't open them yet. */
export function unpublishedCodes(stops: Stop[], live: Hunt | undefined): Stop[] {
  return stops.filter((s) => {
    const was = live?.stops.find((x) => x.id === s.id);
    return !was || normalizeCode(was.code) !== normalizeCode(s.code);
  });
}

/** Another checkpoint with the same code, if any: a scan opens whichever comes first. */
export function sameCode(hunt: Hunt, stop: Stop): Stop | undefined {
  const code = normalizeCode(stop.code);
  return code ? hunt.stops.find((s) => s.id !== stop.id && normalizeCode(s.code) === code) : undefined;
}

/** The letter in the middle of a QR code until one is chosen: the first of the hunt's title, past "The". */
export function titleLetter(title: string): string {
  return (title.replace(/^\s*(the|an?)\s+/i, '').match(/[a-z0-9]/i)?.[0] ?? '').toUpperCase();
}
