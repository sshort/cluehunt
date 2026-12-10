// What every puzzle to make shares: its common fields, variants, a repeatable random sequence, and
// small SVG helpers. Each kind's generator lives in its own file (puzzles.ts, puzzleJigsaw.ts,
// puzzleWheel.ts); this one imports none of them.
import type { ClueSet, PrintableFile } from './types';

export interface PuzzleBase {
  id: string;
  name: string;
  stopId: string; // the checkpoint it's played at
  answer: string; // the default answer (tables playing the default clues, or a hunt with no Builder teams)
  teamAnswers?: Record<string, string>; // a Builder team's own answer; blank or missing uses the default
  /**
   * Who plays it at its checkpoint: '' for tables on the default clues, else Builder team ids. Missing
   * or empty means everyone, so two teams can play different puzzles at one checkpoint. A hunt's copy
   * only: Workshop puzzles have no teams.
   */
  playedBy?: string[];
  seed: string; // layouts come from it, so they stay the same until "Shuffle"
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
export const fileSlug = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'puzzle';
/** Cut lines: one colour, no fill, so a Cricut cuts every shape. */
export const CUT = 'fill="none" stroke="#e00000" stroke-width="0.25"';

/** Where a puzzle's files go on Print → Downloads: its checkpoint's group. */
export interface PuzzlePlace {
  where: string; // "Checkpoint 5 · The Carol Code", or "Puzzles" with no checkpoint
  checkpointId?: string;
}

/** One generated file for Downloads: a data URL, its name to save as, and its team's pack (none: shared). */
export function puzzleFile(place: PuzzlePlace, label: string, svg: string, fileName: string, description: string, team?: ClueSet): PrintableFile {
  return { label: `${place.where} · ${label}`, path: svgDataUrl(svg), fileName, group: place.where, description, ...(place.checkpointId ? { checkpointId: place.checkpointId } : {}), ...(team ? { teamPack: team.name } : {}) };
}
