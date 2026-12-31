// Puzzles to make (Builder → Puzzles): physical mini-games the app generates files for, to print
// and cut (a Cricut or a craft knife). Kinds: a letter grid and mask (here), a jigsaw
// (puzzleJigsaw.ts), a cipher wheel (puzzleWheel.ts), a QR tangram (puzzleTangram.ts), a
// scytale (puzzleScytale.ts), a torch-shadow sliceform (puzzleSliceform.ts) and an acrostic (puzzleAcrostic.ts). The letter grid and mask: a square grid of
// letters, and a card mask with windows; laid on the grid, the windows show the answer, read left to
// right and top to bottom. Each Builder team gets its own variant (its own layout, and its own answer
// if it has one). With shared grids every table gets every grid, and a wrong grid shows a decoy word.
// A puzzle is only a design: its checkpoint says who plays it (Stop.puzzleId, and each Builder team's
// version), each version's answer and the text on its team card, so the paper and the check agree.
import { materialText, partOfFile } from './printMaterials';
import { CUT, esc, fileSlug as slug, LETTERS, n, puzzleFile, puzzleWord, rng, type PuzzleBase, type PuzzlePlace, type PuzzleVariant } from './puzzleKit';
import { jigsawFiles, jigsawProblem, type JigsawPuzzle } from './puzzleJigsaw';
import { scytaleFiles, scytaleProblem, type ScytalePuzzle } from './puzzleScytale';
import { sliceformFiles, sliceformProblem, type SliceformPuzzle } from './puzzleSliceform';
import { tangramFiles, tangramProblem, type TangramPuzzle } from './puzzleTangram';
import { wheelFiles, wheelProblem, type CipherWheelPuzzle } from './puzzleWheel';
import { parcelFiles, parcelProblem, type ParcelPuzzle } from './puzzleParcel';
import { acrosticFiles, acrosticProblem, type AcrosticPuzzle } from './puzzleAcrostic';
import { stopLabel } from './engine';
import type { ClueSet, Hunt, PrintableFile, Stop } from './types';

export interface GridMaskPuzzle extends PuzzleBase {
  kind: 'gridMask';
  rows: number; // 4–12
  cols: number; // 4–12
  sizeMm: number; // the printed grid's side, 60–200 mm
  /**
   * Every table gets every grid, each marked with a symbol; a riddle on its team card says which is
   * theirs. The masks' windows never overlap, so a mask on the wrong grid shows a real decoy word.
   */
  shareGrids?: boolean;
  /** No triangle: the mask can lie eight ways on a square grid and only one spells the answer. */
  hideOrientation?: boolean;
  kits?: number; // shared grids in a hunt without Builder teams: how many table kits (2–6)
  decoys?: string; // words the wrong grids show, comma separated; blank uses a built-in list
  riddles?: Record<string, string>; // no Builder teams: a table kit's team-card riddle, by kit key (kit-1…); a team's is its checkpoint's card text
}

export type MadePuzzle = GridMaskPuzzle | JigsawPuzzle | CipherWheelPuzzle | TangramPuzzle | ScytalePuzzle | SliceformPuzzle | ParcelPuzzle | AcrosticPuzzle;
export type { PuzzleVariant } from './puzzleKit';
export { puzzleWord, svgDataUrl } from './puzzleKit';

export const PUZZLE_LIMITS = { minCells: 4, maxCells: 12, minMm: 60, maxMm: 200 } as const;

export const KIT_MARKS = ['★', '♥', '♣', '♦', '♠', '☀'];
const kitName = (i: number) => `Kit ${String.fromCharCode(65 + i)}`;

/** A version's choice of no puzzle at a checkpoint (Stop.puzzleId, ClueSetOverride.puzzleId). */
export const NO_PUZZLE = 'none';

/** Every version of the hunt someone plays: each Builder team, and the default clues when any table plays them. */
export function playedVersions(hunt: Hunt): { key: string; name: string; team?: ClueSet }[] {
  const sets = hunt.clueSets ?? [];
  const teams = sets.map((team) => ({ key: team.id, name: team.name || 'Unnamed team', team }));
  const defaultPlayed = !sets.length || (hunt.joinCodes ?? []).some((c) => !c.clueSetId || !sets.some((s) => s.id === c.clueSetId));
  return defaultPlayed ? [{ key: '', name: sets.length ? 'Default clues' : 'Every team' }, ...teams] : teams;
}

/** The puzzles placed at a checkpoint, in the hunt's order. */
export const puzzlesAt = (hunt: Hunt, stopId: string) => (hunt.puzzles ?? []).filter((p) => p.stopId === stopId);

/**
 * The physical puzzle one version of the hunt plays at a checkpoint ('' the default clues, else a
 * Builder team's id). The default: the checkpoint's choice, else the first puzzle placed there. A
 * Builder team: its version's choice, else the default's.
 */
export function puzzleFor(hunt: Hunt, stopId: string, key: string): MadePuzzle | undefined {
  const h = lifted(hunt);
  const here = puzzlesAt(h, stopId);
  if (!here.length) return undefined;
  const pick = (id: string | undefined) => (id === NO_PUZZLE ? null : here.find((p) => p.id === id));
  const own = key ? pick(h.clueSets?.find((s) => s.id === key)?.overrides[stopId]?.puzzleId) : undefined;
  if (own !== undefined) return own ?? undefined;
  const def = pick(h.stops.find((s) => s.id === stopId)?.puzzleId);
  return def === null ? undefined : def ?? here[0];
}

