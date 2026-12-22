// A folded parcel to make: a card wrapper (cut and scored) with square windows, and a square insert
// card per team. One side of the insert shows four symbols, one in each corner, unlabelled and the
// same for every team: only the team's clue says which is theirs. The other, the letter side, is hidden. Players lay the insert symbol side up on the
// wrapper's central square, turned so their symbol is in the corner with the scored corner mark, fold
// the wrapper round it and turn it over: the windows spell their answer, two letters each. Turned to
// another symbol, the windows spell a decoy word instead.
//
// The insert is a 97 mm square in the wrapper's 100 mm central square: too snug to slide, so there are
// just four ways to lay it, with nothing showing in between. Each way's word is printed turned to
// suit, so it reads upright in the windows, and no letter ever sits near a window in another way.
//
// Coordinates: the wrapper is a 150 × 225 cross; its central square is 25–125 across, 100–200 down.
// Windows are placed as seen from outside the folded parcel (where left and right swap), measured
// from the square's centre. The card's letter side is seen from outside through the windows: turning
// the card by r (clockwise, seen from inside) turns what's seen from outside by −r. So a word that
// reads in the windows with the card turned r is printed on the letter side turned by r.
//
// Wrappers already cut (before the square insert) have the old windows and a tick at the middle of
// the square's top edge instead of the L. Their windows look the same turned half way round, so only
// two of the four turns can show different words: there, two symbols, on the middles of the top and
// right edges, the team's own at the tick (two teams at most).
import { CUT, esc, fileSlug, forDesignSpace, n, puzzleFile, rng, type PuzzleBase, type PuzzlePlace, type PuzzleVariant } from './puzzleKit';
import type { PrintableFile } from './types';

export interface ParcelPuzzle extends PuzzleBase {
  kind: 'parcel';
  /** Words the other symbols show, in place of the built-in ones (any separators; letters only). */
  decoys?: string;
  /**
   * For wrappers already cut before the square insert (the bundled Christmas kit's, with the tick and
   * zigzag windows): fit the insert cards to those. Unset: the current wrapper.
   */
  cutWrappers?: boolean;
}

export const PARCEL_LIMITS = { minAnswer: 3, maxAnswer: 8, maxTeams: 4 } as const;

/** The insert card's side, mm: 1.5 mm short of the central square all round, so it can't slide. */
export const PARCEL_CARD = 97;
const SQUARE = 100;
const WINDOW = 12;

/**
 * The four symbols, each in its own corner of the symbol side, and the turn (degrees clockwise, seen
 * from inside) that puts that corner in the square's marked corner (top left, seen from inside).
 * `draw` is centred on (0, 0), about 8 mm across.
 */
