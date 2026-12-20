import type { PuzzleMaterial } from './puzzleKit';
import { sliceformGsmFromMm } from './puzzleSliceform';
import type { MadePuzzle } from './puzzles';
import type { PrintableFile } from './types';

export type MaterialTip = { item: string; advice: string };

/**
 * The parts of each kind of made puzzle that are printed or cut on their own card, with what we
 * suggest for each. An organiser can choose their own card for a part (the puzzle's `materials`).
 */
export const PUZZLE_PARTS: Record<MadePuzzle['kind'], { key: string; item: string; advice: string }[]> = {
  gridMask: [
    { key: 'mask', item: 'Masks', advice: 'Dark, opaque matte cardstock, about 216 gsm (80 lb), so letters outside the windows stay hidden.' },
    { key: 'grid', item: 'Letter grids and team cards', advice: 'White matte 160–220 gsm cardstock for clear printing and a flat surface.' },
  ],
  sliceform: [
    { key: 'pieces', item: 'Sliceform strips and rails', advice: 'Black, opaque card at the thickness given for it (about 300 gsm at 0.4 mm). The slots are cut to fit it, so test-fit two pieces first. A torch casts the shadow.' },
  ],
  jigsaw: [
    { key: 'picture', item: 'Jigsaw picture sticker', advice: 'Full-sheet printable matte sticker paper. Print the picture with its registration marks, then stick the whole sheet smoothly onto the backing card, with no bubbles.' },
    { key: 'backing', item: 'Jigsaw backing card', advice: 'Plain 250–300 gsm card the same size as the sticker sheet. For sturdier pieces, 1–1.5 mm chipboard with a Cricut Maker’s knife blade.' },
  ],
  tangram: [
    { key: 'pieces', item: 'Tangram', advice: 'White matte 220–300 gsm card: stiff enough to lie flat, and matte so a QR code scans without glare.' },
  ],
  cipherWheel: [
    { key: 'discs', item: 'Cipher wheel', advice: 'White 200–250 gsm card for the discs and message card, and one paper fastener (brad) per wheel.' },
  ],
  parcel: [
    { key: 'wrapper', item: 'Parcel wrapper', advice: 'Smooth, opaque 216 gsm cardstock: Christmas card patterned on one side, or plain matte card printed with a wrapping pattern. Cut it pattern side down so the pattern is outside. Score the fold lines before folding.' },
    { key: 'insert', item: 'Parcel insert cards', advice: 'Opaque white matte 120–160 gsm paper or card for each side. Join with thin double-sided adhesive and check that the letters can’t show through.' },
  ],
  acrostic: [
    { key: 'board', item: 'Acrostic board', advice: 'White matte 220–300 gsm card: stiff enough to hold the strips flat in their slits.' },
    { key: 'strips', item: 'Acrostic strips', advice: 'White 120–160 gsm paper or thin card: thin enough to tuck through a slit, stiff enough to lie flat.' },
  ],
  scytale: [
    { key: 'strip', item: 'Scytale strip', advice: 'Plain 80–90 gsm paper, which winds tightly edge to edge. Clear tape to join pieces, and the rod to wind it round.' },
  ],
};

/** A made puzzle's kind as Downloads names it (puzzles' KIND_NAMES). */
const KIND_OF: Record<string, MadePuzzle['kind']> = {
  'Letter grid & mask': 'gridMask', Sliceform: 'sliceform', Jigsaw: 'jigsaw', 'QR tangram': 'tangram', 'Cipher wheel': 'cipherWheel', Scytale: 'scytale', 'Folded parcel': 'parcel', Acrostic: 'acrostic',
};
const CUT_KINDS = new Set<MadePuzzle['kind']>(['gridMask', 'sliceform', 'parcel']);

/** Which part of its puzzle a generated file is, from its file name. */
export function partOfFile(kind: MadePuzzle['kind'], fileName = ''): string {
  if (kind === 'gridMask') return /-mask\.(svg|png)$/.test(fileName) ? 'mask' : 'grid';
  if (kind === 'jigsaw') return /-pieces\.(svg|png)$/.test(fileName) ? 'backing' : 'picture';
  if (kind === 'parcel') return /-(wrapper|pattern-[a-z-]+)\.(svg|png)$/.test(fileName) ? 'wrapper' : 'insert';
  if (kind === 'acrostic') return /-strips(-\d+)?(-cut)?\.(svg|png)$/.test(fileName) ? 'strips' : 'board';
  return PUZZLE_PARTS[kind][0].key;
}