/** The word a version of the hunt answers at a checkpoint (its puzzle shows it): letters only, upper case. */
export function checkpointWord(hunt: Hunt, stopId: string, key: string): string {
  const stop = hunt.stops.find((s) => s.id === stopId);
  const a = (key ? hunt.clueSets?.find((s) => s.id === key)?.overrides[stopId]?.answer : undefined) ?? stop?.answer;
  if (!a) return '';
  return puzzleWord(a.match === 'list' ? a.value.split(/[,|]/)[0] ?? '' : a.value);
}

/** What a version's team card says at a checkpoint (the checkpoint's card text, or its version's). */
export function checkpointCard(hunt: Hunt, stopId: string, key: string): string {
  const own = key ? hunt.clueSets?.find((s) => s.id === key)?.overrides[stopId]?.cardText : undefined;
  return (own ?? hunt.stops.find((s) => s.id === stopId)?.cardText ?? '').trim();
}

/** Whether a puzzle prints a card for each team (that the checkpoint's card text goes on). */
export const puzzleHasTeamCard = (p: MadePuzzle) => p.kind === 'gridMask' && !!p.shareGrids;

/** Whether a puzzle is played by this version of the hunt at its checkpoint. */
export function puzzlePlayedBy(p: MadePuzzle, key: string, hunt: Hunt): boolean {
  return puzzleFor(hunt, p.stopId, key)?.id === p.id;
}

/**
 * Every variant to make: one per version of the hunt that plays it at its checkpoint, with that
 * version's answer and card text from the checkpoint. Not at a checkpoint: one sample, with the
 * puzzle's sample word. A letter grid with shared grids and no Builder teams makes table kits
 * (Kit A, Kit B, …) instead.
 */
export function puzzleVariants(p: MadePuzzle, hunt: Hunt): PuzzleVariant[] {
  const h = lifted(hunt);
  const stop = h.stops.find((s) => s.id === p.stopId);
  // An older hunt, read as moved: its puzzle's sample word may come from a team's answer.
  const sample = puzzleWord(h === hunt ? p.answer : h.puzzles?.find((x) => x.id === p.id)?.answer ?? p.answer);
  if (p.kind === 'gridMask' && p.shareGrids && !h.clueSets?.length) {
    const word = stop ? checkpointWord(h, stop.id, '') : sample;
    return Array.from({ length: Math.min(6, Math.max(2, p.kits ?? 4)) }, (_, i) => ({ key: `kit-${i + 1}`, name: kitName(i), answer: word, ...(p.riddles?.[`kit-${i + 1}`]?.trim() ? { card: p.riddles[`kit-${i + 1}`].trim() } : {}) }));
  }
  if (!stop) {
    // A shared grid needs one kit per team to preview: every Builder team, with the sample word.
    if (p.kind === 'gridMask' && p.shareGrids) return (h.clueSets ?? []).map((team) => ({ key: team.id, name: team.name || 'Unnamed team', team, answer: sample }));
    return [{ key: '', name: 'Sample', answer: sample }];
  }
  return playedVersions(h).filter((v) => puzzleFor(h, stop.id, v.key)?.id === p.id).map((v) => {
    const card = checkpointCard(h, stop.id, v.key);
    return { ...v, answer: checkpointWord(h, stop.id, v.key), ...(card ? { card } : {}) };
  });
}

/** One table's kit: its grid's letters and mark, and its mask's windows (in reading order). */
export interface GridKit {
  v: PuzzleVariant;
  mark: string; // the symbol printed on its grid (and team card)
  letters: string[][]; // [row][col]
  windows: [number, number][];
}

const DEFAULT_DECOYS = 'owl cat sun map key box ink fox elf star bell snow noel lamp rose moon gold ship kite drum candy holly angel clock torch river stone crown robin tinsel sleigh candle garden parrot button rocket cookie lantern compass pudding trumpet reindeer snowball treasure notebook mistletoe gingerbread';

