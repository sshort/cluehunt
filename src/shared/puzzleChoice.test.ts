// Which physical puzzle each version of a checkpoint plays: the default's, and each team's.
import { describe, expect, it } from 'vitest';
import { seedHunt } from '../../test/fixtures/sedgeford';
import { cleanPuzzle } from './io';
import { chooseDefaultPuzzle, choosePuzzleFor, puzzleFor } from './puzzles';
import type { Hunt } from './types';

const make = (): { h: Hunt; id: string; plays: (key: string) => string | undefined } => {
  const h = seedHunt(0);
  const stop = h.stops[0];
  delete stop.answer;
  h.clueSets = [{ id: 'elves', name: 'Elves', overrides: {} }, { id: 'deer', name: 'Reindeers', overrides: {} }];
  h.puzzles = ['a', 'b'].map((id) => ({ ...cleanPuzzle({ kind: 'cipherWheel', name: id, answer: 'STAR' }, new Set(), new Set())!, id, stopId: '' }));
  return { h, id: stop.id, plays: (key) => puzzleFor(h, stop.id, key)?.id };
};

describe('choosing a checkpoint’s puzzle', () => {
  it('gives the default’s first puzzle to every team', () => {
    const { h, id, plays } = make();
    chooseDefaultPuzzle(h, id, 'a');
    expect([plays(''), plays('elves'), plays('deer')]).toEqual(['a', 'a', 'a']);
  });

  it('gives a team’s first puzzle to that team only, with no question for the others', () => {
    const { h, id, plays } = make();
    choosePuzzleFor(h, id, 'elves', 'a');
    expect([plays(''), plays('elves'), plays('deer')]).toEqual([undefined, 'a', undefined]);
    expect(h.stops[0].answer).toBeUndefined();
  });

  it('changes the teams that follow the default, and not a team with its own', () => {
    const { h, id, plays } = make();
    chooseDefaultPuzzle(h, id, 'a');
    choosePuzzleFor(h, id, 'elves', '');
    chooseDefaultPuzzle(h, id, 'b');
    expect([plays(''), plays('elves'), plays('deer')]).toEqual(['b', undefined, 'b']);
    expect(h.puzzles!.find((p) => p.id === 'a')!.stopId).toBe('');
    expect(h.clueSets![1].overrides[id]?.puzzleId).toBeUndefined();
  });

  it('takes the puzzle off for everyone who follows the default', () => {
    const { h, id, plays } = make();
    chooseDefaultPuzzle(h, id, 'a');
    choosePuzzleFor(h, id, 'elves', 'b');
    chooseDefaultPuzzle(h, id, '');
    expect([plays(''), plays('elves'), plays('deer')]).toEqual([undefined, 'b', undefined]);
  });
});
