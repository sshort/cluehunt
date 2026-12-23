import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cleanPuzzle } from './io';
import { PARCEL_CARD, PARCEL_CLEAR, PARCEL_PATTERNS, PARCEL_PATTERN_MM, PARCEL_SYMBOLS, PARCEL_WINDOWS, parcelAnswerPlaces, parcelFiles, parcelGluePictures, parcelSymbols, parcelWindows, parcelPatternSvg, parcelLetters, parcelLettersSvg, parcelProblem, parcelRead, parcelSymbol, parcelSymbolsSvg, parcelWrapperSvg, type ParcelPuzzle } from './puzzleParcel';
import type { PuzzleVariant } from './puzzleKit';

const p: ParcelPuzzle = { id: 'pz1', kind: 'parcel', name: 'Parcel', stopId: 'present', answer: '', seed: 'seed-1', decoys: 'STOCKING, SNOWBALL' };
const v = (key: string, answer: string): PuzzleVariant => ({ key, name: key || 'Default', answer });
const two = [v('elves', 'ENVELOPE'), v('reindeers', 'ENVELOPE')];
// For wrappers already cut: the old windows and tick, two symbols.
const old: ParcelPuzzle = { ...p, cutWrappers: true };

describe('folded parcel', () => {
  it('gives each team its own symbol, in order', () => {
    expect(two.map((x) => parcelSymbol(two, x).key)).toEqual(['holly', 'bell']);
  });

  it('spells each team’s answer under its own symbol, and other words under the rest', () => {
    for (const team of [...two, v('x', 'ROBIN'), v('y', 'CAT')]) {
      const vs = team.key === 'x' || team.key === 'y' ? [team] : two;
      const mine = parcelSymbol(vs, team).key;
      const reads = PARCEL_SYMBOLS.map((s) => parcelRead(p, vs, team, s.key));
      expect(reads[PARCEL_SYMBOLS.findIndex((s) => s.key === mine)]).toBe(team.answer);
      // The others: real words of the same length, never an answer, all different.
      const others = PARCEL_SYMBOLS.filter((s) => s.key !== mine).map((s) => parcelRead(p, vs, team, s.key));
      expect(others.every((w) => w.length === team.answer.length && w !== team.answer && !w.includes('?'))).toBe(true);
      expect(new Set(others).size).toBe(3);
    }
    // The organiser's decoys come first.
    expect(PARCEL_SYMBOLS.map((s) => parcelRead(p, two, two[0], s.key)).slice(1, 3)).toEqual(['STOCKING', 'SNOWBALL']);
  });

  // The folding, worked out step by step (not with the module's own sums): a point on the letter side,
  // from the card's centre, is at (−x, y) on the symbol side (glued back to back, their tops level);
  // the card is turned `turn` clockwise, seen from inside; seen from outside, left and right swap.
  const turnCw = (x: number, y: number, deg: number) => {
    const r = (deg * Math.PI) / 180;
    return [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)];
  };
  const fromOutside = (x: number, y: number, turn: number) => { const [ix, iy] = turnCw(-x, y, turn); return { x: -ix, y: iy }; };
  // Which way a letter's "up" points from outside, in degrees (0: upright).
  const upFromOutside = (letterTurn: number, turn: number) => {
    const [ux, uy] = turnCw(0, -1, letterTurn);
    const o = fromOutside(ux, uy, turn);
    return Math.round((Math.atan2(o.x, -o.y) * 180) / Math.PI + 360) % 360;
  };

  it('shows each symbol’s word upright in the windows, and nothing else near them, whichever way the card is turned', () => {
    for (const pz of [p, old]) for (const team of two) {
      const letters = parcelLetters(pz, two, team);
      for (const s of parcelSymbols(pz)) {
        const word = parcelRead(pz, two, team, s.key);
        expect(word, `${pz.cutWrappers ? 'old ' : ''}${s.key}`).not.toContain('?');
        parcelWindows(pz).forEach((w, i) => {
          const near = letters.filter((l) => { const o = fromOutside(l.x, l.y, s.turn); return Math.max(Math.abs(o.x - w.x), Math.abs(o.y - w.y)) < PARCEL_CLEAR; });
          expect(near, `${pz.cutWrappers ? 'old ' : ''}${s.key} window ${i}`).toHaveLength(1); // its own pair, and nothing else within 11.5 mm
          const o = fromOutside(near[0].x, near[0].y, s.turn);
          expect(Math.hypot(o.x - w.x, o.y - w.y)).toBeLessThan(0.01); // in the middle of the window
          expect(upFromOutside(near[0].turn, s.turn)).toBe(0); // upright
          expect(near[0].text).toBe(word.slice(i * 2, i * 2 + 2));
        });
      }
    }
  });

  it('rings each team’s answer in the gluing pictures: the letters its windows show, once glued as pictured and folded', () => {
    for (const pz of [p, old]) for (const team of two) {
      const s = parcelSymbols(pz).find((x) => x.key === parcelSymbol(two, team).key)!;
      const rings = parcelAnswerPlaces(pz, two, team);
      expect(rings.map((r) => r.text).join('')).toBe(team.answer);
      const letters = parcelLetters(pz, two, team);
      rings.forEach((r, i) => {
        expect(letters).toContainEqual(r); // printed just there
        const o = fromOutside(r.x, r.y, s.turn);
        expect(Math.hypot(o.x - parcelWindows(pz)[i].x, o.y - parcelWindows(pz)[i].y)).toBeLessThan(0.01);
      });
    }
  });

  it('pictures the symbol side, each team’s letter side and the gluing', () => {
    expect(parcelGluePictures(p, two, two).map((x) => x.title)).toEqual(['Symbol side', 'elves: letter side', 'reindeers: letter side', 'Glue them']);
    expect(parcelGluePictures(p, two, [two[1]]).map((x) => x.title)).toEqual(['Symbol side', 'reindeers: letter side', 'Glue them']);
    expect(parcelGluePictures(p, two, two)[1].text).toMatch(/upright, and spell ENVELOPE/);
    expect(parcelGluePictures(p, two, two)[2].text).toMatch(/reading upwards \(that’s right for the bell\)/);
    expect(parcelGluePictures(p, two, [])).toEqual([]);
  });

  it('puts each symbol in the marked corner, upright, when the card is turned for it', () => {
    const svg = parcelSymbolsSvg(p, two, two[1]);
    for (const s of PARCEL_SYMBOLS) {
      // The corner group the symbol's label is in: the last "translate(x y) rotate(r)" before it.
      const m = svg.match(new RegExp(`id="symbol-${s.key}" transform="translate\\(([\\d.]+) ([\\d.]+)\\) rotate\\((-?\\d+)\\)`))!;
      // From the symbol side's centre, turned with the card (seen from inside): top left.
      const [x, y] = turnCw(+m[1] - PARCEL_CARD / 2, +m[2] - PARCEL_CARD / 2, s.turn);
      expect(x < -30 && y < -30, s.key).toBe(true);
      expect((+m[3] + s.turn + 360) % 360, s.key).toBe(0); // drawn turned back, so upright there
    }
    // Nothing gives the team's symbol away: no ring, no names, and every team's side looks the same.
    for (const give of ['YOURS', 'Your symbol', 'Your clue', 'TOP', '<circle r="9.5"', ...PARCEL_SYMBOLS.map((x) => `>${x.label}<`)]) expect(svg, give).not.toContain(give);
    // The holly is upright on the symbol side as printed, like the letter side: the two are glued tops level.
    expect(svg).toMatch(/id="symbol-holly" transform="translate\([\d.]+ [\d.]+\) rotate\(0\)"/);
    // Nor does the letter side say which way up it goes: no TOP, and the team's name once along each edge, each turned out to its edge.
    const letters = parcelLettersSvg(p, two, two[1]);
    expect(letters).not.toContain('TOP');
    const names = [...letters.matchAll(/rotate\((\d+)\)">reindeers</g)].map((m) => +m[1]).sort((a, b) => a - b);
    expect(names).toEqual([0, 90, 180, 270]);
    // No words at all (they'd read upright only the holly's way round), so every team's is the same.
    expect(svg).not.toContain('<text');
    expect(parcelSymbolsSvg(p, two, two[0])).toBe(svg);
  });

  it('fits wrappers already cut: their windows and tick, two symbols at the middles of the edges, the team’s own under the tick', () => {
    // The bundled Christmas kit's wrapper is one already cut: the same windows and tick, to the 0.1 mm.
    const kit = readFileSync('public/printables/christmas-present/christmas-present-net.svg', 'utf8');
    const kitWindows = kit.match(/M72 114H84V126H72Z M64 134H76V146H64Z M74 154H86V166H74Z M66 174H78V186H66Z/);
    expect(kitWindows).not.toBeNull();
    const svg = parcelWrapperSvg(old, 8);
    for (const box of kitWindows![0].split(' M').map((x, i) => (i ? 'M' : '') + x)) expect(svg).toContain(box);
    expect(svg).toContain('M75 94V100'); // the tick
    expect(svg).not.toContain('M29 112V104H37');
    // Two symbols: holly at the top edge (the tick), bell at the right, which a quarter turn brings to the tick.
    expect(parcelSymbols(old).map((s) => s.key)).toEqual(['holly', 'bell']);
    const sym = parcelSymbolsSvg(old, two, two[1]);
    for (const s of parcelSymbols(old)) {
      const m = sym.match(new RegExp(`id="symbol-${s.key}" transform="translate\\(([\\d.]+) ([\\d.]+)\\) rotate\\((-?\\d+)\\)`))!;
      const [x, y] = turnCw(+m[1] - PARCEL_CARD / 2, +m[2] - PARCEL_CARD / 2, s.turn);
      expect(Math.abs(x) < 1 && y < -30, s.key).toBe(true); // at the middle of the top edge, under the tick
      expect((+m[3] + s.turn + 360) % 360, s.key).toBe(0);
    }
    expect(sym).not.toContain('>MITTEN<');
    expect(sym).not.toContain('<text'); // how to lay it is the clue's and hints' to say
    // Each team reads its answer at the tick and the other word a quarter turn round.
    for (const team of [v('elves', 'ENVELOPE'), v('reindeers', 'CRACKERS')]) {
      const vs = [v('elves', 'ENVELOPE'), v('reindeers', 'CRACKERS')];
      const reads = parcelSymbols(old).map((s) => parcelRead(old, vs, team, s.key));
      expect(reads).toContain(team.answer);
      expect(reads.filter((r) => r !== team.answer && !vs.some((x) => x.answer === r))).toHaveLength(1);
    }
    expect(parcelProblem(old, two)).toBeNull();
    expect(parcelProblem(old, [...two, v('third', 'ENVELOPE')])).toMatch(/at most 2 teams/);
  });

  it('cuts the wrapper’s windows where the folded card shows its letters, and marks the top-left corner (inside)', () => {
    const svg = parcelWrapperSvg(p, 8);
    const centres = [...svg.matchAll(/M([\d.]+) ([\d.]+)H([\d.]+)V/g)].filter(([, x, , r]) => +r - +x === 12).map(([, x, y]) => [+x + 6, +y + 6]);
    // Cut with the inside face up: from outside, left and right swap about the square's centre (75, 150).
    expect(centres).toEqual(PARCEL_WINDOWS.map((w) => [75 - w.x, 150 + w.y]));
    expect(svg).toContain('M29 112V104H37'); // the L score in the central square's top-left corner
    expect([...parcelWrapperSvg(p, 5).matchAll(/M([\d.]+) [\d.]+H([\d.]+)V/g)].filter(([, x, r]) => +r - +x === 12)).toHaveLength(3); // three windows for five letters
    // The card can't slide: 1.5 mm short of the square each way.
    expect(PARCEL_CARD).toBe(97);
  });

  it('wants 3–8 letters, at most four teams, and one wrapper for all', () => {
    expect(parcelProblem(p, two)).toBeNull();
    expect(parcelProblem(p, [v('a', 'AB')])).toMatch(/3–8 letters/);
    expect(parcelProblem(p, ['a', 'b', 'c', 'd', 'e'].map((k) => v(k, 'ROBIN')))).toMatch(/at most 4 teams/);
    expect(parcelProblem(p, [v('a', 'ROBIN'), v('b', 'ENVELOPE')])).toMatch(/same number of windows/);
    expect(parcelProblem(p, [v('a', 'ROBIN'), v('b', 'ROBINS')])).toBeNull();
  });

  it('makes a wrapper for everyone, and both sides of each team’s insert card', () => {
    const files = parcelFiles(p, two, { where: 'Checkpoint 7 · Wrap the Last Present', checkpointId: 'present' });
    expect(files.map((f) => f.fileName)).toEqual(['parcel-wrapper.svg', 'parcel-elves-symbols.png', 'parcel-elves-letters.png', 'parcel-reindeers-symbols.png', 'parcel-reindeers-letters.png', ...PARCEL_PATTERNS.map((x) => `parcel-pattern-${x.key}.svg`)]);
    expect(files[1].label).toMatch(/elves insert card: symbol side \(holly\)/);
    expect(files[3].label).toMatch(/reindeers insert card: symbol side \(bell\)/);
    expect(files[1].description).toMatch(/97 × 97 mm/);
  });

  it('offers wrapping patterns to print on the wrapper card, for every team, with a Print button', () => {
    const files = parcelFiles(p, two, { where: 'Checkpoint 7 · Wrap the Last Present', checkpointId: 'present' }).filter((f) => /-pattern-/.test(f.fileName!));
    expect(files).toHaveLength(PARCEL_PATTERNS.length);
    for (const f of files) {
      expect(f.teamPack).toBeUndefined();
      // Downloads gives a file a Print button unless it reads as a cut file.
      expect(`${f.label} ${f.description}`).not.toMatch(/cricut|cut file/i);
    }
  });

  it('draws each pattern edge to edge, big enough for the wrapper in the middle of the sheet either way up', () => {
    const { w, h } = PARCEL_PATTERN_MM;
    // The Print button prints at 10 mm from the paper's top-left corner; turned over onto the mat, that edge
    // swaps sides. The wrapper sits in the middle of the A4 sheet: (30, 36) to (180, 261).
    for (const [x0, y0] of [[10, 10], [210 - 10 - w, 297 - 10 - h], [210 - 10 - w, 10], [10, 297 - 10 - h]]) {
      expect(x0 <= 30 && x0 + w >= 180 && y0 <= 36 && y0 + h >= 261, `${x0},${y0}`).toBe(true);
    }
    expect(w <= 190 && h <= 277).toBe(true);
    for (const pat of PARCEL_PATTERNS) {
      const svg = parcelPatternSvg(pat.key);
      expect(svg).toContain(`width="${w}mm" height="${h}mm"`);
      expect(svg).toContain(`fill="url(#wrap-${pat.key})"`);
      expect(svg).not.toMatch(/NaN|undefined/);
    }
  });

  it('keeps its decoys, and the wrappers-already-cut setting, through a hunt file', () => {
    expect(cleanPuzzle({ ...p, decoys: 'stocking, snow-ball <b>' }, new Set(['present']), new Set())).toMatchObject({ kind: 'parcel', decoys: 'STOCKING, SNOW BALL  B' });
    expect(cleanPuzzle({ ...old }, new Set(['present']), new Set())).toMatchObject({ cutWrappers: true });
    expect(cleanPuzzle({ ...p, cutWrappers: 'yes' } as never, new Set(['present']), new Set())).not.toHaveProperty('cutWrappers');
  });
});