function shuffled<T>(xs: T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Every kit of a letter grid. Separate grids: each kit's answer in its own random cells, random letters
 * elsewhere. Shared grids: the masks take turns at disjoint cells, and each grid puts its own answer
 * under its own mask and a decoy word under every other mask, so a wrong grid reads like a real word.
 */
export function gridKits(p: GridMaskPuzzle, variants: PuzzleVariant[]): GridKit[] {
  const marks = variants.map((v, i) => v.team?.symbol || (v.team ? v.name.slice(0, 1).toUpperCase() : KIT_MARKS[i % KIT_MARKS.length]));
  const answers = new Set(variants.map((v) => v.answer));
  const words = [...new Set((p.decoys?.trim() ? p.decoys : DEFAULT_DECOYS).split(/[\s,;]+/).map(puzzleWord).filter((w) => w && !answers.has(w)))];
  // Hidden orientation: keep laying out until only the right way round reads a word (each kit's own
  // seed, so the first try is the same layout as without the option).
  const tries = p.hideOrientation ? 400 : 1;
  if (!p.shareGrids) return variants.map((v, i) => {
    const rand = rng(`${p.seed}:${v.key}`);
    let kit: GridKit | undefined;
    for (let t = 0; t < tries; t++) {
      kit = separateKit(p, v, marks[i], rand);
      if (!p.hideOrientation || !orientationClash(p, [kit], [kit], new Set([...answers, ...words]))) break;
    }
    return kit!;
  });
  const rand = rng(`${p.seed}:shared`);
  let kits: GridKit[] = [];
  for (let t = 0; t < tries; t++) {
    kits = sharedKits(p, variants, marks, words, rand);
    if (!p.hideOrientation || !orientationClash(p, kits, kits, new Set([...answers, ...words]))) break;
  }
  return kits;
}

const cellAt = (p: GridMaskPuzzle) => (cell: number): [number, number] => [Math.floor(cell / p.cols), cell % p.cols];
const randomLetters = (p: GridMaskPuzzle, rand: () => number) => Array.from({ length: p.rows }, () => Array.from({ length: p.cols }, () => LETTERS[Math.floor(rand() * 26)]));

function separateKit(p: GridMaskPuzzle, v: PuzzleVariant, mark: string, rand: () => number): GridKit {
  const at = cellAt(p);
  const cells = p.rows * p.cols;
  const chosen = shuffled(Array.from({ length: cells }, (_, c) => c), rand).slice(0, Math.min(v.answer.length, cells)).sort((a, b) => a - b);
  const letters = randomLetters(p, rand);
  chosen.forEach((cell, k) => { const [r, c] = at(cell); letters[r][c] = v.answer[k]; });
  return { v, mark, letters, windows: chosen.map(at) };
}

function sharedKits(p: GridMaskPuzzle, variants: PuzzleVariant[], marks: string[], words: string[], rand: () => number): GridKit[] {
  const at = cellAt(p);
  const order = shuffled(Array.from({ length: p.rows * p.cols }, (_, c) => c), rand);
  let next = 0;
  const windows = variants.map((v) => order.slice(next, (next += v.answer.length)).filter((c) => c !== undefined).sort((a, b) => a - b));
  // read[m][g]: what mask m shows on grid g.
  const read = variants.map((m, mi) => {
    const pool = shuffled(words.filter((w) => w.length === m.answer.length), rand);
    return variants.map((_, gi) => (gi === mi ? m.answer : pool.shift() ?? Array.from(m.answer, () => LETTERS[Math.floor(rand() * 26)]).join('')));
  });
  return variants.map((v, gi) => {
    const letters = randomLetters(p, rand);
    windows.forEach((ws, mi) => ws.forEach((cell, k) => { const [r, c] = at(cell); letters[r][c] = read[mi][gi][k]; }));
    return { v, mark: marks[gi], letters, windows: windows[gi].map(at) };
  });
}

type Cell = [number, number];
/**
 * The eight ways a square mask can lie on its grid: four turns, face up and face down. The first is the
 * right way round. Each maps a window's cell to where it lands.
 */
export function maskTurns(size: number): { name: string; to: (c: Cell) => Cell }[] {
  const turn = ([r, c]: Cell): Cell => [c, size - 1 - r];
  const flip = ([r, c]: Cell): Cell => [r, size - 1 - c];
  const out: { name: string; to: (c: Cell) => Cell }[] = [];
  let f = (x: Cell): Cell => x;
  for (const q of ['', 'turned a quarter', 'upside down', 'turned three quarters']) {
    const g = f;
    out.push({ name: q || 'right way round', to: g });
    out.push({ name: q ? `face down, ${q}` : 'face down', to: (x) => flip(g(x)) });
    f = (x) => turn(g(x));
  }
  return out;
}

/** What a kit's mask shows laid (the right way round) on another kit's grid. */
export const maskReads = (mask: GridKit, grid: GridKit) => mask.windows.map(([r, c]) => grid.letters[r][c]).join('');

/** What a mask shows on a grid laid one of the eight ways (letters read top to bottom, left to right). */
export function maskReadsTurned(mask: GridKit, grid: GridKit, to: (c: Cell) => Cell): string {
  return mask.windows.map(to).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([r, c]) => grid.letters[r][c]).join('');
}

/** Hidden orientation: a wrong way round that shows the same windows, or reads one of `words`. */
function orientationClash(p: GridMaskPuzzle, masks: GridKit[], grids: GridKit[], words: Set<string>): boolean {
  const turns = maskTurns(p.rows).slice(1);
  for (const m of masks) {
    const own = new Set(m.windows.map(([r, c]) => r * p.cols + c));
    for (const { to } of turns) {
      const moved = m.windows.map(to);
      if (moved.every(([r, c]) => own.has(r * p.cols + c))) return true; // symmetric mask
      for (const g of grids) if (words.has(maskReadsTurned(m, g, to))) return true;
    }
  }
  return false;
}

