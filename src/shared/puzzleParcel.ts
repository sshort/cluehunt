// A folded parcel to make: a card wrapper (cut and scored) with square windows, and an insert card
// per team. One side of the insert shows four symbols (the same for every team); the other, the
// team's letter side, is hidden. Players lay the insert symbol side up on the wrapper with their
// team's symbol under the tick, fold the wrapper round it and turn it over: the windows spell their
// answer, two letters each. Lined up on another symbol, the windows spell a decoy word instead.
//
// The geometry, in mm: the wrapper is a 150 × 225 cross; its central square (25–125 across, 100–200
// down) has the windows and the tick above it at x = 75. The insert is 60 × 100, its top edge on the
// central square's top fold. The windows zigzag, so a flat letter side doesn't give the word away.
// Players read the windows from the back of the folded parcel, where left and right swap: a window
// right of the tick on the wrapper's front shows letters left of the symbol's place on the letter side.
import { CUT, esc, fileSlug, forDesignSpace, n, puzzleFile, rng, type PuzzleBase, type PuzzlePlace, type PuzzleVariant } from './puzzleKit';
import type { PrintableFile } from './types';

export interface ParcelPuzzle extends PuzzleBase {
  kind: 'parcel';
  /** Words the other symbols show, in place of the built-in ones (any separators; letters only). */
  decoys?: string;
}

export const PARCEL_LIMITS = { minAnswer: 3, maxAnswer: 8, maxTeams: 4 } as const;

/** The four symbols, left to right on the symbol side, and each one's drawing (centred near its x, at the top). */
export const PARCEL_SYMBOLS = [
  { key: 'holly', name: 'holly', x: 10, label: 'HOLLY', draw: '<g transform="translate(7 5)"><path d="M0 2Q1 -1 3 1Q5 -1 6 2Q4 3 3 2Q2 3 0 2Z" fill="#24563d"/><circle cx="3" cy="4" r="1" fill="#a93232"/></g>' },
  { key: 'bell', name: 'bell', x: 23, label: 'BELL', draw: '<g transform="translate(20 4)"><path d="M0 5V3Q0 0 3 0Q6 0 6 3V5L7 6H-1Z" fill="#6b4d23"/><circle cx="3" cy="7" r="1" fill="#6b4d23"/></g>' },
  { key: 'mitten', name: 'mitten', x: 37, label: 'MITTEN', draw: '<g transform="translate(29 0)"><path d="M5 10V5Q5 3 7 3Q9 3 9 5V6Q10 4 11 5Q12 6 10 9L9 10Z" fill="#8a3544"/></g>' },
  { key: 'snowflake', name: 'snowflake', x: 50, label: 'SNOW', draw: '<g transform="translate(50 8)" fill="none" stroke="#315c78" stroke-width="0.7"><path d="M0 -4V4 M-4 0H4 M-3 -3L3 3 M3 -3L-3 3"/></g>' },
] as const;

const TICK_X = 75;
/** Each window's centre, across from the tick (on the wrapper's front) and down from the top fold. */
export const PARCEL_WINDOWS = [{ dx: 3, y: 20 }, { dx: -5, y: 40 }, { dx: 5, y: 60 }, { dx: -3, y: 80 }] as const;
const WINDOW = 12;

/** Which symbol is a variant's: the variants in order, holly first. */
export function parcelSymbol(variants: PuzzleVariant[], v: PuzzleVariant) {
  return PARCEL_SYMBOLS[Math.max(0, variants.findIndex((x) => x.key === v.key)) % PARCEL_SYMBOLS.length];
}

/** The letter side's place for a window's letters when a symbol is under the tick. */
const letterX = (symbolX: number, dx: number) => 60 - symbolX - dx;

/** A word as the windows show it: two letters each (the last may have one). */
const pairs = (word: string) => word.match(/.{1,2}/g) ?? [];

// Common words to show under the other symbols, by length; a puzzle's own decoys come first.
const DECOY_WORDS = `
CAT DOG HAT BOX MAP CUP SUN OWL FOX JAM PIE BUS KEY ICE INK
BELL CAKE DOOR GIFT LAMP STAR TREE BOOK COAT DRUM KITE SNOW SOCK TOYS WOOL
APPLE CANDY CAROL CHAIR FROST HOUSE LIGHT PAPER PIANO SCARF SPOON TABLE TOWEL WATCH
BASKET CANDLE COOKIE GARDEN JUMPER KETTLE PARCEL POCKET RIBBON ROBINS SLEIGH TINSEL WINDOW
BLANKET CRACKER CUPCAKE LANTERN PENGUIN PRESENT PUDDING RAINBOW SNOWMAN TRUMPET
CHESTNUT DOORBELL REINDEER SNOWBALL STOCKING SWEETIES TOBOGGAN SLIPPERS
`.trim().split(/\s+/);

