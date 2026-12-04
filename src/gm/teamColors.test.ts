import { describe, expect, it } from 'vitest';
import { TEAM_PIECES, teamColors, teamPieces } from './teamColors';

it('gives active teams distinct colours independent of display order', () => {
  const ids = Array.from({ length: 16 }, (_, i) => `team-${i}`);
  const first = teamColors(ids);
  const reversed = teamColors([...ids].reverse());
  expect([...first.values()].every(Boolean)).toBe(true);
  expect(new Set(first.values()).size).toBe(ids.length);
  expect([...first]).toEqual([...reversed]);
});

describe('team pieces', () => {
  it('keeps a chosen piece and gives the others distinct free ones', () => {
    const teams = [{ id: 'a', icon: '🎩' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
    const p = teamPieces(teams);
    expect(p.get('a')).toBe('🎩');
    expect(new Set(p.values()).size).toBe(4);
    expect([...p.values()].every((x) => TEAM_PIECES.includes(x))).toBe(true);
    expect(teamPieces(teams)).toEqual(p); // stable
  });
  it('still gives everyone a piece when there are more teams than pieces', () => {
    const many = Array.from({ length: TEAM_PIECES.length + 3 }, (_, i) => ({ id: `t${i}` }));
    const p = teamPieces(many);
    expect(p.size).toBe(many.length);
    expect(new Set(p.values()).size).toBe(TEAM_PIECES.length);
  });
});