/** Hidden orientation: whether the layout reads a word only the right way round (and why not). */
export function orientationProblem(p: GridMaskPuzzle, kits: GridKit[]): string | null {
  if (!p.hideOrientation) return null;
  if (p.rows !== p.cols) return 'hiding the orientation needs a square grid.';
  const words = new Set([...kits.map((k) => k.v.answer), ...(p.decoys?.trim() ? p.decoys : DEFAULT_DECOYS).split(/[\s,;]+/).map(puzzleWord).filter(Boolean)]);
  return (p.shareGrids ? orientationClash(p, kits, kits, words) : kits.some((k) => orientationClash(p, [k], [k], words)))
    ? 'couldn’t find a layout that reads a word only the right way round; make the grid bigger, or press Shuffle layouts.'
    : null;
}

/** Whether a puzzle is played at one of the hunt's checkpoints (the rest are kept for later). */
export const puzzlePlaced = (p: MadePuzzle, hunt: Hunt) => hunt.stops.some((s) => s.id === p.stopId);

/**
 * What's wrong with a puzzle, if anything, for the editor and publishing. Not being at a checkpoint
 * isn't a problem: it waits in the hunt (or the Workshop) until it's placed.
 */
/**
 * Whether a puzzle can do without an answer: a picture jigsaw or tangram with no word printed on
 * it, whose picture is the clue itself (say, the thing a Sight checkpoint asks players to find).
 * Then it sets no answer, and the checkpoint is solved some other way.
 */
export function puzzleAnswerOptional(p: MadePuzzle): boolean {
  return (p.kind === 'jigsaw' && !p.answerOnPicture) || (p.kind === 'tangram' && p.face === 'picture' && !p.answerOnPicture);
}

export function puzzleProblem(p: MadePuzzle, hunt: Hunt): string | null {
  const h = lifted(hunt);
  const variants = puzzleVariants(p, h);
  const i = h.stops.findIndex((s) => s.id === p.stopId);
  const where = i >= 0 ? `checkpoint ${stopLabel(h, i)}` : '';
  if (!variants.length) return `${p.name || 'A puzzle'}: it’s at ${where}, but nobody who plays this hunt plays it there. Pick a team on the checkpoint and give it this puzzle, or take it off the checkpoint.`;
  if (!puzzleAnswerOptional(p)) for (const v of variants) if (!v.answer) return `${p.name || 'A puzzle'}: ${where
    ? `${v.team ? `${v.name} has` : 'the checkpoint has'} no answer at ${where}. Set it on the checkpoint${v.team ? `, in ${v.name}’s version` : ''} (letters only).`
    : 'give it a sample word to preview it (letters only).'}`;
  const own = p.kind === 'jigsaw' ? jigsawProblem(p, variants)
    : p.kind === 'cipherWheel' ? wheelProblem(p, variants)
    : p.kind === 'parcel' ? parcelProblem(p, variants)
    : p.kind === 'tangram' ? tangramProblem(p, variants)
    : p.kind === 'scytale' ? scytaleProblem(p, variants)
    : p.kind === 'sliceform' ? sliceformProblem(p, variants)
    : p.kind === 'acrostic' ? acrosticProblem(p, variants)
    : gridProblem(p, variants);
  return own ? `${p.name || 'A puzzle'}: ${own}` : null;
}

/**
 * Who gets which puzzle at each checkpoint, for publishing: where some teams play a puzzle, a
 * Builder team with none needs its own question there (it would otherwise answer the default's).
 */
export function checkpointPuzzlesProblem(hunt: Hunt): string | null {
  const h = lifted(hunt);
  if (!h.clueSets?.length) return null;
  for (const [i, stop] of h.stops.entries()) {
    if (!puzzlesAt(h, stop.id).length) continue;
    const where = `Checkpoint ${stopLabel(h, i)} (${stop.name})`;
    for (const v of playedVersions(h)) {
      if (!v.team || puzzleFor(h, stop.id, v.key) || v.team.overrides[stop.id]?.answer) continue;
      if (!puzzleFor(h, stop.id, '')) continue; // nobody on the default either: the default question stands
      return `${where}: ${v.name} has no physical puzzle there, so it would have to answer ${stop.answer?.value ? `“${stop.answer.value}”` : 'the default question'} without one. Pick its puzzle in its version, or give it its own question and answer there.`;
    }
  }
  return null;
}

/** The default's puzzle at a checkpoint, written down, so a puzzle placed there doesn't change it. */
function pinDefault(h: Hunt, stop: Stop): void {
  const here = puzzlesAt(h, stop.id);
  if (!here.length) return;
  stop.puzzleId = puzzleFor(h, stop.id, '')?.id ?? NO_PUZZLE;
}

/** Forget written-down choices that say what they'd be anyway (or name a puzzle no longer there). */
export function tidyPuzzleChoices(h: Hunt): void {
  for (const stop of h.stops) {
    const here = puzzlesAt(h, stop.id);
    const valid = (id?: string) => id === NO_PUZZLE || here.some((p) => p.id === id);
    if (!here.length || !valid(stop.puzzleId) || stop.puzzleId === here[0].id) delete stop.puzzleId;
    const def = puzzleFor(h, stop.id, '')?.id ?? NO_PUZZLE;
    for (const set of h.clueSets ?? []) {
      const o = set.overrides[stop.id];
      if (!o) continue;
      if (o.puzzleId !== undefined && (!here.length || !valid(o.puzzleId) || o.puzzleId === def)) delete o.puzzleId;
      if (o.cardText !== undefined && !o.cardText.trim()) delete o.cardText;
      if (Object.values(o).every((v) => v === undefined || v === '')) delete set.overrides[stop.id];
    }
    if (stop.cardText !== undefined && !stop.cardText.trim()) delete stop.cardText;
  }
}

