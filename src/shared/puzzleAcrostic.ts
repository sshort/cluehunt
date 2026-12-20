// An acrostic to make: a card board of numbered clues with a slit beside each, and a pile of word
// strips. Players solve each clue, find the strip with that word and tuck its blank end into the
// slit beside the clue, so the strip lies along the row with its first letter in the shaded column.
// Read down, the first letters spell the answer. Each team has its own words and clues (one per
// letter of its answer); decoy strips, shared by every team, answer none of the clues, so the
// strips' first letters can't simply be rearranged into the answer.
//
// Both board and strips fit Cricut Print Then Cut (PRINT_THEN_CUT_MM, bleed included): the board's cut file cuts its
// outline and slits, the strips' cut file each strip. By hand, the same lines are printed to cut along.
import { CUT, esc, fileSlug, forDesignSpace, n, puzzleFile, puzzleWord, rng, type PuzzleBase, type PuzzlePlace, type PuzzleVariant } from './puzzleKit';
import { PRINT_THEN_CUT_MM } from './puzzleJigsaw';
import type { PrintableFile } from './types';
import { cutBy } from './cutMethod';

export interface AcrosticPuzzle extends PuzzleBase {
  kind: 'acrostic';
  /**
   * Each version's words and clues, one per line ("TIGER: Striped big cat"), by variant key: '' for
   * the default (and the Workshop's sample), else a Builder team's id. A team without its own list
   * uses the default's.
   */
  words?: Record<string, string>;
  /** Decoy words, comma separated: extra strips every team gets, which answer no clue. */
  decoys?: string;
}

export const ACROSTIC_LIMITS = { minAnswer: 3, maxAnswer: 12, minWord: 2, maxWord: 12, maxDecoys: 8, clueLine: 42 } as const;

export interface AcrosticEntry { word: string; clue: string }

/** A list's lines as words and clues: "WORD: clue" (or WORD = clue, WORD – clue, WORD - clue). Blank lines are skipped. */
export function acrosticEntries(text: string): AcrosticEntry[] {
  return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const m = /^(.*?)\s*(?::|=|—|–|\s-\s)\s*(.*)$/.exec(line);
    return m ? { word: puzzleWord(m[1]), clue: m[2].trim() } : { word: puzzleWord(line), clue: '' };
  });
}

/** A version's own list, else the default's. */
export const acrosticList = (p: AcrosticPuzzle, v: Pick<PuzzleVariant, 'key'>): string => (p.words?.[v.key]?.trim() ? p.words[v.key] : p.words?.[''] ?? '');

export const acrosticDecoys = (p: AcrosticPuzzle): string[] => [...new Set((p.decoys ?? '').split(/[\s,;]+/).map(puzzleWord).filter(Boolean))];

/** What the finished board reads: each clue word's first letter, top to bottom. */
export const acrosticRead = (p: AcrosticPuzzle, v: PuzzleVariant): string => acrosticEntries(acrosticList(p, v)).map((e) => e.word[0] ?? '·').join('');

/** A clue in lines short enough for the board. */
export function clueLines(clue: string, max: number = ACROSTIC_LIMITS.clueLine): string[] {
  const lines: string[] = [];
  for (const w of clue.split(/\s+/).filter(Boolean)) {
    if (lines.length && (lines[lines.length - 1] + ' ' + w).length <= max) lines[lines.length - 1] += ' ' + w;
    else lines.push(w);
  }
  return lines;
}

const SHEET = PRINT_THEN_CUT_MM;
const STRIP = 12; // strip width, mm
const PITCH = 16; // board row spacing
const HEAD = 17; // the board's heading
const BX = 3, BY = 3, BW = SHEET.w - 6; // the board on its sheet
const SLIT_X = BX + 82; // the slits, and the start of each strip's row
const TAB = 10; // a strip's blank end, tucked through the slit
const POINT = 2.5; // its corners cut off at 45° this far, so its tip finds the slit
const GAP_X = 5, GAP_Y = 4; // between strips on their sheets