export const PARCEL_SYMBOLS = [
  // Drawn to be recognised without a name (the card has none): spiky leaves and berries, a bell with
  // its clapper, a mitten with its thumb and cuff, a six-armed flake with its twigs.
  { key: 'holly', name: 'holly', label: 'HOLLY', corner: 'tl', turn: 0, draw: '<g transform="scale(0.52)"><path d="M0 0Q2 -2.2 4 -1.4Q5 -3.4 7 -2.6Q8 -4.6 10.5 -3.6Q9 -1.6 10 0Q8 0.4 7 2Q5 1.2 4 2.4Q2 1.2 0 0Z" fill="#2e6b3f"/><path d="M0 0Q-2 -2.2 -4 -1.4Q-5 -3.4 -7 -2.6Q-8 -4.6 -10.5 -3.6Q-9 -1.6 -10 0Q-8 0.4 -7 2Q-5 1.2 -4 2.4Q-2 1.2 0 0Z" fill="#24563d"/><circle cx="-1.4" cy="1.8" r="1.6" fill="#b3202a"/><circle cx="1.5" cy="2" r="1.6" fill="#c62828"/><circle cx="0" cy="-0.5" r="1.6" fill="#a31d1d"/></g>' },
  { key: 'bell', name: 'bell', label: 'BELL', corner: 'tr', turn: 270, draw: '<g fill="#b8862b"><circle cy="-4" r="0.7"/><path d="M-3.3 2.4C-3.3 -1 -2.4 -3.5 0 -3.5C2.4 -3.5 3.3 -1 3.3 2.4L4.4 3.4H-4.4Z"/><circle cy="4.3" r="0.9" fill="#7a5718"/></g>' },
  { key: 'mitten', name: 'mitten', label: 'MITTEN', corner: 'br', turn: 180, draw: '<g fill="#a8323f"><path d="M-2.4 2.4V-1.6Q-2.4 -4.3 0.2 -4.3Q2.7 -4.3 2.7 -1.6V2.4Z"/><path d="M-2.3 0.9L-3.9 -0.9Q-4.7 -2.1 -3.7 -2.7Q-3 -3 -2.3 -2.1Z"/><rect x="-2.9" y="2.2" width="6.1" height="2" rx="0.5" fill="#f3e9da" stroke="#a8323f" stroke-width="0.4"/></g>' },
  { key: 'snowflake', name: 'snowflake', label: 'SNOW', corner: 'bl', turn: 90, draw: '<path d="M0 0L0 -4.5M0 -2.48L1.01 -3.56M0 -2.48L-1.01 -3.56M0 0L3.9 -2.25M2.14 -1.24L3.59 -0.9M2.14 -1.24L2.58 -2.66M0 0L3.9 2.25M2.14 1.24L2.58 2.66M2.14 1.24L3.59 0.9M0 0L0 4.5M0 2.48L-1.01 3.56M0 2.48L1.01 3.56M0 0L-3.9 2.25M-2.14 1.24L-3.59 0.9M-2.14 1.24L-2.58 2.66M0 0L-3.9 -2.25M-2.14 -1.24L-2.58 -2.66M-2.14 -1.24L-3.59 -0.9" fill="none" stroke="#315c78" stroke-width="0.7" stroke-linecap="round"/>' },
] as const;

type Placed = { key: string; name: string; label: string; corner: string; turn: number; draw: string };

/** The symbols a parcel uses, each placed: all four in the corners, or two at the edges for wrappers already cut. */
export function parcelSymbols(p: ParcelPuzzle): readonly Placed[] {
  return p.cutWrappers ? [{ ...PARCEL_SYMBOLS[0], corner: 't', turn: 0 }, { ...PARCEL_SYMBOLS[1], corner: 'r', turn: 270 }] : PARCEL_SYMBOLS;
}

/** Most teams a parcel can have: one per symbol. */
export const parcelMaxTeams = (p: ParcelPuzzle) => parcelSymbols(p).length;

/** Where a team's symbol goes on the wrapper, in words. */
export const parcelMark = (p: ParcelPuzzle) => p.cutWrappers ? 'at the wrapper’s scored tick' : 'in the wrapper’s marked corner';

/**
 * Each window's centre, seen from outside the folded parcel, from the central square's centre (mm,
 * y down), top to bottom. Chosen so that in each of the four turns every other word's letters stay
 * at least 11.5 mm (across or down) from every window: a card shifted a millimetre shows nothing stray.
 */
export const PARCEL_WINDOWS = [{ x: -4, y: -24 }, { x: 8, y: -4 }, { x: -8, y: 16 }, { x: 0, y: 36 }] as const;

/**
 * The old wrapper's windows, the same way (the tick was at x = 75, the windows
 * 3 and 5 mm either side of it, 20 mm apart from 20 mm below the top fold). Turned a quarter, every
 * other word's letters stay 15 mm from them; turned a half, they land on each other.
 */
export const PARCEL_OLD_WINDOWS = [{ x: -3, y: -30 }, { x: 5, y: -10 }, { x: -5, y: 10 }, { x: 3, y: 30 }] as const;

/** The windows a parcel's wrapper has. */
export const parcelWindows = (p: ParcelPuzzle): readonly { x: number; y: number }[] => p.cutWrappers ? PARCEL_OLD_WINDOWS : PARCEL_WINDOWS;

/** Which symbol is a variant's: the variants in order, holly first. */
export function parcelSymbol(variants: PuzzleVariant[], v: PuzzleVariant) {
  return PARCEL_SYMBOLS[Math.max(0, variants.findIndex((x) => x.key === v.key)) % PARCEL_SYMBOLS.length];
}