/** Change the default's puzzle at a checkpoint (or '' for none), and with it every team that follows the default. */
export function chooseDefaultPuzzle(h: Hunt, stopId: string, puzzleId: string): void {
  const before = puzzleFor(h, stopId, '');
  const follows = (h.clueSets ?? []).filter((t) => t.overrides[stopId]?.puzzleId === undefined);
  const first = !puzzlesAt(h, stopId).length && h.puzzles?.find((p) => p.id === puzzleId);
  if (first) return placePuzzle(h, first, stopId);
  choosePuzzleFor(h, stopId, '', puzzleId);
  for (const t of follows) delete t.overrides[stopId]?.puzzleId;
  tidyPuzzleChoices(h);
  if (before && before.id !== puzzleId && !puzzleVariants(before, h).length) placePuzzle(h, before, '');
}

/**
 * Give one version of the hunt (key: '' the default clues, else a Builder team's id) the puzzle
 * `puzzleId` at a checkpoint, or none (''). A puzzle not at a checkpoint yet comes here; the other
 * versions keep theirs, and the one it played leaves the checkpoint if nobody plays it now.
 */
export function choosePuzzleFor(h: Hunt, stopId: string, key: string, puzzleId: string): void {
  const stop = h.stops.find((s) => s.id === stopId);
  if (!stop) return;
  const before = puzzleFor(h, stopId, key);
  const none = !puzzlesAt(h, stopId).length, unasked = !stop.answer;
  const pick = puzzleId ? h.puzzles?.find((p) => p.id === puzzleId) : undefined;
  if (pick && pick.stopId !== stopId) placePuzzle(h, pick, stopId);
  const value = pick?.id ?? NO_PUZZLE;
  if (!key) {
    // Teams following the default keep their puzzle.
    for (const set of h.clueSets ?? []) {
      const was = puzzleFor(h, stopId, set.id)?.id ?? NO_PUZZLE;
      const o = (set.overrides[stopId] ??= {});
      o.puzzleId ??= was;
    }
    stop.puzzleId = value;
  } else {
    const set = h.clueSets?.find((s) => s.id === key);
    if (set) (set.overrides[stopId] ??= {}).puzzleId = value;
    // The first puzzle here is this team's alone, and so is the question that came with it.
    if (set && pick && none) {
      stop.puzzleId = NO_PUZZLE;
      if (unasked && stop.answer) { set.overrides[stopId].answer ??= stop.answer; delete stop.answer; }
    }
  }
  tidyPuzzleChoices(h);
  // The puzzle it played, if nobody plays it now, goes back to the hunt's Puzzles (kept for later).
  if (before && before.id !== pick?.id && !puzzleVariants(before, h).length) placePuzzle(h, before, '');
}

/**
 * Put a puzzle at a checkpoint (or none, ''): the versions there keep the puzzles they play. A
 * checkpoint with no answer yet takes the puzzle's sample word.
 */
export function placePuzzle(h: Hunt, p: MadePuzzle, stopId: string): void {
  const to = h.stops.find((s) => s.id === stopId);
  if (to) {
    pinDefault(h, to);
    for (const set of h.clueSets ?? []) {
      const was = puzzleFor(h, to.id, set.id)?.id;
      if (was) (set.overrides[to.id] ??= {}).puzzleId ??= was;
    }
  }
  p.stopId = to ? to.id : '';
  if (to && !puzzlesAt(h, to.id).some((x) => x.id !== p.id)) delete to.puzzleId; // the only one: everyone's
  if (to && to.answer?.match !== 'any' && !to.answer?.value?.trim() && puzzleWord(p.answer) && !puzzleAnswerOptional(p)) {
    to.answer = { prompt: to.answer?.prompt || 'What word does the puzzle show?', value: puzzleWord(p.answer).toLowerCase(), match: 'exact' };
    h.features = { ...h.features, answers: true };
  }
  tidyPuzzleChoices(h);
}

function gridProblem(p: GridMaskPuzzle, variants: PuzzleVariant[]): string | null {
  if (p.hideOrientation && p.rows !== p.cols) return 'hiding the orientation needs a square grid.';
  if (p.shareGrids) {
    if (variants.length < 2) return 'shared grids need at least two kits (two Builder teams, or a hunt without Builder teams).';
    const total = variants.reduce((t, v) => t + v.answer.length, 0);
    if (total > p.rows * p.cols) return `the answers need ${total} squares between them; make the grid bigger (it has ${p.rows * p.cols}).`;
  } else for (const v of variants) if (v.answer.length > p.rows * p.cols / 2) return `${v.name}’s answer needs a bigger grid (at most half the cells are windows).`;
  return orientationProblem(p, gridKits(p, variants));
}

/* ---------------- files ---------------- */

