// Puzzles to make (Builder → Puzzles): physical mini-games the app generates files for, to print
// and cut (a Cricut or a craft knife). The first kind is a letter grid and mask: a square grid of
// letters, and a card mask with windows; laid on the grid, the windows show the answer, read left to
// right and top to bottom. Each Builder team gets its own variant (its own layout, and its own answer
// if it has one), so tables can't copy each other and another team's mask shows nonsense.
// The puzzle sets its checkpoint's answers (syncPuzzleAnswers), so the paper and the check agree.
import type { ClueSet, Hunt, PrintableFile, Stop } from './types';

export interface GridMaskPuzzle {
  id: string;
  kind: 'gridMask';
  name: string;
  stopId: string; // the checkpoint it's played at
  rows: number; // 4–12
  cols: number; // 4–12
  sizeMm: number; // the printed grid's side, 60–200 mm
  answer: string; // the default answer (tables playing the default clues, or a hunt with no Builder teams)
  teamAnswers?: Record<string, string>; // a Builder team's own answer; blank or missing uses the default
  seed: string; // layouts come from it, so they stay the same until "Shuffle"
}

export type MadePuzzle = GridMaskPuzzle;

export const PUZZLE_LIMITS = { minCells: 4, maxCells: 12, minMm: 60, maxMm: 200 } as const;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Letters only, upper case: what the windows show. */
export function puzzleWord(s: string): string {
  return s.toUpperCase().replace(/[^A-Z]/g, '');
}

/** A variant: the default ('') or a Builder team's, with the answer its windows show. */
export interface PuzzleVariant {
  key: string; // '' for the default, else the Builder team's id
  name: string;
  team?: ClueSet;
  answer: string; // letters only
}

/** Every variant to make: one per Builder team, plus the default when anyone plays the default clues. */
export function puzzleVariants(p: MadePuzzle, hunt: Hunt): PuzzleVariant[] {
  const sets = hunt.clueSets ?? [];
  const def = puzzleWord(p.answer);
  const teams = sets.map((team): PuzzleVariant => ({ key: team.id, name: team.name || 'Unnamed team', team, answer: puzzleWord(p.teamAnswers?.[team.id] ?? '') || def }));
  const defaultPlayed = !sets.length || (hunt.joinCodes ?? []).some((c) => !c.clueSetId || !sets.some((s) => s.id === c.clueSetId));
  return defaultPlayed ? [{ key: '', name: sets.length ? 'Default clues' : 'Every team', answer: def }, ...teams] : teams;
}