/** A point turned `deg` clockwise (y down) about the origin. */
export function turnPoint(p: { x: number; y: number }, deg: number): { x: number; y: number } {
  const r = (deg * Math.PI) / 180;
  const [c, s] = [Math.round(Math.cos(r)), Math.round(Math.sin(r))]; // quarter turns only
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

/** Where a window's letters go on the letter side (from its centre) for a turn, and how they're turned. */
const letterPlace = (w: { x: number; y: number }, turn: number) => ({ ...turnPoint(w, turn), turn });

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

/** Two-letter pieces of the decoy words, for the filler. */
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
  for (const s of parcelSymbols(p)) {
    if (s.key === mine.key) continue;
    // Run out of words: random letters, still not an answer.
    let word = pool.shift();
    while (!word || answers.has(word)) word = Array.from({ length: len }, () => String.fromCharCode(65 + Math.floor(rand() * 26))).join('');
    out.set(s.key, word);
  }
  return out;
}

/** How far a filler pair, or another turn's letters, must stay from any window's letters (across or down). */
export const PARCEL_CLEAR = 11.5;
const far = (a: { x: number; y: number }, b: { x: number; y: number }, d: number) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) >= d;

/**
 * What a variant's letter side shows, from the card's centre: each symbol's word in the places its
 * turn puts under the windows, turned to read upright there; then filler pairs wherever no window
 * ever reaches, at random turns, so the flat side reads as a jumble.
 */
export function parcelLetters(p: ParcelPuzzle, variants: PuzzleVariant[], v: PuzzleVariant): { x: number; y: number; turn: number; text: string }[] {
  const decoys = parcelDecoys(p, variants, v);
  const mine = parcelSymbol(variants, v);
  const out: { x: number; y: number; turn: number; text: string }[] = [];
  const windows = parcelWindows(p);
  for (const s of parcelSymbols(p)) {
    const word = s.key === mine.key ? v.answer : decoys.get(s.key)!;
    pairs(word).forEach((pair, k) => out.push({ ...letterPlace(windows[k], s.turn), text: pair }));
  }
  // Filler: pieces of real words (random letters like QX would make the real pairs stand out).
  const rand = rng(`${p.seed}:${v.key}:filler`);
  const reach = parcelSymbols(p).flatMap((s) => windows.map((w) => turnPoint(w, s.turn)));
  const edge = PARCEL_CARD / 2 - 6;
  for (let y = -edge; y <= edge; y += 9) for (let x = -edge; x <= edge; x += 9) {
    const at = { x: n(x), y: n(y) };
    // Clear of the team's name at the middle of each edge.
    if ((Math.abs(at.x) < 15 && Math.abs(at.y) > edge - 3) || (Math.abs(at.y) < 15 && Math.abs(at.x) > edge - 3)) continue;
    if (reach.every((r) => far(r, at, PARCEL_CLEAR + 0.5)) && out.every((o) => far(o, at, 8))) out.push({ ...at, turn: [0, 90, 180, 270][Math.floor(rand() * 4)], text: FILLER[Math.floor(rand() * FILLER.length)] });
  }
  return out;
}

/**
 * What the windows show with a symbol in the marked corner: worked out as the card is folded (the
 * letter side's places seen from outside), for tests and the preview. A pair reads only when it's in
 * the window and upright there.
 */
export function parcelRead(p: ParcelPuzzle, variants: PuzzleVariant[], v: PuzzleVariant, symbolKey: string): string {
  const s = parcelSymbols(p).find((x) => x.key === symbolKey)!;
  const letters = parcelLetters(p, variants, v);
  const windows = parcelWindows(p);
  // Seen from outside, the card's letter side is turned by −turn: a letter at L shows at turn(L, −turn), turned (L.turn − turn).
  return pairs(v.answer).map((_, k) => {
    const w = windows[k];
    const seen = letters.filter((l) => { const at = turnPoint(l, -s.turn); return Math.abs(at.x - w.x) < WINDOW / 2 && Math.abs(at.y - w.y) < WINDOW / 2; });
    return seen.length === 1 && (seen[0].turn - s.turn + 360) % 360 === 0 ? seen[0].text : '?';
  }).join('');
}

