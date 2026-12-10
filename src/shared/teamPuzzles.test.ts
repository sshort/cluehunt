// Different physical puzzles for different Builder teams at one checkpoint (a puzzle's playedBy).
import { describe, expect, it } from 'vitest';
import { seedHunt } from '../../test/fixtures/sedgeford';
import { clueSetPublishProblem } from './clueSets';
import { cleanPuzzle } from './io';
import { puzzleAnswerOptional, puzzleProblem } from './puzzles';
import { checkpointPuzzlesProblem, choosePuzzleFor, puzzleFiles, puzzleVariants, setPlayedBy, syncPuzzleAnswers } from './puzzles';
import type { Hunt } from './types';

/** Two Builder teams, no default-clue tables; a letter grid for everyone at checkpoint 2 and a cipher wheel kept for later. */
const hunt = (): Hunt => {
  const h = seedHunt();
  h.clueSets = [{ id: 'elves', name: 'Elves', overrides: {} }, { id: 'deer', name: 'Reindeers', overrides: {} }];
  h.puzzles = [
    { id: 'grid', kind: 'gridMask', name: 'Carol grid', stopId: h.stops[1].id, rows: 6, cols: 6, sizeMm: 100, answer: 'tinsel', seed: 'abc' },
    { id: 'wheel', kind: 'cipherWheel', name: 'Cipher wheel', stopId: '', sizeMm: 140, answer: 'sleigh', seed: 'def' },
  ];
  return h;
};

describe('a different physical puzzle per team at one checkpoint', () => {
  it('picking a puzzle for a team takes it off the checkpoint’s others', () => {
    const h = hunt();
    const stopId = h.stops[1].id;
    choosePuzzleFor(h, stopId, 'deer', 'wheel');
    const [grid, wheel] = h.puzzles!;
    expect(grid.playedBy).toEqual(['elves']);
    expect(wheel).toMatchObject({ stopId, playedBy: ['deer'] });
    expect(puzzleVariants(grid, h).map((v) => v.name)).toEqual(['Elves']);
    expect(puzzleVariants(wheel, h).map((v) => v.name)).toEqual(['Reindeers']);
    // Each puzzle's files are only for its team.
    expect(new Set(puzzleFiles(h).filter((f) => f.teamPack).map((f) => `${(f.fileName ?? '').split('-')[0]}:${f.teamPack}`))).toEqual(new Set(['carol:Elves', 'cipher:Reindeers']));
    // Back to the grid for the reindeers: nobody plays the wheel, so it leaves the checkpoint; the grid is everyone's again.
    choosePuzzleFor(h, stopId, 'deer', 'grid');
    expect(grid.playedBy).toBeUndefined();
    expect(wheel.stopId).toBe('');
    expect(wheel.playedBy).toBeUndefined();
  });

  it('writes each team’s answer from its own puzzle', () => {
    const h = hunt();
    const stop = h.stops[1];
    choosePuzzleFor(h, stop.id, 'deer', 'wheel');
    syncPuzzleAnswers(h);
    expect(stop.answer?.value).toBe('tinsel');
    expect(h.clueSets![0].overrides[stop.id]).toBeUndefined();
    expect(h.clueSets![1].overrides[stop.id].answer?.value).toBe('sleigh');
    expect(checkpointPuzzlesProblem(h)).toBeNull();
    expect(clueSetPublishProblem(h)).toBeNull();
  });

  it('a team with no puzzle needs its own question; two puzzles for one team must agree', () => {
    const h = hunt();
    const stop = h.stops[1];
    choosePuzzleFor(h, stop.id, 'deer', '');
    expect(h.puzzles![0].playedBy).toEqual(['elves']);
    syncPuzzleAnswers(h);
    expect(checkpointPuzzlesProblem(h)).toMatch(/Reindeers has no physical puzzle there/);
    h.clueSets![1].overrides[stop.id] = { answer: { prompt: 'What rings?', value: 'bells', match: 'exact' } };
    syncPuzzleAnswers(h);
    expect(h.clueSets![1].overrides[stop.id].answer?.value).toBe('bells'); // left alone: no puzzle sets it
    expect(checkpointPuzzlesProblem(h)).toBeNull();

    const both = hunt();
    choosePuzzleFor(both, both.stops[1].id, 'deer', 'wheel');
    setPlayedBy(both.puzzles![1], 'elves', true, both);
    expect(checkpointPuzzlesProblem(both)).toMatch(/Elves gets 2 puzzles with different answers \(TINSEL, SLEIGH\)/);
  });

  it('a puzzle always has someone to play it; ticking everyone means everyone', () => {
    const h = hunt();
    const grid = h.puzzles![0];
    setPlayedBy(grid, 'deer', false, h);
    expect(grid.playedBy).toEqual(['elves']);
    setPlayedBy(grid, 'elves', false, h);
    expect(grid.playedBy).toEqual(['elves']);
    setPlayedBy(grid, 'deer', true, h);
    expect(grid.playedBy).toBeUndefined();
  });

  it('a hunt file keeps who plays it; the Workshop (no teams) drops it', () => {
    const raw = { ...hunt().puzzles![0], playedBy: ['elves', 'gone', '', 7] };
    expect(cleanPuzzle(raw, new Set(), new Set(['elves', 'deer']))?.playedBy).toEqual(['elves', '']);
    expect(cleanPuzzle(raw, new Set(), new Set())?.playedBy).toBeUndefined();
  });

  it('a picture jigsaw with no word on it needs no answer: its picture is the clue (e.g. a Sight checkpoint’s thing to find)', () => {
    const h = hunt();
    const stop = h.stops[1];
    delete stop.answer;
    h.puzzles = [
      { id: 'elves-j', kind: 'jigsaw', name: 'Elves Jigsaw', stopId: stop.id, playedBy: ['elves'], rows: 3, cols: 4, widthMm: 160, heightMm: 120, answer: '', answerOnPicture: false, guideLines: false, picture: '/api/media/m_1', seed: 'q' },
      { id: 'deer-j', kind: 'jigsaw', name: 'Reindeer Jigsaw', stopId: stop.id, playedBy: ['deer'], rows: 3, cols: 4, widthMm: 160, heightMm: 120, answer: '', answerOnPicture: false, guideLines: false, picture: '/api/media/m_2', seed: 'r' },
    ];
    expect(puzzleAnswerOptional(h.puzzles[0])).toBe(true);
    expect(puzzleProblem(h.puzzles[0], h)).toBeNull();
    syncPuzzleAnswers(h);
    expect(stop.answer).toBeUndefined();
    expect(h.clueSets!.every((c) => !c.overrides[stop.id]?.answer)).toBe(true);
    expect(puzzleFiles(h).filter((f) => f.teamPack).map((f) => f.teamPack)).toEqual(expect.arrayContaining(['Elves', 'Reindeers']));
    expect(clueSetPublishProblem(h)).toBeNull();
    // With the word printed across the picture, it needs one.
    h.puzzles[0].kind === 'jigsaw' && (h.puzzles[0].answerOnPicture = true);
    expect(puzzleProblem(h.puzzles[0], h)).toMatch(/give Elves an answer/);
  });
});
