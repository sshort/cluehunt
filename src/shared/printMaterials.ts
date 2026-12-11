import type { PrintableFile } from './types';

export type MaterialTip = { item: string; advice: string };

/**
 * What to print or cut each kind of file on, keyed by its `kind`: the Christmas kit's two bundled sets
 * (printableCatalog's BUNDLED_KIND) and each made puzzle (puzzles' KIND_NAMES).
 */
const MATERIALS: Record<string, { tips: MaterialTip[]; cut?: boolean; score?: boolean }> = {
  'Carol masks': { cut: true, tips: [
    { item: 'Carol masks', advice: 'Dark, opaque matte cardstock, about 216 gsm (80 lb), so other grid letters stay hidden.' },
    { item: 'Letter grids and team cards', advice: 'White matte 160–220 gsm cardstock for clear printing and a flat surface.' },
  ] },
  'Folded present': { cut: true, score: true, tips: [
    { item: 'Parcel net', advice: 'Smooth, uncoated 216 gsm cardstock. Score the fold lines before folding.' },
    { item: 'Parcel inserts', advice: 'Opaque white matte 120–160 gsm paper or card per face. Join with thin double-sided adhesive and check that hidden letters cannot show through.' },
  ] },
  'Letter grid & mask': { cut: true, tips: [
    { item: 'Masks', advice: 'Dark, opaque matte cardstock, about 216 gsm (80 lb), so letters outside the windows stay hidden.' },
    { item: 'Letter grids and team cards', advice: 'White matte 160–220 gsm cardstock for clear printing and a flat surface.' },
  ] },
  Sliceform: { cut: true, tips: [
    { item: 'Sliceform strips and rails', advice: 'Black, opaque card at the thickness set on the puzzle (about 300 gsm). The slots are cut to fit it, so test-fit two pieces first. A torch casts the shadow.' },
  ] },
  Jigsaw: { tips: [
    { item: 'Jigsaw picture', advice: 'Photo paper or 200–300 gsm matte card. For sturdier pieces, glue the print to thin card or chipboard before cutting it up.' },
  ] },
  'QR tangram': { tips: [
    { item: 'Tangram', advice: 'White matte 220–300 gsm card: stiff enough to lie flat, and matte so a QR code scans without glare.' },
  ] },
  'Cipher wheel': { tips: [
    { item: 'Cipher wheel', advice: 'White 200–250 gsm card for the discs and message card, and one paper fastener (brad) per wheel.' },
  ] },
  Scytale: { tips: [
    { item: 'Scytale strip', advice: 'Plain 80–90 gsm paper, which winds tightly edge to edge. Clear tape to join pieces, and the rod to wind it round.' },
  ] },
};

/** The materials advice for the files listed, in the order their kinds first appear. */
export function materialsFor(files: PrintableFile[]): { tips: MaterialTip[]; cut: boolean; score: boolean } {
  const kinds = [...new Set(files.map((file) => file.kind ?? ''))].filter((kind) => MATERIALS[kind]);
  return {
    tips: kinds.flatMap((kind) => MATERIALS[kind].tips),
    cut: kinds.some((kind) => MATERIALS[kind].cut),
    score: kinds.some((kind) => MATERIALS[kind].score),
  };
}
