import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { goalProblems, goalSummary, huntGoal, missionLine, piecesTitle } from './goal';
import { sealHunt } from './seal';
import type { Hunt } from './types';

const christmas = () => JSON.parse(readFileSync('test/fixtures/christmas-table.hunt.json', 'utf8')).hunt as Hunt;

describe('the hunt’s goal', () => {
  it('the Christmas game: the cryptex on the phone, opened with 4286 from four checkpoints', () => {
    const h = christmas();
    const g = huntGoal(h);
    expect(g).toMatchObject({ kind: 'lock', lock: null, device: 'cryptex', opensWith: 'digits', code: '4286' });
    expect(g.pieces.map((p) => p.index + 1)).toEqual([1, 2, 3, 5]);
    expect(goalSummary(h).join(' ')).toContain('Teams open the cryptex on their phones at checkpoint 8, The Christmas Gift Box, with the code 4286.');
    expect(goalSummary(h).join(' ')).toContain('come from checkpoints 1, 2, 3 and 5, in that order');
    expect(goalProblems(h)).toEqual([]);
    expect(missionLine(h)).toBe('Your mission: collect 4 digits to open the cryptex at the end: The Christmas Gift Box.');
    expect(piecesTitle(h)).toBe('Code for the cryptex');
  });

  it('a real letter cryptex opened with the mystery word', () => {
    const h = christmas();
    const fin = h.stops.at(-1)!;
    fin.lock = { kind: 'cryptex', wheels: 5, finish: 'host' };
    fin.opensWith = 'word';
    for (const s of h.stops) delete s.digit;
    h.mysteryWord = { word: 'CAROL', stopId: fin.id };
    ['C', 'A', 'R', 'O', 'L'].forEach((l, i) => { h.stops[[0, 2, 3, 5, 6][i]].letter = l; });
    const g = huntGoal(h);
    expect(g).toMatchObject({ opensWith: 'word', code: 'CAROL', word: null });
    expect(goalSummary(h).join(' ')).toContain('Teams open a real cryptex (5 letter wheels) at checkpoint 8, The Christmas Gift Box, with the word CAROL.');
    expect(goalProblems(h)).toEqual([]);
    expect(missionLine(h)).toBe('Your mission: collect 5 letters, then unscramble them to open the real cryptex at the end: The Christmas Gift Box.');
    // The wrong number of wheels is a problem to fix.
    fin.lock.wheels = 4;
    expect(goalProblems(h).join(' ')).toContain('4 letter wheels but CAROL has 5 letters');
    // Players' copy: the word and letters are sealed, but the mission still counts them.
    fin.lock.wheels = 5;
    const sealed = sealHunt(h, 'salt', 'CAROL');
    expect(huntGoal(sealed).code).toBe('');
    expect(missionLine(sealed)).toContain('collect 5 letters');
  });

  it('no lock: digits with nothing to open are a problem; a mystery word is still the mission', () => {
    const h = christmas();
    h.features = { ...h.features, cryptex: false };
    expect(huntGoal(h).kind).toBe('finish');
    expect(goalProblems(h).join(' ')).toContain('no lock at the end to use them');
    for (const s of h.stops) delete s.digit;
    h.mysteryWord = { word: 'NOEL', stopId: 'twelve-days' };
    ['N', 'O', 'E', 'L'].forEach((l, i) => { h.stops[i].letter = l; });
    expect(missionLine(h)).toContain('collect 4 letters of the Mystery Word, then unscramble them at checkpoint 6');
  });
});