export interface AcrosticGeometry {
  rows: number;
  cell: number; // mm per letter along a strip
  stripLength: number;
  boardHeight: number;
}

/** A version's strips: its clue words and the decoys, shuffled so their order gives nothing away. */
export function acrosticStrips(p: AcrosticPuzzle, v: PuzzleVariant): string[] {
  const own = acrosticEntries(acrosticList(p, v)).map((e) => e.word).filter(Boolean);
  const all = [...own, ...acrosticDecoys(p).filter((d) => !own.includes(d))];
  const rand = rng(`${p.seed}:${v.key}:acrostic`);
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  return all;
}

export function acrosticGeometry(p: AcrosticPuzzle, v: PuzzleVariant): AcrosticGeometry {
  const rows = acrosticEntries(acrosticList(p, v)).length;
  const longest = Math.max(4, ...acrosticStrips(p, v).map((w) => w.length));
  // Every strip the same length, and each lies on the board, so no strip stands out.
  const cell = Math.min(9, (BX + BW - 3 - SLIT_X) / longest);
  return { rows, cell, stripLength: TAB + cell * longest, boardHeight: HEAD + Math.max(1, rows) * PITCH + 6 };
}

// Each file is cropped to what's on it (a board, or a sheet's strips), its cut file to the same size,
// so the two line up in Design Space and nothing prints larger than it needs to.
const sheetOpen = ({ w, h }: { w: number; h: number }) => `<svg xmlns="http://www.w3.org/2000/svg" width="${n(w)}mm" height="${n(h)}mm" viewBox="0 0 ${n(w)} ${n(h)}">`;
const boardSheet = (g: AcrosticGeometry) => ({ w: SHEET.w, h: Math.ceil(g.boardHeight + 2 * BY) });
const INK = '#152d26';
const FAINT = '#c6d3cb';
const SHADE = '#f3e3b5';
const rowTop = (i: number) => BY + HEAD + i * PITCH + (PITCH - STRIP) / 2;
/**
 * A slit: an opening ACROSTIC_SLIT_W wide (room for a card strip to pass, where a bare cut line has
 * none), half a millimetre longer at each end than a strip is wide.
 */
export const ACROSTIC_SLIT_W = 1;
const slitTop = (i: number) => rowTop(i) - 0.5;
const SLIT_LEN = STRIP + 1;
const slit = (i: number) => `M ${n(SLIT_X)} ${n(slitTop(i))} v ${SLIT_LEN}`;

/** The board to print: its clues, numbered, a slit beside each and the shaded column that reads down. */
export function acrosticBoardSvg(p: AcrosticPuzzle, v: PuzzleVariant): string {
  const g = acrosticGeometry(p, v);
  const entries = acrosticEntries(acrosticList(p, v));
  const rowEnd = BX + BW - 3;
  const rows = entries.map((e, i) => {
    const top = rowTop(i);
    const mid = top + STRIP / 2;
    const lines = clueLines(e.clue).slice(0, 2);
    const ys = lines.length > 1 ? [mid - 1.9, mid + 1.9] : [mid];
    return [
      `<rect x="${n(SLIT_X)}" y="${n(top)}" width="${n(rowEnd - SLIT_X)}" height="${STRIP}" fill="none" stroke="${FAINT}" stroke-width="0.25" stroke-dasharray="1 1"/>`,
      `<text x="${BX + 5}" y="${n(mid)}" font-size="3.4" font-weight="700" dominant-baseline="central">${i + 1}.</text>`,
      ...lines.map((l, k) => `<text x="${BX + 12}" y="${n(ys[k])}" font-size="3" dominant-baseline="central">${esc(l)}</text>`),
      `<path d="${slit(i)}" stroke="${INK}" stroke-width="${ACROSTIC_SLIT_W}"/>`, // the opening, as wide as it's cut
    ].join('\n');
  });
  const size = boardSheet(g);
  return `${sheetOpen(size)}
<rect width="${size.w}" height="${size.h}" fill="#fff"/>
<rect x="${BX}" y="${BY}" width="${BW}" height="${n(g.boardHeight)}" rx="2" fill="#fffdf5" stroke="${FAINT}" stroke-width="0.3"/>
<rect x="${n(SLIT_X + 0.6)}" y="${n(BY + HEAD - 1)}" width="${n(g.cell)}" height="${n(Math.max(1, g.rows) * PITCH + 2)}" fill="${SHADE}"/>
<g fill="${INK}" font-family="Arial, Helvetica, sans-serif">
<text x="${BX + 5}" y="${BY + 7.5}" font-size="5" font-weight="700">${esc(p.name.toUpperCase())}</text>
<text x="${BX + BW - 5}" y="${BY + 7.5}" font-size="3" text-anchor="end" fill="#8a948f">${esc(v.name)}</text>
<text x="${BX + 5}" y="${BY + 13}" font-size="2.7">Solve each clue. Tuck the blank end of its word’s strip into the slit beside it; then read the shaded column down.</text>
${rows.join('\n')}
</g>
</svg>`;
}

