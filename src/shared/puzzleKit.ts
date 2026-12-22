// What every puzzle to make shares: its common fields, variants, a repeatable random sequence, and
// small SVG helpers. Each kind's generator lives in its own file (puzzles.ts, puzzleJigsaw.ts,
// puzzleWheel.ts); this one imports none of them.
import type { ClueSet, PrintableFile } from './types';

/** The card or paper an organiser makes one part of a puzzle from, in place of the suggestion: a weight, a thickness, or both, and what it is. */
export interface PuzzleMaterial {
  gsm?: number;
  mm?: number;
  note?: string; // e.g. "black matte card"
}

export interface PuzzleBase {
  id: string;
  name: string;
  stopId: string; // the checkpoint it's played at
  /**
   * A sample word, to preview the puzzle before it's at a checkpoint (and in the Workshop). At a
   * checkpoint, each team's answer is the checkpoint's (its Version tab for a Builder team).
   */
  answer: string;
  /** Older hunts only (moved to the checkpoint by liftPuzzleTeams): each Builder team's answer, and who played it. */
  teamAnswers?: Record<string, string>;
  playedBy?: string[];
  seed: string; // layouts come from it, so they stay the same until "Shuffle"
  /** Card or paper chosen for each of its parts (printMaterials' PUZZLE_PARTS), shown on Downloads and its files. */
  materials?: Record<string, PuzzleMaterial>;
  /** How it's cut, for kinds both printed and cut (cutMethod.ts): blank for the kind's default. */
  cutBy?: 'print' | 'printThenCut' | 'hand';
  /** A copy of a Workshop puzzle: which one, and the version copied (its updatedAt), to offer updates. */
  libraryId?: string;
  libraryAt?: string;
}

/** A variant: the default ('') or a Builder team's, with its answer. */
export interface PuzzleVariant {
  key: string; // '' for the default, else the Builder team's id
  name: string;
  team?: ClueSet;
  answer: string; // letters only
  card?: string; // printed on its team card (the checkpoint's card text for this version)
}

/** Letters only, upper case: what players read off the puzzle. */
export function puzzleWord(s: string): string {
  return s.toUpperCase().replace(/[^A-Z]/g, '');
}

/** A repeatable random sequence from a text seed (FNV-1a, then mulberry32). */
export function rng(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** A number for SVG: two decimal places. */
export const n = (v: number) => Math.round(v * 100) / 100;
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export const svgDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** An SVG's printed size, from its width and height in mm. */
export function svgSizeMm(path: string): { w: number; h: number } | null {
  const comma = path.indexOf(',');
  if (!path.startsWith('data:image/svg+xml') || comma < 0) return null;
  const head = decodeURIComponent(path.slice(comma + 1, comma + 1 + 600).replace(/%[0-9a-f]?$/i, '')); // not half an escape
  const w = /<svg[^>]*\swidth="([\d.]+)mm"/.exec(head)?.[1];
  const h = /<svg[^>]*\sheight="([\d.]+)mm"/.exec(head)?.[1];
  return w && h ? { w: +w, h: +h } : null;
}

export const fileSlug = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'puzzle';
/** Cut lines: one colour, no fill, so a Cricut cuts every shape. */
export const CUT = 'fill="none" stroke="#e00000" stroke-width="0.25"';

/** Where a puzzle's files go on Print → Puzzle files: its checkpoint's group. */
export interface PuzzlePlace {
  where: string; // "Checkpoint 5 · The Carol Code", or "Puzzles" with no checkpoint
  checkpointId?: string;
}

/** One generated file for Downloads: a data URL, its name to save as, and its team's pack (none: shared). */
/** Saved as a PNG drawn from its SVG: what Print Then Cut needs, as Design Space can't use a picture inside an SVG. */
export const asPng = (file: PrintableFile, dpi = 300): PrintableFile => ({ ...file, png: dpi, fileName: file.fileName?.replace(/\.svg$/, '.png') });

/**
 * A print file that goes into Design Space (Print Then Cut): a PNG, as Design Space can't use the text or
 * pictures in an SVG, with how to bring it in at its size. (Worded without "Cricut": it isn't a cut file.)
 */
export function forDesignSpace(file: PrintableFile): PrintableFile {
  const size = svgSizeMm(file.path);
  const inches = (mm: number) => (mm / 25.4).toFixed(2);
  return { ...asPng(file), description: `${file.description ?? ''} A 300 dpi PNG for Design Space: upload it with Upload Image${size
    ? `. Design Space brings it in too big: with the padlock locked, set W to ${inches(size.w)} in (${n(size.w / 10)} cm), so it is ${n(size.w)} × ${n(size.h)} mm` : ''}.`.trim() };
}

export function puzzleFile(place: PuzzlePlace, label: string, svg: string, fileName: string, description: string, team?: ClueSet): PrintableFile {
  return { label: `${place.where} · ${label}`, path: svgDataUrl(svg), fileName, group: place.where, description, ...(place.checkpointId ? { checkpointId: place.checkpointId } : {}), ...(team ? { teamPack: team.name } : {}) };
}