/** What the hunt server keeps for a part's card (io.ts): a weight, or a thickness up to this. */
export const MATERIAL_LIMITS = { minGsm: 40, maxGsm: 2000, maxMm: 10 } as const;

/** "Black matte card, 350 gsm, 0.45 mm thick": an organiser's choice in words. Empty: none made. */
export function materialText(m: PuzzleMaterial | undefined): string {
  if (!m) return '';
  const size = [m.gsm ? `${m.gsm} gsm` : '', m.mm ? `${m.mm} mm thick` : ''].filter(Boolean).join(', ');
  const note = m.note?.trim() ?? '';
  const text = [note ? note[0].toUpperCase() + note.slice(1) : size ? 'Card' : '', size].filter(Boolean).join(', ');
  return text ? `${text}.` : '';
}

/** What to make one part of a puzzle from: the organiser's choice, else our suggestion (a sliceform's at its own thickness). */
export function partAdvice(p: MadePuzzle, part: { key: string; advice: string }): string {
  const own = materialText(p.materials?.[part.key]);
  if (p.kind === 'sliceform') {
    return own ? `${own} The slots are cut for card ${p.cardMm} mm thick${p.materials?.[part.key]?.gsm ? ' (worked out from its weight)' : ''}, so test-fit two pieces first.`
      : `Black, opaque card, ${p.cardMm} mm thick (about ${sliceformGsmFromMm(p.cardMm)} gsm): the slots are cut to fit it, so test-fit two pieces first. A torch casts the shadow.`;
  }
  return own || part.advice;
}

/** The Christmas kit's two bundled sets (printableCatalog's BUNDLED_KIND): no puzzle page, so fixed advice. */
const KIT: Record<string, { tips: MaterialTip[]; score?: boolean }> = {
  'Carol masks': { tips: [
    { item: 'Carol masks', advice: 'Dark, opaque matte cardstock, about 216 gsm (80 lb), so other grid letters stay hidden.' },
    { item: 'Letter grids and team cards', advice: 'White matte 160–220 gsm cardstock for clear printing and a flat surface.' },
  ] },
  'Folded present': { score: true, tips: [
    { item: 'Parcel wrapper', advice: 'Smooth, uncoated 216 gsm cardstock. Score the fold lines before folding.' },
    { item: 'Parcel insert cards', advice: 'Opaque white matte 120–160 gsm paper or card for each side. Join with thin double-sided adhesive and check that hidden letters cannot show through.' },
  ] },
};

/**
 * The materials advice for the files listed, in the order their kinds first appear. A made puzzle's
 * advice is its own (`puzzles`): when puzzles of one kind differ, each is named.
 */
export function materialsFor(files: PrintableFile[], puzzles: MadePuzzle[] = []): { tips: MaterialTip[]; cut: boolean; score: boolean } {
  const tips: MaterialTip[] = [];
  let cut = false;
  let score = false;
  for (const kind of [...new Set(files.map((file) => file.kind ?? ''))]) {
    const kit = KIT[kind];
    if (kit) { tips.push(...kit.tips); cut = true; score ||= !!kit.score; continue; }
    const made = KIND_OF[kind];
    if (!made) continue;
    cut ||= CUT_KINDS.has(made);
    const ids = [...new Set(files.filter((file) => file.kind === kind).map((file) => file.puzzleId))];
    const own = ids.map((id) => puzzles.find((p) => p.id === id)).filter((p): p is MadePuzzle => !!p);
    const each = own.map((p) => ({ name: p.name, tips: PUZZLE_PARTS[made].map((part) => ({ item: part.item, advice: partAdvice(p, part) })) }));
    if (!each.length) { tips.push(...PUZZLE_PARTS[made].map(({ item, advice }) => ({ item, advice }))); continue; }
    const same = each.every((e) => JSON.stringify(e.tips) === JSON.stringify(each[0].tips));
    tips.push(...(same ? each[0].tips : each.flatMap((e) => e.tips.map((t) => ({ item: `${e.name}: ${t.item}`, advice: t.advice })))));
  }
  return { tips, cut, score };
}