/** A closed rectangle as path data, corners rounded by r. */
function box(x: number, y: number, w: number, h: number, r = 0): string {
  if (!r) return `M ${n(x)} ${n(y)} H ${n(x + w)} V ${n(y + h)} H ${n(x)} Z`;
  const a = (ex: number, ey: number) => `A ${r} ${r} 0 0 1 ${n(ex)} ${n(ey)}`;
  return `M ${n(x + r)} ${n(y)} H ${n(x + w - r)} ${a(x + w, y + r)} V ${n(y + h - r)} ${a(x + w - r, y + h)} H ${n(x + r)} ${a(x, y + h - r)} V ${n(y + r)} ${a(x + r, y)} Z`;
}


/**
 * The board's Cricut cut file: its outline and the slits as one shape (one path), so Design Space
 * keeps the slits inside the board. As separate shapes it can lay them out on the mat apart from it.
 */
export function acrosticBoardCutSvg(p: AcrosticPuzzle, v: PuzzleVariant): string {
  const g = acrosticGeometry(p, v);
  const d = [box(BX, BY, BW, g.boardHeight, 2), ...Array.from({ length: g.rows }, (_, i) => box(SLIT_X - ACROSTIC_SLIT_W / 2, slitTop(i), ACROSTIC_SLIT_W, SLIT_LEN))];
  return `${sheetOpen(boardSheet(g))}
<g id="cut">
<path d="${d.join(' ')}" ${CUT}/>
</g>
</svg>`;
}

/** A strip's outline at (x, y): its blank end pointed, its corners cut off so the tip finds the slit. */
export const acrosticStripPath = (x: number, y: number, length: number) =>
  `M ${n(x + POINT)} ${n(y)} H ${n(x + length)} V ${n(y + STRIP)} H ${n(x + POINT)} L ${n(x)} ${n(y + STRIP - POINT)} V ${n(y + POINT)} Z`;

/** Where each strip goes on its sheets: columns of strips, as many sheets as it takes. */
function stripPlaces(p: AcrosticPuzzle, v: PuzzleVariant): { word: string; sheet: number; x: number; y: number }[] {
  const g = acrosticGeometry(p, v);
  const cols = Math.max(1, Math.floor((SHEET.w - 8 + GAP_X) / (g.stripLength + GAP_X)));
  const perCol = Math.floor((SHEET.h - 12 + GAP_Y) / (STRIP + GAP_Y)); // 4 mm above, 8 below for the label: within Print Then Cut's height
  const perSheet = cols * perCol;
  return acrosticStrips(p, v).map((word, i) => {
    const at = i % perSheet;
    return { word, sheet: Math.floor(i / perSheet), x: 4 + Math.floor(at / perCol) * (g.stripLength + GAP_X), y: 4 + (at % perCol) * (STRIP + GAP_Y) };
  });
}

