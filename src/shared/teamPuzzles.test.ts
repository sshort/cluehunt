// Which physical puzzle each Builder team plays at a checkpoint, its answer and its team card: all the
// checkpoint's (Stop.puzzleId, a team's Version tab), never the puzzle's.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { seedHunt } from '../../test/fixtures/sedgeford';
import { clueSetPublishProblem } from './clueSets';
import { cleanPuzzle, parseHuntFile } from './io';
import { checkpointPuzzlesProblem, choosePuzzleFor, hasPuzzleTeams, liftPuzzleTeams, placePuzzle, puzzleAnswerOptional, puzzleFiles, puzzleFor, puzzleProblem, puzzleVariants, teamCardSvg, gridKits, type GridMaskPuzzle } from './puzzles';
import type { Hunt } from './types';

const answer = (value: string) => ({ prompt: 'What word?', value, match: 'exact' as const });

/** Two Builder teams, no default-clue tables; a letter grid for everyone at checkpoint 2 and a cipher wheel kept for later. */
const hunt = (): Hunt => {
  const h = seedHunt();
  h.clueSets = [{ id: 'elves', name: 'Elves', overrides: {} }, { id: 'deer', name: 'Reindeers', overrides: {} }];
  h.puzzles = [
    { id: 'grid', kind: 'gridMask', name: 'Carol grid', stopId: h.stops[1].id, rows: 6, cols: 6, sizeMm: 100, answer: 'tinsel', seed: 'abc' },
    { id: 'wheel', kind: 'cipherWheel', name: 'Cipher wheel', stopId: '', sizeMm: 140, answer: 'sleigh', seed: 'def' },
  ];
  h.stops[1].answer = answer('tinsel');
  return h;
};