const svgOpen = (w: number, h: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">`;
const SCORE = 'fill="none" stroke="#0050d0" stroke-width="0.25" stroke-dasharray="2 1"';

/** A window's place on the wrapper, as cut (its inside face up): left and right swap from outside. */
const windowOnWrapper = (w: { x: number; y: number }) => ({ x: 25 + SQUARE / 2 - w.x, y: 100 + SQUARE / 2 + w.y });

/**
 * The wrapper: one for every team. Red cuts (outline and windows), blue dashes score (the folds, and
 * an L in the central square's top-left corner, seen from inside: the corner the team's symbol goes in;
 * for wrappers already cut, the old tick above the middle of its top edge).
 */
export function parcelWrapperSvg(p: ParcelPuzzle, letters: number): string {
  const mark = p.cutWrappers ? 'M75 94V100' : 'M29 112V104H37';
  const windows = parcelWindows(p).slice(0, Math.ceil(letters / 2)).map((w) => {
    const c = windowOnWrapper(w);
    const [x, y] = [c.x - WINDOW / 2, c.y - WINDOW / 2];
    return `<path d="M${n(x)} ${n(y)}H${n(x + WINDOW)}V${n(y + WINDOW)}H${n(x)}Z" ${CUT}/>`;
  });
  return `${svgOpen(150, 225)}
<g id="CUT">
<path d="M25 0H125V100H150V200H125V225H25V200H0V100H25Z" ${CUT}/>
${windows.join('\n')}
</g>
<g id="SCORE">
<path d="M25 100H125 M25 200H125 M25 100V200 M125 100V200 ${mark}" ${SCORE}/>
</g>
<text x="75" y="60" font-size="3" text-anchor="middle" font-family="Arial, sans-serif" fill="#999">${esc(p.name)} · wrapper</text>
</svg>`;
}

/** Each corner's symbol centre on the symbol side (from its top-left). */
const CORNER_AT: Record<string, { x: number; y: number }> = {
  tl: { x: 13, y: 12 }, tr: { x: PARCEL_CARD - 13, y: 12 }, br: { x: PARCEL_CARD - 13, y: PARCEL_CARD - 12 }, bl: { x: 13, y: PARCEL_CARD - 12 },
  t: { x: PARCEL_CARD / 2, y: 16 }, r: { x: PARCEL_CARD - 16, y: PARCEL_CARD / 2 }, // the middles of edges, for wrappers already cut
};

/**
 * The team's name along each of a side's four edges, each reading out from its own edge, so it
 * doesn't say which way up the card is: one name upright one way round would point at the
 * holly's, the first team's. No TOP mark either, for the same reason: the gluing steps say how
 * to keep the two sides the right way round (a pencilled arrow on each plain back).
 */
const edgeNames = (name: string) => {
  const c = PARCEL_CARD / 2;
  const at = PARCEL_CARD - 2.6;
  return `<g font-size="2" text-anchor="middle" dominant-baseline="middle" font-family="Arial, sans-serif" fill="#bbb">
${[[c, at, 0], [c, 2.6, 180], [2.6, c, 90], [at, c, 270]].map(([x, y, r]) => `<text transform="translate(${x} ${y}) rotate(${r})">${esc(name)}</text>`).join('\n')}
</g>`;
};

/**
 * A team's symbol side: the symbols, each upright when its place is at the wrapper's mark. Pictures
 * only, and nothing marks the team's own: which is theirs is the clue's to tell (a riddle, say).
 * No words at all: any text reads upright one way round, the holly's, which would give that away.
 * So every team's symbol side is the same, and any of them goes with any letter side.
 */
export function parcelSymbolsSvg(p: ParcelPuzzle, _variants: PuzzleVariant[], _v: PuzzleVariant): string {
  return `${svgOpen(PARCEL_CARD, PARCEL_CARD)}
<rect width="${PARCEL_CARD}" height="${PARCEL_CARD}" fill="#fffdf5"/>
<rect x="0.5" y="0.5" width="${PARCEL_CARD - 1}" height="${PARCEL_CARD - 1}" fill="none" stroke="#152d26" stroke-width="0.5"/>
${parcelSymbols(p).map((s) => {
    const at = CORNER_AT[s.corner];
    // Turned back by the corner's turn, so it's upright once that corner is in the marked one. Drawn
    // half as big again as `draw`, about 12 mm across: with no label, the picture alone must say what it is.
    return `<g id="symbol-${s.key}" transform="translate(${at.x} ${at.y}) rotate(${-s.turn})">
<g transform="scale(1.5)">${s.draw}</g>
</g>`;
  }).join('\n')}
</svg>`;
}

// Wrapping patterns to print on plain card before the wrapper is cut from it, printed side down so
// the pattern ends up outside. A sheet fills A4's printable area (the Print button's 10 mm margins,
// 190 × 277 mm) less a little, so the 150 × 225 wrapper in the middle of the sheet lands on the
// pattern whichever way the sheet is turned over onto the mat.
export const PARCEL_PATTERN_MM = { w: 186, h: 270 } as const;

/** A five-pointed star centred on (cx, cy), `r` to its points. */
const star = (cx: number, cy: number, r: number) => `M${Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5;
  const rr = i % 2 ? r * 0.42 : r;
  return `${n(cx + rr * Math.cos(a))} ${n(cy + rr * Math.sin(a))}`;
}).join('L')}Z`;

/** A six-armed snowflake centred on (cx, cy), `r` to the tips of its arms. */
const flake = (cx: number, cy: number, r: number) => Array.from({ length: 6 }, (_, i) => {
  const a = (i * Math.PI) / 3;
  const [dx, dy] = [Math.cos(a), Math.sin(a)];
  const [bx, by] = [cx + dx * r * 0.6, cy + dy * r * 0.6];
  const twig = (t: number) => `M${n(bx)} ${n(by)}L${n(bx + r * 0.3 * Math.cos(a + t))} ${n(by + r * 0.3 * Math.sin(a + t))}`;
  return `M${n(cx)} ${n(cy)}L${n(cx + dx * r)} ${n(cy + dy * r)}${twig(0.7)}${twig(-0.7)}`;
}).join('');

/** A holly sprig: two leaves and three berries, at (x, y), turned by `deg`. */
const holly = (x: number, y: number, deg: number) => `<g transform="translate(${x} ${y}) rotate(${deg})">
<path d="M0 0Q2 -2.2 4 -1.4Q5 -3.4 7 -2.6Q8 -4.6 10.5 -3.6Q9 -1.6 10 0Q8 0.4 7 2Q5 1.2 4 2.4Q2 1.2 0 0Z" fill="#2e6b3f"/>
<path d="M0 0Q-2 -2.2 -4 -1.4Q-5 -3.4 -7 -2.6Q-8 -4.6 -10.5 -3.6Q-9 -1.6 -10 0Q-8 0.4 -7 2Q-5 1.2 -4 2.4Q-2 1.2 0 0Z" fill="#24563d"/>
<circle cx="-1.2" cy="1.6" r="1.4" fill="#b3202a"/><circle cx="1.3" cy="1.8" r="1.4" fill="#c62828"/><circle cx="0" cy="-0.4" r="1.4" fill="#a31d1d"/>
</g>`;

/** Each pattern: its name, and a tile (w × h mm) repeated over the sheet. */
export const PARCEL_PATTERNS = [
  { key: 'candy-stripe', name: 'candy stripe', w: 12, h: 12, tile: '<rect width="12" height="12" fill="#fdf8f2"/><rect width="6" height="12" fill="#c62828"/>', turn: 45 },
  { key: 'polka-dot', name: 'green polka dot', w: 12, h: 12, tile: '<rect width="12" height="12" fill="#1f6b45"/><circle cx="3" cy="3" r="1.7" fill="#fdf8f2"/><circle cx="9" cy="9" r="1.7" fill="#fdf8f2"/>' },
  { key: 'kraft-snowflake', name: 'kraft snowflakes', w: 30, h: 30, tile: `<rect width="30" height="30" fill="#c8a27a"/><path d="${flake(8, 8, 5.5)}${flake(23, 22, 4)}" fill="none" stroke="#fffdf5" stroke-width="0.7" stroke-linecap="round"/><circle cx="23" cy="7" r="0.8" fill="#fffdf5"/><circle cx="7" cy="23" r="0.8" fill="#fffdf5"/>` },
  { key: 'gold-stars', name: 'gold stars on navy', w: 24, h: 24, tile: `<rect width="24" height="24" fill="#1d2b53"/><path d="${star(6, 6, 3.6)}${star(18, 17, 2.4)}" fill="#e0b23c"/><circle cx="18" cy="5" r="0.6" fill="#f3e3b0"/><circle cx="5" cy="18" r="0.6" fill="#f3e3b0"/>` },
  { key: 'tartan', name: 'red tartan', w: 24, h: 24, tile: '<rect width="24" height="24" fill="#b3202a"/><g fill="#1f3d2b" opacity="0.55"><rect x="4" width="8" height="24"/><rect y="4" width="24" height="8"/></g><g fill="#152d26" opacity="0.5"><rect x="7" width="2" height="24"/><rect y="7" width="24" height="2"/></g><g fill="#f2d16b" opacity="0.8"><rect x="17.6" width="0.8" height="24"/><rect y="17.6" width="24" height="0.8"/></g>' },
  // Each sprig stays inside its tile: a pattern clips at the tile's edge.
  { key: 'holly', name: 'holly on cream', w: 44, h: 44, tile: `<rect width="44" height="44" fill="#fbf6ea"/>${holly(12, 12, -20)}${holly(32, 33, 25)}<circle cx="33" cy="11" r="0.9" fill="#c62828"/><circle cx="11" cy="33" r="0.9" fill="#c62828"/>` },
] as const;

export type ParcelPatternKey = (typeof PARCEL_PATTERNS)[number]['key'];

/** A sheet of one wrapping pattern, PARCEL_PATTERN_MM, edge to edge: nothing on it but the pattern. */
export function parcelPatternSvg(key: ParcelPatternKey): string {
  const pat = PARCEL_PATTERNS.find((x) => x.key === key)!;
  const { w, h } = PARCEL_PATTERN_MM;
  const turn = 'turn' in pat ? ` patternTransform="rotate(${pat.turn})"` : '';
  return `${svgOpen(w, h)}
<defs><pattern id="wrap-${pat.key}" width="${pat.w}" height="${pat.h}" patternUnits="userSpaceOnUse"${turn}>${pat.tile}</pattern></defs>
<rect width="${w}" height="${h}" fill="url(#wrap-${pat.key})"/>
</svg>`;
}

/** A variant's letter side: glued behind its symbol side, it makes that team's insert card. */
export function parcelLettersSvg(p: ParcelPuzzle, variants: PuzzleVariant[], v: PuzzleVariant): string {
  const c = PARCEL_CARD / 2;
  return `${svgOpen(PARCEL_CARD, PARCEL_CARD)}
<rect width="${PARCEL_CARD}" height="${PARCEL_CARD}" fill="#fffdf5"/>
<rect x="0.5" y="0.5" width="${PARCEL_CARD - 1}" height="${PARCEL_CARD - 1}" fill="none" stroke="#152d26" stroke-width="0.5"/>
<g fill="#152d26" font-family="Arial, sans-serif" font-size="4.2" font-weight="700" text-anchor="middle" dominant-baseline="middle">
${parcelLetters(p, variants, v).map((l) => `<text transform="translate(${n(c + l.x)} ${n(c + l.y)}) rotate(${l.turn})">${l.text}</text>`).join('\n')}
</g>
${edgeNames(v.name)}
</svg>`;
}

/** The drawing inside one of our SVGs, to put in another. */
const inside = (svg: string) => svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'));

export interface GluePicture { title: string; text: string; svg: string }

/**
 * Pictures of which way round an insert's two sides are glued, drawn from the print files themselves.
 * The sides meet like the pages of a closing book, so both tops are the same edge and left and right
 * swap: the symbol at the top left of the symbol side is behind the top right of the letter side.
 * For the organiser only: each letter side has its team's answer ringed.
 */
export function parcelGluePictures(p: ParcelPuzzle, variants: PuzzleVariant[], teams: PuzzleVariant[]): GluePicture[] {
  if (!teams.length) return [];
  const [W, M, T] = [133, 18, 20]; // the picture's side, and the card's place in it
  const c = PARCEL_CARD / 2;
  const label = (x: number, y: number, text: string, size = 5) => `<text x="${n(x)}" y="${n(y)}" font-size="${size}" font-weight="700" text-anchor="middle" font-family="Arial, sans-serif" fill="#1F4A36">${esc(text)}</text>`;
  const up = (x: number, y: number, len: number) => `<path d="M${n(x)} ${n(y)}V${n(y - len)}M${n(x - 3)} ${n(y - len + 3.5)}L${n(x)} ${n(y - len)}L${n(x + 3)} ${n(y - len + 3.5)}" fill="none" stroke="#1F4A36" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`;
  const card = (body: string, extra = '') => `${svgOpen(W, W)}
${up(M + c - 13, 16, 11)}${label(M + c + 4, 13, 'TOP', 7)}
<g transform="translate(${M} ${T})">${body}</g>${extra}
</svg>`;
  const symbols = parcelSymbols(p);
  const first = symbols[0]; // the holly: upright, and at the top, when the card is the right way up
  const where = p.cutWrappers ? 'in the middle of the top edge' : 'at the top left';
  const out: GluePicture[] = [{
    title: 'Symbol side',
    text: `This way up: the ${first.name} ${where}, upright. It’s the same for every team.`,
    svg: card(inside(parcelSymbolsSvg(p, variants, teams[0]))),
  }];
  for (const v of teams) {
    const mine = symbols.find((s) => s.key === parcelSymbol(variants, v).key)!;
    const rings = parcelAnswerPlaces(p, variants, v);
    const letters = inside(parcelLettersSvg(p, variants, v));
    // Rings go under the letters, over the card.
    const at = letters.indexOf('<g fill=');
    const ringed = `${letters.slice(0, at)}${rings.map((r) => `<circle cx="${n(c + r.x)}" cy="${n(c + r.y)}" r="5.6" fill="#ffd84d" stroke="#8a5a00" stroke-width="0.6"/>`).join('')}${letters.slice(at)}`;
    // Each symbol beside the place it's behind: left and right swapped.
    const behind = symbols.map((s) => {
      const q = CORNER_AT[s.corner];
      const x = M + PARCEL_CARD - q.x;
      const side = s.corner === 't' ? { x: x + 24, y: T - 9 } : { x: x < M + c ? M - 9 : M + PARCEL_CARD + 9, y: T + q.y };
      return `<g transform="translate(${n(side.x)} ${n(side.y)})">${s.draw}</g>`;
    }).join('');
    const lie = { 0: 'upright', 90: 'on their side, reading downwards', 180: 'upside down', 270: 'on their side, reading upwards' }[mine.turn]!;
    out.push({
      title: `${v.name}: letter side`,
      text: `This way up: the ringed letters are ${lie}${mine.turn ? ` (that’s right for the ${mine.name})` : ''}, and spell ${v.answer}. The symbols outside the card show what’s behind each ${p.cutWrappers ? 'edge' : 'corner'} once it’s glued.`,
      svg: card(ringed, behind),
    });
  }
  const back = (x: number, text: string, y = 46) => `<rect x="${x}" y="${y}" width="56" height="56" fill="#fff" stroke="#152d26" stroke-width="0.7"/>${up(x + 28, y + 38, 26)}${label(x + 28, y + 49, text, 5.4)}`;
  out.push({
    title: 'Glue them',
    text: 'Lay both printed side down, side by side, tops away from you, and pencil an arrow to the top on each plain back. Glue one back and close them like a book: the arrows end up together inside, pointing the same way.',
    svg: `${svgOpen(W, W)}
${back(8, 'symbols’ back')}${back(69, 'letters’ back')}
<path d="M66.5 40V108" stroke="#8a5a00" stroke-width="0.8" stroke-dasharray="3 2"/>
<path d="M36 38C44 14 89 14 97 36M91.5 32.5L97 36.6L99.6 30.2" fill="none" stroke="#8a5a00" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
${label(66.5, 118, 'close like a book', 6)}
</svg>`,
  });
  return out;
}

/** Where a team's own answer is on its letter side, from the card's centre, in reading order. */
export function parcelAnswerPlaces(p: ParcelPuzzle, variants: PuzzleVariant[], v: PuzzleVariant): { x: number; y: number; turn: number; text: string }[] {
  const mine = parcelSymbols(p).find((s) => s.key === parcelSymbol(variants, v).key);
  return mine ? pairs(v.answer).map((text, k) => ({ ...letterPlace(parcelWindows(p)[k], mine.turn), text })) : [];
}

export function parcelProblem(p: ParcelPuzzle, variants: PuzzleVariant[]): string | null {
  const most = parcelMaxTeams(p);
  if (variants.length > most) return p.cutWrappers ? `wrappers already cut have room for ${most} symbols, so at most ${most} teams can play it.` : `a parcel has ${most} symbols, so at most ${most} teams can play it.`;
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
      (p.cutWrappers ? 'The old wrapper, with the tick, to match the wrappers you’ve already cut: use those, or cut more from this. ' : '')
      + '150 × 225 mm Cricut cut-and-score file, one per team, from smooth opaque cardstock (about 216 gsm). For a parcel that looks wrapped, use card patterned on one side (or plain card printed with a wrapping pattern), pattern side down on the mat: '
      + 'the Cricut scores the plain side, which goes inside, and the pattern ends up outside. In Design Space keep it at 150 × 225 mm, '
      + `ungroup it, set the red CUT layer to Basic Cut and the blue dashed SCORE layer to Score (scoring stylus or wheel), and Attach them so the folds and the ${p.cutWrappers ? 'tick' : 'corner mark'} stay in place. `
      + 'Hide or delete the grey label: uploaded text would be cut. Check every window is cut right out, then fold along the score lines before handing it out.'),
    // The inserts are printed on an inkjet (Make it's Print button), or from Design Space as PNGs:
    // Design Space can't use an SVG's text. Print Then Cut then cuts each card out round its edge.
    // Each team has both sides. The symbol sides are all the same (nothing marks the team's own); each
    // team still gets one in its pack.
    ...variants.flatMap((v) => {
      const sym = parcelSymbol(variants, v).name;
      const size = `${PARCEL_CARD} × ${PARCEL_CARD} mm`;
      return [
        forDesignSpace(puzzleFile(place, `${p.name} · ${v.name} insert card: symbol side (${sym})`, parcelSymbolsSvg(p, variants, v), `${slug}-${fileSlug(v.name)}-symbols.svg`,
          `${size} print, the same for every team: the four symbols and no words, so nothing says which is ${v.name}’s (the ${sym}): its clue tells players. Print it at 100% (no “fit to page”) on opaque white matte 120–160 gsm paper or card. `
          + `Glue it back to back with ${v.name}’s letter side (plain backs together, both printed sides facing out, the pencilled arrows on the backs together: see the steps), then trim to the border. Hand it out symbol side up.`, v.team)),
        forDesignSpace(puzzleFile(place, `${p.name} · ${v.name} insert card: letter side`, parcelLettersSvg(p, variants, v), `${slug}-${fileSlug(v.name)}-letters.svg`,
          `${size} print for ${v.name} only: print it at 100% (no “fit to page”) on opaque white matte 120–160 gsm paper or card and keep it out of sight. `
          + `Glue it back to back with ${v.name}’s symbol side (plain backs together, the pencilled arrows on the backs together: see the steps) and trim to the border; check the letters don’t show through. `
          + `With the ${sym} ${parcelMark(p)}, folded and turned over, the windows read ${v.answer || 'the answer'}.`, v.team)),
      ];
    }),
    // Optional: shared by every team. Printed, not cut, so the description doesn't name a cutter.
    ...PARCEL_PATTERNS.map((pat) => puzzleFile(place, `${p.name} · wrapping pattern: ${pat.name}`, parcelPatternSvg(pat.key), `${slug}-pattern-${pat.key}.svg`,
      `Optional: a ${PARCEL_PATTERN_MM.w} × ${PARCEL_PATTERN_MM.h} mm all-over pattern to print on the wrapper card before cutting it, so the parcel looks wrapped. `
      + 'Print it with the Print button at 100% on an A4 sheet of plain matte 216–250 gsm card (the printer’s rear or manual feed), one sheet per team. '
      + 'Then cut the wrapper from it printed side down, in the middle of the sheet.')),
  ];
}