/** Two-letter pieces of the decoy words, for the filler rows. */
const FILLER = [...new Set(DECOY_WORDS.flatMap((w) => pairs(w).filter((x) => x.length === 2)))];

/** The words the other symbols show for a variant: never any variant's answer, and not repeated. */
export function parcelDecoys(p: ParcelPuzzle, variants: PuzzleVariant[], v: PuzzleVariant): Map<string, string> {
  const len = v.answer.length;
  const answers = new Set(variants.map((x) => x.answer));
  const own = (p.decoys ?? '').toUpperCase().split(/[^A-Z]+/).filter((w) => w.length === len);
  const rand = rng(`${p.seed}:${v.key}:decoys`);
  const builtIn = DECOY_WORDS.filter((w) => w.length === len).map((w) => [rand(), w] as const).sort((a, b) => a[0] - b[0]).map(([, w]) => w);
  const pool = [...new Set([...own, ...builtIn])].filter((w) => !answers.has(w));
  const mine = parcelSymbol(variants, v);
  const out = new Map<string, string>();
  for (const s of PARCEL_SYMBOLS) {
    if (s.key === mine.key) continue;
    // Run out of words: random letters, still not an answer.
    let word = pool.shift();
    while (!word || answers.has(word)) word = Array.from({ length: len }, () => String.fromCharCode(65 + Math.floor(rand() * 26))).join('');
    out.set(s.key, word);
  }
  return out;
}

/** What each window row shows under each symbol, for a variant's letter side. */
export function parcelLetters(p: ParcelPuzzle, variants: PuzzleVariant[], v: PuzzleVariant): { x: number; y: number; text: string }[] {
  const decoys = parcelDecoys(p, variants, v);
  const mine = parcelSymbol(variants, v);
  const out: { x: number; y: number; text: string }[] = [];
  const rows = pairs(v.answer).length;
  for (const s of PARCEL_SYMBOLS) {
    const word = s.key === mine.key ? v.answer : decoys.get(s.key)!;
    pairs(word).forEach((pair, k) => out.push({ x: letterX(s.x, PARCEL_WINDOWS[k].dx), y: PARCEL_WINDOWS[k].y, text: pair }));
  }
  // Rows of pairs between the window rows, so the flat side doesn't read as words. They're pieces
  // of real words: random letters (QX, ZJ) would make the real pairs stand out.
  const rand = rng(`${p.seed}:${v.key}:filler`);
  const pair = () => FILLER[Math.floor(rand() * FILLER.length)];
  for (let k = 0; k < rows; k++) for (const x of [6, 16, 26, 36, 46, 55]) out.push({ x, y: PARCEL_WINDOWS[k].y + 10, text: pair() });
  return out;
}

/** What the windows show with a symbol under the tick: the player's side, for tests and the preview. */
export function parcelRead(p: ParcelPuzzle, variants: PuzzleVariant[], v: PuzzleVariant, symbolKey: string): string {
  const s = PARCEL_SYMBOLS.find((x) => x.key === symbolKey)!;
  const letters = parcelLetters(p, variants, v);
  return pairs(v.answer).map((_, k) => {
    const [x, y] = [letterX(s.x, PARCEL_WINDOWS[k].dx), PARCEL_WINDOWS[k].y];
    // In the window: within half its width of its centre.
    return letters.find((l) => l.y === y && Math.abs(l.x - x) < WINDOW / 2 - 1)?.text ?? '?';
  }).join('');
}

