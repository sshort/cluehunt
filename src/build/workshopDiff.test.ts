import { describe, expect, it } from 'vitest';
import { needsReprint, settingDifferences } from './workshopDiff';
import type { MadePuzzle } from '../shared/puzzles';

const jigsaw = { id: 'pz1', kind: 'jigsaw', name: 'Elves Jigsaw', stopId: 'cp3', answer: '', rows: 4, cols: 5, widthMm: 160, heightMm: 120, answerOnPicture: false, guideLines: false, seed: 's', picture: '/api/media/m_hunt', libraryId: 'lib_1', libraryAt: '2026-12-10' } as MadePuzzle;

describe('a hunt copy against its Workshop puzzle', () => {
  it('ignores where it’s played and its tie to the Workshop', () => {
    expect(settingDifferences(jigsaw, { ...jigsaw, id: 'w', stopId: '', libraryId: undefined, libraryAt: undefined } as MadePuzzle)).toEqual([]);
  });
  it('names what differs, once each', () => {
    const there = { ...jigsaw, answerOnPicture: true, rows: 5, cols: 6, picture: '/api/media/m_workshop' } as MadePuzzle;
    expect(settingDifferences(jigsaw, there)).toEqual(['pieces', 'answer across the picture', 'picture']);
  });
  it('says when printed pieces are out of date', () => {
    expect(needsReprint(['name'])).toBe(false);
    expect(needsReprint(['name', 'pieces'])).toBe(true);
  });
});
