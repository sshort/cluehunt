import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { goalEnding, goalIssues, goalProblems, goalSummary, huntGoal, missionLine, piecesTitle, setEnding } from './goal';
import { syncMysteryWord } from './mysteryWord';
import { huntIssues } from './issues';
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

  it('choosing a lock ending makes the last checkpoint the lock, so the ending and the goal agree', () => {
    const h = christmas();
    const end = h.stops.at(-1)!;
    end.type = 'Clue';
    h.features = { ...h.features, cryptex: false };
    setEnding(h, 'digits');
    expect(end.type).toBe('Lockbox');
    expect(goalEnding(h)).toBe('digits');
    expect(huntGoal(h).kind).toBe('lock');
  });

  it('moving the mystery word onto the wheels keeps the last checkpoint’s own answer', () => {
    const h = christmas();
    const end = h.stops.at(-1)!;
    end.type = 'Clue';
    end.answer = { value: 'sleigh', match: 'list', prompt: 'What pulls Santa?' };
    for (const s of h.stops) delete s.digit;
    h.mysteryWord = { word: 'NOEL', stopId: h.stops[5].id };
    setEnding(h, 'word');
    syncMysteryWord(h);
    expect(end.answer).toEqual({ value: 'sleigh', match: 'list', prompt: 'What pulls Santa?' });
    expect(goalEnding(h)).toBe('word');
    expect(huntGoal(h)).toMatchObject({ kind: 'lock', opensWith: 'word', code: 'NOEL' });
    // And back: the word goes to the last checkpoint that can ask for it.
    setEnding(h, 'digits');
    expect(end.opensWith).toBeUndefined();
    expect(h.mysteryWord?.stopId).toBe(h.stops.at(-2)!.id);
  });

  it('a combination padlock can’t open with a word', () => {
    const h = christmas();
    const fin = h.stops.at(-1)!;
    fin.lock = { kind: 'padlock', finish: 'code' };
    fin.opensWith = 'word';
    for (const s of h.stops) delete s.digit;
    h.mysteryWord = { word: 'NOEL', stopId: fin.id };
    ['N', 'O', 'E', 'L'].forEach((l, i) => { h.stops[i].letter = l; });
    expect(goalProblems(h).join(' ')).toContain('A combination padlock has number wheels');
    fin.lock.kind = 'cryptex';
    expect(goalProblems(h)).toEqual([]);
  });

  it('goal problems carry their one-tap fix, and Issues lists each once', () => {
    const h = christmas();
    h.features = { ...h.features, cryptex: false };
    const [digits] = goalIssues(h);
    expect(digits.text).toContain('4 checkpoints give a digit, but there’s no lock at the end');
    expect(huntIssues(h).filter((i) => /digit/.test(i.text))).toHaveLength(1);
    digits.quickFix!.apply(h);
    expect(h.stops.some((s) => s.digit !== undefined)).toBe(false);
    expect(goalIssues(h)).toEqual([]);

    const k = christmas();
    k.stops.at(-1)!.type = 'Clue';
    const [noLock] = goalIssues(k);
    expect(noLock.text).toContain('isn’t a Lockbox');
    expect(huntIssues(k).filter((i) => /Lockbox/.test(i.text))).toHaveLength(1);
    noLock.quickFix!.apply(k);
    expect(huntGoal(k).kind).toBe('lock');
  });
});