/** A strips sheet's size: its strips, a margin, and room for its label underneath. */
function stripSheet(p: AcrosticPuzzle, v: PuzzleVariant, sheet: number): { w: number; h: number } {
  const g = acrosticGeometry(p, v);
  const on = stripPlaces(p, v).filter((s) => s.sheet === sheet);
  return { w: Math.ceil(Math.max(60, ...on.map((s) => s.x + g.stripLength)) + 4), h: Math.ceil(Math.max(0, ...on.map((s) => s.y + STRIP)) + 8) };
}

export const acrosticSheetCount = (p: AcrosticPuzzle, v: PuzzleVariant) => Math.max(1, ...stripPlaces(p, v).map((s) => s.sheet + 1));

/** One sheet of strips to print: each strip's outline (faint), its blank end and its letters. */
export function acrosticStripsSvg(p: AcrosticPuzzle, v: PuzzleVariant, sheet: number): string {
  const g = acrosticGeometry(p, v);
  const font = Math.min(STRIP * 0.6, g.cell * 0.72);
  const label = v.name.slice(0, 16);
  const strips = stripPlaces(p, v).filter((s) => s.sheet === sheet).map(({ word, x, y }) => [
    `<path d="${acrosticStripPath(x, y, g.stripLength)}" fill="#fffdf5" stroke="${FAINT}" stroke-width="0.3"/>`,
    // The first letter shaded like the board's column, so the column still shows with every strip in.
    `<rect x="${n(x + TAB)}" y="${n(y)}" width="${n(g.cell)}" height="${STRIP}" fill="${SHADE}"/>`,
    `<path d="M ${n(x + TAB)} ${n(y)} v ${STRIP}" stroke="${FAINT}" stroke-width="0.3" stroke-dasharray="1 1"/>`,
    // The team's name on the end that's tucked away, so mixed-up kits can be sorted.
    `<text transform="translate(${n(x + TAB / 2)} ${n(y + STRIP / 2)}) rotate(-90)" font-size="${n(Math.min(2.2, (STRIP - 1.5) / (0.55 * Math.max(1, label.length))))}" text-anchor="middle" dominant-baseline="central" fill="#8a948f">${esc(label)}</text>`,
    ...Array.from(word, (ch, k) => `<text x="${n(x + TAB + (k + 0.5) * g.cell)}" y="${n(y + STRIP / 2)}" font-size="${n(font)}" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="${INK}">${ch}</text>`),
  ].join('\n'));
  const size = stripSheet(p, v, sheet);
  return `${sheetOpen(size)}
<rect width="${size.w}" height="${size.h}" fill="#fff"/>
<g font-family="Arial, Helvetica, sans-serif">
${strips.join('\n')}
<text x="${size.w - 4}" y="${size.h - 2.5}" font-size="2.6" text-anchor="end" fill="#8a948f">${esc(`${p.name} · ${v.name} · strips ${sheet + 1}`)}</text>
</g>
</svg>`;
}

/** The strips' Cricut cut file: each strip's outline, its blank end pointed, all in one path, so they stay where the strips print. */
export function acrosticStripsCutSvg(p: AcrosticPuzzle, v: PuzzleVariant, sheet: number): string {
  const g = acrosticGeometry(p, v);
  const d = stripPlaces(p, v).filter((s) => s.sheet === sheet).map(({ x, y }) => acrosticStripPath(x, y, g.stripLength));
  return `${sheetOpen(stripSheet(p, v, sheet))}
<g id="cut">
<path d="${d.join(' ')}" ${CUT}/>
</g>
</svg>`;
}