/** A repeatable random sequence from a text seed (FNV-1a, then mulberry32). */
function rng(seed: string) {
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

export interface GridLayout {
  letters: string[][]; // [row][col]
  windows: [number, number][]; // the answer's cells, in reading order
}

/** A variant's grid: the answer in random cells (kept in reading order), random letters elsewhere. */
export function gridLayout(p: GridMaskPuzzle, variant: PuzzleVariant): GridLayout {
  const rand = rng(`${p.seed}:${variant.key}`);
  const cells = p.rows * p.cols;
  const answer = variant.answer.slice(0, cells);
  const order = Array.from({ length: cells }, (_, i) => i);
  for (let i = cells - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const chosen = order.slice(0, answer.length).sort((a, b) => a - b);
  const letters = Array.from({ length: p.rows }, () => Array.from({ length: p.cols }, () => LETTERS[Math.floor(rand() * 26)]));
  chosen.forEach((cell, i) => { letters[Math.floor(cell / p.cols)][cell % p.cols] = answer[i]; });
  return { letters, windows: chosen.map((cell) => [Math.floor(cell / p.cols), cell % p.cols]) };
}

/** What's wrong with a puzzle, if anything, for the editor and publishing. */
export function puzzleProblem(p: MadePuzzle, hunt: Hunt): string | null {
  if (!hunt.stops.some((s) => s.id === p.stopId)) return `${p.name || 'A puzzle'}: pick the checkpoint it’s played at.`;
  for (const v of puzzleVariants(p, hunt)) {
    if (!v.answer) return `${p.name || 'A puzzle'}: give ${v.key ? v.name : 'it'} an answer (letters only).`;
    if (v.answer.length > p.rows * p.cols / 2) return `${p.name || 'A puzzle'}: ${v.name}’s answer needs a bigger grid (at most half the cells are windows).`;
  }
  return null;
}

/* ---------------- files ---------------- */

// Geometry, in mm: the grid sits inside a margin; the alignment hole is in the top-left margin.
export const gridGeometry = (p: GridMaskPuzzle) => {
  const margin = Math.max(8, p.sizeMm * 0.09);
  const cell = (p.sizeMm - margin * 2) / Math.max(p.rows, p.cols);
  const left = (p.sizeMm - cell * p.cols) / 2;
  const top = (p.sizeMm - cell * p.rows) / 2;
  return { margin, cell, left, top, hole: { x: margin / 2, y: margin / 2, r: Math.min(2.5, margin / 4) } };
};
/** How far a mask's window sits inside its cell, so the edges of neighbouring letters stay hidden. */
export const windowInset = (cell: number) => cell * 0.12;
const n = (v: number) => Math.round(v * 100) / 100;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** The grid to print, at its real size: letters, a light cell grid, the alignment hole to punch, and its name. */
export function gridSvg(p: GridMaskPuzzle, variant: PuzzleVariant): string {
  const g = gridGeometry(p);
  const { letters } = gridLayout(p, variant);
  const cells: string[] = [];
  for (let r = 0; r < p.rows; r++) for (let c = 0; c < p.cols; c++) {
    const x = g.left + c * g.cell;
    const y = g.top + r * g.cell;
    cells.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(g.cell)}" height="${n(g.cell)}" fill="none" stroke="#bbb" stroke-width="0.2"/>`,
      `<text x="${n(x + g.cell / 2)}" y="${n(y + g.cell / 2)}" font-size="${n(g.cell * 0.62)}" text-anchor="middle" dominant-baseline="central" font-family="Arial, Helvetica, sans-serif" font-weight="700" fill="#111">${letters[r][c]}</text>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${p.sizeMm}mm" height="${p.sizeMm}mm" viewBox="0 0 ${p.sizeMm} ${p.sizeMm}">
<rect x="0.2" y="0.2" width="${n(p.sizeMm - 0.4)}" height="${n(p.sizeMm - 0.4)}" fill="#fff" stroke="#111" stroke-width="0.3"/>
<circle cx="${n(g.hole.x)}" cy="${n(g.hole.y)}" r="${n(g.hole.r)}" fill="none" stroke="#111" stroke-width="0.3"/>
${cells.join('\n')}
<text x="${n(p.sizeMm - g.margin / 2)}" y="${n(p.sizeMm - g.margin / 3)}" font-size="${n(Math.min(3, g.margin / 3))}" text-anchor="end" font-family="Arial, sans-serif" fill="#777">${esc(`${p.name} · ${variant.name} · grid`)}</text>
</svg>`;
}

/**
 * The mask to cut, at the same size: its outline, a window per answer letter and the alignment hole,
 * all as cut lines (one colour, no fill), so a Cricut cuts every shape. Its name is a print line
 * (grey) to draw with a pen or hide before cutting.
 */
export function maskSvg(p: GridMaskPuzzle, variant: PuzzleVariant): string {
  const g = gridGeometry(p);
  const { windows } = gridLayout(p, variant);
  const inset = windowInset(g.cell);
  const holes = windows.map(([r, c]) => `<rect x="${n(g.left + c * g.cell + inset)}" y="${n(g.top + r * g.cell + inset)}" width="${n(g.cell - inset * 2)}" height="${n(g.cell - inset * 2)}" rx="${n(g.cell * 0.08)}" fill="none" stroke="#e00000" stroke-width="0.25"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${p.sizeMm}mm" height="${p.sizeMm}mm" viewBox="0 0 ${p.sizeMm} ${p.sizeMm}">
<g id="cut">
<rect x="0" y="0" width="${p.sizeMm}" height="${p.sizeMm}" rx="2" fill="none" stroke="#e00000" stroke-width="0.25"/>
<circle cx="${n(g.hole.x)}" cy="${n(g.hole.y)}" r="${n(g.hole.r)}" fill="none" stroke="#e00000" stroke-width="0.25"/>
${holes.join('\n')}
</g>
<g id="label"><text x="${n(p.sizeMm - g.margin / 2)}" y="${n(p.sizeMm - g.margin / 3)}" font-size="${n(Math.min(3, g.margin / 3))}" text-anchor="end" font-family="Arial, sans-serif" fill="#777">${esc(`${p.name} · ${variant.name} · mask`)}</text></g>
</svg>`;
}

export const svgDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

const slug = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'puzzle';

/** Every file the hunt's puzzles make, for Print → Downloads: per variant a grid and a mask, in its team's pack. */
export function puzzleFiles(hunt: Hunt): PrintableFile[] {
  const out: PrintableFile[] = [];
  for (const p of hunt.puzzles ?? []) {
    const i = hunt.stops.findIndex((s) => s.id === p.stopId);
    const stop: Stop | undefined = hunt.stops[i];
    const where = stop ? `Checkpoint ${i + 1} · ${stop.name}` : 'Puzzles';
    for (const v of puzzleVariants(p, hunt)) {
      if (!v.answer) continue;
      const base = `${slug(p.name)}-${slug(v.name)}`;
      const pack = v.team ? { teamPack: v.team.name } : {};
      out.push(
        { label: `${where} · ${p.name} · ${v.name} grid`, path: svgDataUrl(gridSvg(p, v)), fileName: `${base}-grid.svg`, group: where, description: `${p.sizeMm} × ${p.sizeMm} mm. Print at 100% on white card; punch the circle top left.`, ...(stop ? { checkpointId: stop.id } : {}), ...pack },
        { label: `${where} · ${p.name} · ${v.name} mask`, path: svgDataUrl(maskSvg(p, v)), fileName: `${base}-mask.svg`, group: where, description: `${p.sizeMm} × ${p.sizeMm} mm Cricut cut file: outline, ${v.answer.length} windows and the alignment hole. Dark, opaque card.`, ...(stop ? { checkpointId: stop.id } : {}), ...pack },
      );
    }
  }
  return out;
}

/**
 * Write each puzzle's answers into its checkpoint: the default answer on the checkpoint, and a
 * Builder team's own answer on its version of it. Returns the hunt changed in place.
 */
export function syncPuzzleAnswers(h: Hunt): Hunt {
  for (const p of h.puzzles ?? []) {
    const stop = h.stops.find((s) => s.id === p.stopId);
    if (!stop) continue;
    const prompt = stop.answer?.prompt || 'What word do the windows show?';
    const def = puzzleWord(p.answer);
    if (def) stop.answer = { prompt, value: def.toLowerCase(), match: 'exact' };
    for (const set of h.clueSets ?? []) {
      const own = puzzleWord(p.teamAnswers?.[set.id] ?? '');
      const o = set.overrides[stop.id];
      if (own && own !== def) set.overrides[stop.id] = { ...o, answer: { prompt, value: own.toLowerCase(), match: 'exact' } };
      else if (o?.answer) {
        const { answer: _gone, ...rest } = o;
        if (Object.keys(rest).length) set.overrides[stop.id] = rest;
        else delete set.overrides[stop.id];
      }
    }
  }
  if (h.puzzles?.length) h.features = { ...h.features, answers: true };
  return h;
}
