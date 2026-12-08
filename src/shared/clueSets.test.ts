import { describe, expect, it } from 'vitest';
import { seedHunt } from '../../test/fixtures/sedgeford';
import { clueSetPublishProblem, huntForClueSet, unassignedTeams } from './clueSets';
import { parseHuntFile } from './io';
import type { Team } from './types';

describe('clue sets', () => {
  const team: Team = { id: 'team-a', name: 'Holly', code: 'SET-HOLLY123456', wave: 1, session: 'live', clueSetId: 'holly' };

  it('inherits defaults and changes only the selected checkpoint', () => {
    const hunt = seedHunt();
    const first = hunt.stops[0];
    const second = hunt.stops[1];
    hunt.clueSets = [{ id: 'holly', name: 'Holly', code: team.code, overrides: { [first.id]: { clue: 'Holly clue', answer: { value: 'HOLLY', match: 'exact', prompt: 'Which plant?' } } } }];
    const selected = huntForClueSet(hunt, team);
    expect(selected.stops[0]).toMatchObject({ clue: 'Holly clue', answer: { value: 'HOLLY', prompt: 'Which plant?' } });
    expect(selected.stops[1]).toEqual(second);
    expect(hunt.stops[0]).toEqual(first);
    expect(huntForClueSet(hunt, { ...team, clueSetId: undefined })).toBe(hunt);
    expect(unassignedTeams(hunt, [team, { ...team, id: 'other', clueSetId: undefined }]).map((t) => t.id)).toEqual(['other']);
  });

  it('round trips six sets and rejects a seventh', () => {
    const hunt = seedHunt();
    hunt.clueSets = Array.from({ length: 6 }, (_, i) => ({ id: `set-${i}`, name: `Set ${i + 1}`, code: `SET-${i}12345678901`, overrides: {} }));
    const parsed = parseHuntFile(JSON.stringify({ hunt }), hunt);
    expect(parsed.ok && parsed.hunt.clueSets).toEqual(hunt.clueSets);
    hunt.clueSets.push({ id: 'seventh', name: 'Seventh', code: 'SET-712345678901', overrides: {} });
    expect(parseHuntFile(JSON.stringify({ hunt }), hunt)).toMatchObject({ ok: false, error: 'A hunt can have at most six clue sets.' });
  });

  it('allows an unfinished draft but blocks publishing an empty answer', () => {
    const hunt = seedHunt();
    hunt.clueSets = [{ id: 'holly', name: 'Holly', code: team.code, overrides: {
      [hunt.stops[0].id]: { answer: { value: '', match: 'exact', prompt: 'Which plant?' } },
    } }];
    const parsed = parseHuntFile(JSON.stringify({ hunt }), hunt);
    expect(parsed.ok).toBe(true);
    expect(clueSetPublishProblem(hunt)).toMatch(/accepted answer/);
    hunt.clueSets[0].overrides[hunt.stops[0].id].answer!.value = 'HOLLY';
    expect(clueSetPublishProblem(hunt)).toBeNull();
  });
});