describe('a different physical puzzle per team at one checkpoint', () => {
  it('picking a puzzle on a team’s Version tab brings it to the checkpoint; the other team keeps its own', () => {
    const h = hunt();
    const stopId = h.stops[1].id;
    choosePuzzleFor(h, stopId, 'deer', 'wheel');
    const [grid, wheel] = h.puzzles!;
    expect(wheel.stopId).toBe(stopId);
    expect(h.clueSets![1].overrides[stopId].puzzleId).toBe('wheel');
    expect(h.clueSets![0].overrides[stopId]).toBeUndefined(); // follows the default: the grid
    expect(h.stops[1].puzzleId).toBeUndefined(); // the grid is the first here anyway
    expect(puzzleFor(h, stopId, 'elves')?.id).toBe('grid');
    expect(puzzleVariants(grid, h).map((v) => v.name)).toEqual(['Elves']);
    expect(puzzleVariants(wheel, h).map((v) => v.name)).toEqual(['Reindeers']);
    // Each puzzle's files are only for its team.
    expect(new Set(puzzleFiles(h).filter((f) => f.teamPack).map((f) => `${(f.fileName ?? '').split('-')[0]}:${f.teamPack}`))).toEqual(new Set(['carol:Elves', 'cipher:Reindeers']));
    // Back to the grid for the reindeers: the choice is forgotten (it's the default's).
    choosePuzzleFor(h, stopId, 'deer', 'grid');
    expect(h.clueSets![1].overrides[stopId]).toBeUndefined();
    expect(puzzleVariants(grid, h).map((v) => v.name)).toEqual(['Elves', 'Reindeers']);
    // Nobody plays the wheel now, so it leaves the checkpoint (kept in the hunt's Puzzles).
    expect(wheel.stopId).toBe('');
    // Placed where nobody plays it, the editor says so.
    h.puzzles!.push({ ...wheel, id: 'wheel2', stopId });
    expect(puzzleProblem(h.puzzles![2], h)).toMatch(/nobody who plays this hunt plays it there/);
  });

  it('each team’s answer is the checkpoint’s: the default, or its own on its Version tab', () => {
    const h = hunt();
    const stop = h.stops[1];
    choosePuzzleFor(h, stop.id, 'deer', 'wheel');
    expect(puzzleProblem(h.puzzles![1], h)).toBeNull(); // the default's word, SLEIGH-less: TINSEL
    expect(puzzleVariants(h.puzzles![1], h)[0].answer).toBe('TINSEL');
    h.clueSets![1].overrides[stop.id].answer = answer('Sleigh!');
    expect(puzzleVariants(h.puzzles![1], h)[0].answer).toBe('SLEIGH');
    expect(puzzleVariants(h.puzzles![0], h)[0].answer).toBe('TINSEL');
    expect(checkpointPuzzlesProblem(h)).toBeNull();
    expect(clueSetPublishProblem(h)).toBeNull();
    // A team with no answer anywhere: the checkpoint needs one.
    delete stop.answer;
    expect(puzzleProblem(h.puzzles![0], h)).toMatch(/Elves has no answer at checkpoint .*Elves Version tab/);
  });

  it('a team with no puzzle needs its own question', () => {
    const h = hunt();
    const stop = h.stops[1];
    choosePuzzleFor(h, stop.id, 'deer', '');
    expect(h.clueSets![1].overrides[stop.id].puzzleId).toBe('none');
    expect(puzzleVariants(h.puzzles![0], h).map((v) => v.name)).toEqual(['Elves']);
    expect(checkpointPuzzlesProblem(h)).toMatch(/Reindeers has no physical puzzle there/);
    h.clueSets![1].overrides[stop.id].answer = answer('bells');
    expect(checkpointPuzzlesProblem(h)).toBeNull();
  });

  it('changing the default’s puzzle leaves the teams with what they had; placing a puzzle doesn’t change anyone’s', () => {
    const h = hunt();
    const stop = h.stops[1];
    placePuzzle(h, h.puzzles![1], stop.id);
    expect(puzzleFor(h, stop.id, 'elves')?.id).toBe('grid');
    expect(puzzleFor(h, stop.id, 'deer')?.id).toBe('grid');
    choosePuzzleFor(h, stop.id, '', 'wheel');
    expect(stop.puzzleId).toBe('wheel');
    expect(puzzleFor(h, stop.id, 'elves')?.id).toBe('grid');
    expect(puzzleFor(h, stop.id, 'deer')?.id).toBe('grid');
    // Taking a puzzle off forgets the choices that named it.
    placePuzzle(h, h.puzzles![0], '');
    expect(h.clueSets!.every((c) => !c.overrides[stop.id])).toBe(true);
    expect(puzzleFor(h, stop.id, 'deer')?.id).toBe('wheel');
  });

  it('a checkpoint with no answer takes a placed puzzle’s sample word', () => {
    const h = hunt();
    const stop = h.stops[2];
    delete stop.answer;
    placePuzzle(h, h.puzzles![1], stop.id);
    expect(h.stops[2].answer?.value).toBe('sleigh');
    stop.answer = answer('reindeer');
    placePuzzle(h, h.puzzles![1], '');
    placePuzzle(h, h.puzzles![1], stop.id);
    expect(h.stops[2].answer?.value).toBe('reindeer');
  });

  it('a puzzle not at a checkpoint is in nobody’s pack', () => {
    const h = hunt();
    expect(puzzleFiles(h).some((f) => f.puzzleId === 'wheel')).toBe(false);
    expect(puzzleFiles(h, {}, 'wheel').length).toBeGreaterThan(0); // its own card still lists its sample's files
  });

  it('a team card says what its checkpoint says: the default’s card text, or the team’s own', () => {
    const h = hunt();
    const stop = h.stops[1];
    const grid = h.puzzles![0] as GridMaskPuzzle;
    grid.shareGrids = true;
    h.clueSets![1].overrides[stop.id] = { answer: answer('sleigh') };
    stop.cardText = 'The grid with the bell.';
    h.clueSets![0].overrides[stop.id] = { cardText: 'The grid with the elf hat.' };
    const kits = gridKits(grid, puzzleVariants(grid, h));
    expect(kits.map((k) => k.v.card)).toEqual(['The grid with the elf hat.', 'The grid with the bell.']);
    expect(teamCardSvg(grid, kits[0])).toContain('elf hat');
  });

  it('a hunt file keeps the checkpoint’s choices; the Workshop (no teams) drops older puzzles’ teams', () => {
    const h = hunt();
    choosePuzzleFor(h, h.stops[1].id, 'deer', 'wheel');
    h.clueSets![0].overrides[h.stops[1].id] = { cardText: 'Holly' };
    const back = parseHuntFile(JSON.stringify({ hunt: h }), seedHunt());
    expect(back.ok && back.hunt.clueSets![1].overrides[h.stops[1].id]).toEqual({ puzzleId: 'wheel' });
    expect(back.ok && back.hunt.clueSets![0].overrides[h.stops[1].id]).toEqual({ cardText: 'Holly' });
    const raw = { ...hunt().puzzles![0], playedBy: ['elves', 'gone', '', 7] };
    expect(cleanPuzzle(raw, new Set(), new Set())?.playedBy).toBeUndefined();
  });

  it('a picture jigsaw with no word on it needs no answer: its picture is the clue (e.g. a Sight checkpoint’s thing to find)', () => {
    const h = hunt();
    const stop = h.stops[1];
    delete stop.answer;
    h.puzzles = [
      { id: 'elves-j', kind: 'jigsaw', name: 'Elves Jigsaw', stopId: stop.id, rows: 3, cols: 4, widthMm: 160, heightMm: 120, answer: '', answerOnPicture: false, guideLines: false, picture: '/api/media/m_1', seed: 'q' },
      { id: 'deer-j', kind: 'jigsaw', name: 'Reindeer Jigsaw', stopId: stop.id, rows: 3, cols: 4, widthMm: 160, heightMm: 120, answer: '', answerOnPicture: false, guideLines: false, picture: '/api/media/m_2', seed: 'r' },
    ];
    choosePuzzleFor(h, stop.id, 'deer', 'deer-j');
    expect(puzzleAnswerOptional(h.puzzles[0])).toBe(true);
    expect(puzzleProblem(h.puzzles[0], h)).toBeNull();
    expect(puzzleFiles(h).filter((f) => f.teamPack).map((f) => f.teamPack)).toEqual(expect.arrayContaining(['Elves', 'Reindeers']));
    expect(clueSetPublishProblem(h)).toBeNull();
    // With the word printed across the picture, it needs one.
    h.puzzles[0].kind === 'jigsaw' && (h.puzzles[0].answerOnPicture = true);
    expect(puzzleProblem(h.puzzles[0], h)).toMatch(/Elves has no answer/);
  });
});