// Geometry, in mm: the grid sits inside a margin, with its mark top left and the orientation
// triangle top centre (printed on the grid, cut out of the mask, so they line up one way only).
export const gridGeometry = (p: GridMaskPuzzle) => {
  const margin = Math.max(9, p.sizeMm * 0.1);
  const cell = (p.sizeMm - margin * 2) / Math.max(p.rows, p.cols);
  const left = (p.sizeMm - cell * p.cols) / 2;
  const top = (p.sizeMm - cell * p.rows) / 2;
  const t = margin * 0.32;
  const mid = p.sizeMm / 2;
  return { margin, cell, left, top, triangle: `M ${n(mid - t)} ${n(margin * 0.25)} L ${n(mid + t)} ${n(margin * 0.25)} L ${n(mid)} ${n(margin * 0.25 + t * 0.95)} Z` };
};
/** How far a mask's window sits inside its cell, so the edges of neighbouring letters stay hidden. */
export const windowInset = (cell: number) => cell * 0.12;

const INK = '#152d26';
const svgOpen = (mm: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${mm}mm" height="${mm}mm" viewBox="0 0 ${mm} ${mm}">`;
const label = (p: GridMaskPuzzle, text: string, g: ReturnType<typeof gridGeometry>) => `<text x="${n(p.sizeMm - g.margin / 2)}" y="${n(p.sizeMm - g.margin / 3)}" font-size="${n(Math.min(3, g.margin / 3))}" text-anchor="end" font-family="Arial, sans-serif" fill="#8a948f">${esc(text)}</text>`;

/** The grid to print, at its real size: letters, light cell lines, its mark and the orientation triangle. */
export function gridSvg(p: GridMaskPuzzle, kit: GridKit): string {
  const g = gridGeometry(p);
  const lines: string[] = [];
  const letters: string[] = [];
  for (let r = 0; r <= p.rows; r++) lines.push(`M ${n(g.left)} ${n(g.top + r * g.cell)} H ${n(g.left + p.cols * g.cell)}`);
  for (let c = 0; c <= p.cols; c++) lines.push(`M ${n(g.left + c * g.cell)} ${n(g.top)} V ${n(g.top + p.rows * g.cell)}`);
  for (let r = 0; r < p.rows; r++) for (let c = 0; c < p.cols; c++) letters.push(`<text x="${n(g.left + (c + 0.5) * g.cell)}" y="${n(g.top + (r + 0.5) * g.cell)}">${kit.letters[r][c]}</text>`);
  return `${svgOpen(p.sizeMm)}
<rect width="${p.sizeMm}" height="${p.sizeMm}" fill="#fffdf5"/>
<rect x="0.4" y="0.4" width="${n(p.sizeMm - 0.8)}" height="${n(p.sizeMm - 0.8)}" fill="none" stroke="${INK}" stroke-width="0.8"/>
${p.hideOrientation ? '' : `<path d="${g.triangle}" fill="${INK}"/>`}
<text x="${n(g.margin * 0.55)}" y="${n(g.margin * 0.55)}" font-size="${n(g.margin * 0.6)}" text-anchor="middle" dominant-baseline="central" fill="#a93232">${esc(kit.mark)}</text>
<path d="${lines.join(' ')}" stroke="#c6d3cb" stroke-width="0.4" fill="none"/>
<g fill="${INK}" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${n(g.cell * 0.5)}" text-anchor="middle" dominant-baseline="central">
${letters.join('\n')}
</g>
${label(p, `${p.name} · ${p.shareGrids ? `grid ${kit.mark}` : `${kit.v.name} · grid`}`, g)}
</svg>`;
}

/**
 * The mask to cut, at the same size: its outline, a window per answer letter and the orientation
 * triangle, all as cut lines (one colour, no fill), so a Cricut cuts every shape. Its name is a print
 * line (grey) to draw with a pen or hide before cutting.
 */
export function maskSvg(p: GridMaskPuzzle, kit: GridKit): string {
  const g = gridGeometry(p);
  const inset = windowInset(g.cell);
  const holes = kit.windows.map(([r, c]) => `<rect x="${n(g.left + c * g.cell + inset)}" y="${n(g.top + r * g.cell + inset)}" width="${n(g.cell - inset * 2)}" height="${n(g.cell - inset * 2)}" rx="${n(g.cell * 0.06)}" ${CUT}/>`);
  return `${svgOpen(p.sizeMm)}
<g id="cut">
<rect x="0" y="0" width="${p.sizeMm}" height="${p.sizeMm}" rx="1.5" ${CUT}/>
${p.hideOrientation ? '' : `<path d="${g.triangle}" ${CUT}/>`}
${holes.join('\n')}
</g>
${p.hideOrientation ? '' : `<g id="label">${label(p, `${p.name} · ${kit.v.name} · mask`, g)}</g>`}
</svg>`;
}

/** Shared grids: the card that tells a table which grid is theirs, by riddle (or by its mark). 120 × 50 mm. */
export function teamCardSvg(p: GridMaskPuzzle, kit: GridKit, stopNo?: string): string {
  const riddle = kit.v.card?.trim();
  const words = (riddle ?? '').split(/\s+/);
  const lines: string[] = [];
  for (const w of words) if (lines.length && (lines[lines.length - 1] + ' ' + w).length <= 44) lines[lines.length - 1] += ' ' + w; else lines.push(w);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="120mm" height="50mm" viewBox="0 0 120 50">
<rect x="0.3" y="0.3" width="119.4" height="49.4" rx="2" fill="#fffdf5" stroke="${INK}" stroke-width="0.5"/>
<g fill="${INK}" font-family="Arial, Helvetica, sans-serif">
<text x="7" y="10" font-size="4.6" font-weight="700">${esc(`${p.name.toUpperCase()} · ${kit.v.name.toUpperCase()}`)}</text>
<text x="7" y="19" font-size="3.8">${esc(`${stopNo ? `At checkpoint ${stopNo}, c` : 'C'}hoose the grid with ${riddle ? 'this symbol' : 'the symbol'}:`)}</text>
${riddle ? lines.slice(0, 4).map((l, i) => `<text x="7" y="${28 + i * 5.5}" font-size="4.2" font-style="italic">${esc(l)}</text>`).join('') : `<text x="60" y="35" font-size="14" text-anchor="middle" dominant-baseline="central" fill="#a93232">${esc(kit.mark)}</text>`}
</g>
</svg>`;
}

/** The hunt's puzzles that make no files yet: not at a checkpoint, or there with no answer (or nobody playing them). */
export function puzzlesWithoutFiles(hunt: Hunt): { unplaced: MadePuzzle[]; unready: MadePuzzle[] } {
  const all = hunt.puzzles ?? [];
  return {
    unplaced: all.filter((p) => !puzzlePlaced(p, hunt)),
    unready: all.filter((p) => puzzlePlaced(p, hunt) && !puzzleVariants(p, hunt).some((v) => v.answer || puzzleAnswerOptional(p))),
  };
}

/**
 * Every file the hunt's puzzles at checkpoints make, for Print → Puzzle files, grouped by checkpoint and
 * packed by team (`only`: one puzzle's, placed or not).
 * `pictures` holds uploaded pictures as data URLs, so a jigsaw's (or tangram's) print file carries its picture.
 */
const KIND_NAMES: Record<MadePuzzle['kind'], string> = {
  gridMask: 'Letter grid & mask', jigsaw: 'Jigsaw', tangram: 'QR tangram', scytale: 'Scytale', sliceform: 'Sliceform', cipherWheel: 'Cipher wheel', parcel: 'Folded parcel', acrostic: 'Acrostic',
};

/** A puzzle as people call it: its name, else its kind ("Jigsaw"). */
export const puzzleName = (p: MadePuzzle) => p.name.trim() || KIND_NAMES[p.kind];

export function puzzleFiles(hunt: Hunt, pictures: Record<string, string> = {}, only?: string): PrintableFile[] {
  const out: PrintableFile[] = [];
  for (const p of hunt.puzzles ?? []) {
    // A puzzle not at a checkpoint isn't played, so it isn't in anyone's pack (its own card still lists its sample's files).
    if (only ? p.id !== only : !puzzlePlaced(p, hunt)) continue;
    const from = out.length;
    const i = hunt.stops.findIndex((s) => s.id === p.stopId);
    const stop: Stop | undefined = hunt.stops[i];
    const place: PuzzlePlace = { where: stop ? `Checkpoint ${i + 1} · ${stop.name}` : 'Puzzles', ...(stop ? { checkpointId: stop.id } : {}) };
    const variants = puzzleVariants(p, hunt).filter((v) => v.answer || puzzleAnswerOptional(p));
    if (p.kind === 'jigsaw') out.push(...jigsawFiles(p, variants, place, pictures));
    else if (p.kind === 'cipherWheel') out.push(...wheelFiles(p, variants, place));
    else if (p.kind === 'parcel') out.push(...parcelFiles(p, variants, place));
    else if (p.kind === 'tangram') out.push(...tangramFiles(p, variants, place, pictures));
    else if (p.kind === 'scytale') out.push(...scytaleFiles(p, variants, place));
    else if (p.kind === 'sliceform') out.push(...sliceformFiles(p, variants, place));
    else if (p.kind === 'acrostic') out.push(...acrosticFiles(p, variants, place));
    else {
      const kits = gridKits(p, variants);
      const size = `${p.sizeMm} × ${p.sizeMm} mm`;
      for (const kit of kits) {
        const base = `${slug(p.name)}-${slug(kit.v.name)}`;
        out.push(
          p.shareGrids
            ? puzzleFile(place, `${p.name} · grid ${kit.mark} (${kit.v.name})`, gridSvg(p, kit), `${base}-grid.svg`, `${size}. Every table gets one of each grid. Print at 100% on card.`)
            : puzzleFile(place, `${p.name} · ${kit.v.name} grid`, gridSvg(p, kit), `${base}-grid.svg`, `${size}. Print at 100% on white card.`, kit.v.team),
          puzzleFile(place, `${p.name} · ${kit.v.name} mask`, maskSvg(p, kit), `${base}-mask.svg`, `${size} Cricut cut file: outline, ${kit.windows.length} windows${p.hideOrientation ? ' (no markings: players find which way round it goes)' : ' and the triangle'}. Dark, opaque card.`, kit.v.team),
          ...(p.shareGrids ? [puzzleFile(place, `${p.name} · ${kit.v.name} team card`, teamCardSvg(p, kit, stop ? String(i + 1) : undefined), `${base}-card.svg`, '120 × 50 mm. Says which grid is theirs.', kit.v.team)] : []),
        );
      }
    }
    for (const file of out.slice(from)) {
      file.kind = KIND_NAMES[p.kind]; file.puzzleId = p.id;
      // The card the organiser chose for this part, so whoever prints it from a team pack sees it too.
      const own = materialText(p.materials?.[partOfFile(p.kind, file.fileName)]);
      if (own) file.description = `${file.description ? `${file.description} ` : ''}Use: ${own}`;
    }
  }
  return out;
}

/* ---------------- older hunts ---------------- */

const legacyPlayedBy = (p: MadePuzzle, key: string, h: Hunt) => !h.clueSets?.length || !p.playedBy?.length || p.playedBy.includes(key);
const teamRiddles = (p: MadePuzzle) => p.kind === 'gridMask' && !!p.riddles && Object.keys(p.riddles).some((k) => !k.startsWith('kit-'));

/** Whether a hunt still keeps who plays its puzzles, and their answers, on the puzzles (before liftPuzzleTeams). */
export const hasPuzzleTeams = (h: Hunt) => !!h.puzzles?.some((p) => p.playedBy || p.teamAnswers || teamRiddles(p));

/**
 * Move what older hunts kept on each puzzle onto its checkpoint: each version's answer (as the
 * puzzle used to write it), which puzzle each version plays (Stop.puzzleId, and a Builder team's
 * version) and a team card's riddle (card text). Changes the hunt in place; does nothing to a
 * hunt already moved.
 */
export function liftPuzzleTeams(h: Hunt): Hunt {
  if (!hasPuzzleTeams(h)) return h;
  for (const stop of h.stops) {
    const here = puzzlesAt(h, stop.id);
    if (!here.length) continue;
    const old = (key: string) => here.find((p) => legacyPlayedBy(p, key, h));
    // Answers, as the puzzle wrote them into its checkpoint.
    const answerFor = (key: string) => {
      for (const p of here.filter((x) => legacyPlayedBy(x, key, h))) {
        const word = (key ? puzzleWord(p.teamAnswers?.[key] ?? '') : '') || puzzleWord(p.answer);
        if (word) return word;
      }
      return '';
    };
    const prompt = stop.answer?.prompt || 'What word do the windows show?';
    const fromDefault = here.some((p) => legacyPlayedBy(p, '', h));
    const checkpointWord = fromDefault ? answerFor('') : puzzleWord(stop.answer?.value ?? '') ? '' : (h.clueSets ?? []).map((s) => answerFor(s.id)).find(Boolean) ?? '';
    if (checkpointWord) stop.answer = { prompt, value: checkpointWord.toLowerCase(), match: 'exact' };
    const def = puzzleWord(stop.answer?.value ?? '');
    for (const set of h.clueSets ?? []) {
      if (!here.some((p) => legacyPlayedBy(p, set.id, h))) continue;
      const own = answerFor(set.id);
      if (own && own !== def) set.overrides[stop.id] = { ...set.overrides[stop.id], answer: { prompt, value: own.toLowerCase(), match: 'exact' } };
      else if (set.overrides[stop.id]?.answer) delete set.overrides[stop.id].answer;
    }
    // Who plays which.
    const defPuzzle = old('');
    if (!defPuzzle) stop.puzzleId = NO_PUZZLE;
    else if (defPuzzle !== here[0]) stop.puzzleId = defPuzzle.id;
    for (const set of h.clueSets ?? []) {
      const theirs = old(set.id)?.id ?? NO_PUZZLE;
      if (theirs !== (defPuzzle?.id ?? NO_PUZZLE)) (set.overrides[stop.id] ??= {}).puzzleId = theirs;
    }
    // Riddles on team cards.
    for (const p of here) {
      if (p.kind !== 'gridMask' || !p.riddles) continue;
      for (const [k, r] of Object.entries(p.riddles)) {
        if (k.startsWith('kit-') || !r.trim()) continue;
        if (!k) stop.cardText ??= r.trim();
        else { const set = h.clueSets?.find((s) => s.id === k); if (set && legacyPlayedBy(p, k, h)) (set.overrides[stop.id] ??= {}).cardText ??= r.trim(); }
      }
    }
  }
  for (const p of h.puzzles ?? []) {
    // A puzzle kept for later keeps a team's word as its sample.
    if (!puzzleWord(p.answer) && p.teamAnswers) p.answer = Object.values(p.teamAnswers).find((w) => puzzleWord(w)) ?? '';
    delete p.playedBy;
    delete p.teamAnswers;
    if (p.kind === 'gridMask' && p.riddles) {
      for (const k of Object.keys(p.riddles)) if (!k.startsWith('kit-')) delete p.riddles[k];
      if (!Object.keys(p.riddles).length) delete p.riddles;
    }
  }
  if (h.puzzles?.some((p) => puzzlePlaced(p, h))) h.features = { ...h.features, answers: true };
  tidyPuzzleChoices(h);
  return h;
}

// An older hunt, read as if moved (a copy, once per hunt object), so every reader sees one shape.
const liftedCopies = new WeakMap<Hunt, Hunt>();
function lifted(h: Hunt): Hunt {
  if (!hasPuzzleTeams(h)) return h;
  let copy = liftedCopies.get(h);
  if (!copy) liftedCopies.set(h, (copy = liftPuzzleTeams(structuredClone(h))));
  return copy;
}