const svgOpen = (w: number, h: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">`;
const SCORE = 'fill="none" stroke="#0050d0" stroke-width="0.25" stroke-dasharray="2 1"';

/** The wrapper: one for every team. Red cuts (outline and windows), blue dashes score (the folds and the tick). */
export function parcelWrapperSvg(p: ParcelPuzzle, letters: number): string {
  const windows = PARCEL_WINDOWS.slice(0, Math.ceil(letters / 2)).map((w) => {
    const [x, y] = [TICK_X + w.dx - WINDOW / 2, 100 + w.y - WINDOW / 2];
    return `<path d="M${n(x)} ${n(y)}H${n(x + WINDOW)}V${n(y + WINDOW)}H${n(x)}Z" ${CUT}/>`;
  });
  return `${svgOpen(150, 225)}
<g id="CUT">
<path d="M25 0H125V100H150V200H125V225H25V200H0V100H25Z" ${CUT}/>
${windows.join('\n')}
</g>
<g id="SCORE">
<path d="M25 100H125 M25 200H125 M25 100V200 M125 100V200 M${TICK_X} 94V100" ${SCORE}/>
</g>
<text x="75" y="60" font-size="3" text-anchor="middle" font-family="Arial, sans-serif" fill="#999">${esc(p.name)} · wrapper</text>
</svg>`;
}

/** The symbol side: the same for every team. */
export function parcelSymbolsSvg(): string {
  return `${svgOpen(60, 100)}
<rect width="60" height="100" fill="#fffdf5"/>
<rect x="0.5" y="0.5" width="59" height="99" fill="none" stroke="#152d26" stroke-width="0.5"/>
<g fill="#152d26" font-family="Arial, sans-serif" font-size="2.3" text-anchor="middle">
${PARCEL_SYMBOLS.map((s) => `<text x="${s.x}" y="21">${s.label}</text>`).join('\n')}
</g>
${PARCEL_SYMBOLS.map((s) => s.draw).join('\n')}
</svg>`;
}

/** A variant's letter side: glued behind a symbol side, it makes that team's insert card. */
export function parcelLettersSvg(p: ParcelPuzzle, variants: PuzzleVariant[], v: PuzzleVariant): string {
  return `${svgOpen(60, 100)}
<rect width="60" height="100" fill="#fffdf5"/>
<rect x="0.5" y="0.5" width="59" height="99" fill="none" stroke="#152d26" stroke-width="0.5"/>
<g fill="#152d26" font-family="Arial, sans-serif" font-size="4.2" font-weight="700" text-anchor="middle" dominant-baseline="middle">
${parcelLetters(p, variants, v).map((l) => `<text x="${n(l.x)}" y="${n(l.y)}">${l.text}</text>`).join('\n')}
</g>
<text x="30" y="97" font-size="2" text-anchor="middle" font-family="Arial, sans-serif" fill="#bbb">${esc(`${p.name} · ${v.name}`)}</text>
</svg>`;
}

export function parcelProblem(_p: ParcelPuzzle, variants: PuzzleVariant[]): string | null {
  if (variants.length > PARCEL_LIMITS.maxTeams) return `a parcel has ${PARCEL_LIMITS.maxTeams} symbols, so at most ${PARCEL_LIMITS.maxTeams} teams can play it.`;
  for (const v of variants) {
    if (v.answer.length < PARCEL_LIMITS.minAnswer || v.answer.length > PARCEL_LIMITS.maxAnswer) return `${v.name}’s answer needs ${PARCEL_LIMITS.minAnswer}–${PARCEL_LIMITS.maxAnswer} letters (the wrapper has up to four windows, two letters each).`;
  }
  // Every team folds the same wrapper, so the same windows.
  if (new Set(variants.map((v) => Math.ceil(v.answer.length / 2))).size > 1) return 'every team’s answer needs the same number of windows (the same length, give or take one letter): they all fold the same wrapper.';
  return null;
}

export function parcelFiles(p: ParcelPuzzle, variants: PuzzleVariant[], place: PuzzlePlace): PrintableFile[] {
  if (!variants.length) return [];
  const slug = fileSlug(p.name);
  const longest = Math.max(...variants.map((v) => v.answer.length));
  return [
    puzzleFile(place, `${p.name} · wrapper (cut and score)`, parcelWrapperSvg(p, longest), `${slug}-wrapper.svg`,
      '150 × 225 mm Cricut cut-and-score file, one per team, from smooth opaque cardstock (about 216 gsm). For a parcel that looks wrapped, use card patterned on one side, pattern side down on the mat: '
      + 'the Cricut scores the plain side, which goes inside, and the pattern ends up outside. In Design Space keep it at 150 × 225 mm, '
      + 'ungroup it, set the red CUT layer to Basic Cut and the blue dashed SCORE layer to Score (scoring stylus or wheel), and Attach them so the folds and the short tick stay in place. '
      + 'Hide or delete the grey label: uploaded text would be cut. Check every window is cut right out, then fold along the score lines before handing it out.'),
    // The inserts are printed on an inkjet (Make it's Print button), or from Design Space as PNGs:
    // Design Space can't use an SVG's text. Print Then Cut then cuts each card out round its edge.
    forDesignSpace(puzzleFile(place, `${p.name} · insert card: symbol side`, parcelSymbolsSvg(), `${slug}-symbols.svg`,
      `60 × 100 mm print, the same for every team: print one per team at 100% (no “fit to page”) on opaque white matte 120–160 gsm paper or card. `
      + `Glue it back to back with that team’s letter side (plain backs together, top edges level, both printed sides facing out), then trim to the border. Hand it out symbol side up.`)),
    ...variants.map((v) => forDesignSpace(puzzleFile(place, `${p.name} · ${v.name} insert card: letter side (${parcelSymbol(variants, v).name})`, parcelLettersSvg(p, variants, v), `${slug}-${fileSlug(v.name)}-letters.svg`,
      `60 × 100 mm print for ${v.name} only: print it at 100% (no “fit to page”) on opaque white matte 120–160 gsm paper or card and keep it out of sight. `
      + `Glue it back to back with a symbol side (plain backs together, top edges level) and trim to the border; check the letters don’t show through. `
      + `The symbol for ${v.name} is the ${parcelSymbol(variants, v).name}: with it under the wrapper’s tick, folded and turned over, the windows read ${v.answer || 'the answer'}. Tell the team its symbol in its clue.`, v.team))),
  ];
}