describe('older hunts: who plays each puzzle, its answers and riddles move to the checkpoint', () => {
  it('the Christmas hunt as it was on the server reads the same after moving', () => {
    // Saved from hunts/christmas-table.hunt.json before the move (pictures left out).
    const before = JSON.parse(readFileSync('test/fixtures/christmas-table-before-lift.hunt.json', 'utf8')).hunt as Hunt;
    expect(hasPuzzleTeams(before)).toBe(true);
    const sum = (h: Hunt) => (h.puzzles ?? []).map((p) => `${p.name}: ${puzzleVariants(p, h).map((v) => `${v.name}=${v.answer}`).join(' ')}`);
    const was = sum(before);
    const h = liftPuzzleTeams(structuredClone(before));
    expect(hasPuzzleTeams(h)).toBe(false);
    expect(sum(h)).toEqual(was);
    expect(was).toEqual([
      'Letter grid: Team Elves=TINSEL Team Reindeers=TINSEL', // kept for later (shared grids preview a kit per team): a team's word became its sample
      'Sliceform: Team Elves=ROBIN Team Reindeers=FROSTY',
      'Elves Jigsaw: Team Elves=',
      'Reindeer Jigsaw: Team Reindeers=',
    ]);
    const jig = h.stops.find((s) => s.id === h.puzzles![2].stopId)!;
    expect(jig.puzzleId).toBe('none');
    expect(h.clueSets!.map((c) => c.overrides[jig.id]?.puzzleId)).toEqual([h.puzzles![2].id, h.puzzles![3].id]);
    expect(h.puzzles!.every((p) => !p.playedBy && !p.teamAnswers)).toBe(true);
    // Lifting again changes nothing; the parsed file is lifted too.
    expect(liftPuzzleTeams(structuredClone(h))).toEqual(h);
    const parsed = parseHuntFile(JSON.stringify({ hunt: before }), seedHunt());
    expect(parsed.ok && hasPuzzleTeams(parsed.hunt)).toBe(false);
  });

  it('a team’s riddle becomes its card text', () => {
    const h = hunt();
    const grid = h.puzzles![0] as GridMaskPuzzle;
    Object.assign(grid, { shareGrids: true, riddles: { elves: 'Pointy hat', deer: 'Red nose' }, playedBy: ['elves', 'deer'] });
    liftPuzzleTeams(h);
    expect(h.clueSets!.map((c) => c.overrides[h.stops[1].id]?.cardText)).toEqual(['Pointy hat', 'Red nose']);
    expect(grid.riddles).toBeUndefined();
  });
});