export function acrosticProblem(p: AcrosticPuzzle, variants: PuzzleVariant[]): string | null {
  const L = ACROSTIC_LIMITS;
  const decoys = acrosticDecoys(p);
  if (decoys.length > L.maxDecoys) return `at most ${L.maxDecoys} decoy words.`;
  for (const d of decoys) if (d.length < L.minWord || d.length > L.maxWord) return `decoy ${d} should be ${L.minWord}–${L.maxWord} letters.`;
  for (const v of variants) {
    const who = v.team ? v.name : 'the puzzle';
    const whose = v.team ? `${v.name}’s` : 'its';
    if (v.answer.length < L.minAnswer || v.answer.length > L.maxAnswer) return `${whose} answer, ${v.answer}, should be ${L.minAnswer}–${L.maxAnswer} letters (one clue for each).`;
    const entries = acrosticEntries(acrosticList(p, v));
    if (!entries.length) return `${who} has no words and clues yet: one per letter of ${v.answer}, as WORD: clue.`;
    if (entries.length !== v.answer.length) return `${whose} answer, ${v.answer}, has ${v.answer.length} letters but ${entries.length} clue word${entries.length === 1 ? '' : 's'}: one per letter.`;
    for (const [i, e] of entries.entries()) {
      if (e.word.length < L.minWord || e.word.length > L.maxWord) return `${whose} word ${i + 1}${e.word ? `, ${e.word},` : ''} should be ${L.minWord}–${L.maxWord} letters.`;
      if (e.word[0] !== v.answer[i]) return `${whose} word ${i + 1}, ${e.word}, should start with ${v.answer[i]} (letter ${i + 1} of ${v.answer}).`;
      if (!e.clue) return `${whose} word ${e.word} needs a clue, after a colon: ${e.word}: …`;
      if (clueLines(e.clue).length > 2) return `${whose} clue for ${e.word} is too long for the board (about ${L.clueLine * 2 - 10} letters at most).`;
      if (decoys.includes(e.word)) return `${e.word} is both ${whose} clue word and a decoy.`;
    }
  }
  return null;
}

export function acrosticFiles(p: AcrosticPuzzle, variants: PuzzleVariant[], place: PuzzlePlace): PrintableFile[] {
  const cut = cutBy(p) !== 'hand';
  const print = (f: PrintableFile) => cut ? forDesignSpace(f) : f; // Print Then Cut: printed from Design Space
  return variants.flatMap((v) => {
    const base = `${fileSlug(p.name)}-${fileSlug(v.name)}`;
    const g = acrosticGeometry(p, v);
    const count = acrosticSheetCount(p, v);
    const strips = acrosticStrips(p, v).length;
    const boardSize = `${BW} × ${Math.round(g.boardHeight)} mm`;
    return [
      print(puzzleFile(place, `${p.name} · ${v.name} board`, acrosticBoardSvg(p, v), `${base}-board.svg`, `The board, ${boardSize}: ${g.rows} numbered clues, a slit beside each, and the shaded column that reads the answer. ${cut ? 'Print it from Design Space on card, with its cut lines attached.' : 'Print at 100% on card.'}`, v.team)),
      ...(cut ? [puzzleFile(place, `${p.name} · ${v.name} board cut file`, acrosticBoardCutSvg(p, v), `${base}-board-cut.svg`, `Cricut cut file: the board’s outline and its ${g.rows} slits. Attach it to the board for Print Then Cut.`, v.team)] : []),
      ...Array.from({ length: count }, (_, s) => {
        const of = count > 1 ? ` (sheet ${s + 1} of ${count})` : '';
        const name = `${base}-strips${count > 1 ? `-${s + 1}` : ''}`;
        return [
          print(puzzleFile(place, `${p.name} · ${v.name} strips${of}`, acrosticStripsSvg(p, v, s), `${name}.svg`, `${strips} word strips, ${STRIP} × ${Math.round(g.stripLength)} mm, decoys included. ${cut ? 'Print it from Design Space on paper or thin card, with its cut lines attached.' : 'Print at 100% on paper or thin card.'}`, v.team)),
          ...(cut ? [puzzleFile(place, `${p.name} · ${v.name} strips cut file${of}`, acrosticStripsCutSvg(p, v, s), `${name}-cut.svg`, 'Cricut cut file: each strip’s outline, its blank end pointed so it finds the slit. Attach it to the strips sheet for Print Then Cut.', v.team)] : []),
        ];
      }).flat(),
    ];
  });
}
