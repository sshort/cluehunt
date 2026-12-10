import { describe, expect, it } from 'vitest';
import { seedHunt } from '../../test/fixtures/sedgeford';
import { clueSetPublishProblem, huntForClueSet, joinCodeCards, newJoinCode, printedJoinCode, teamMark, unassignedTeams } from './clueSets';
import { sealHunt } from './seal';
import { featureWarnings, photoCovered } from './features';
import { parseHuntFile } from './io';
import type { Team } from './types';

describe('Builder teams', () => {
  const team: Team = { id: 'team-a', name: 'Red table', code: 'REDX-ABCDEFGH', wave: 1, session: 'live', clueSetId: 'holly' };

  it('inherits defaults and changes only the selected checkpoint', () => {
    const hunt = seedHunt();
    const first = hunt.stops[0];
    const second = hunt.stops[1];
    hunt.clueSets = [{ id: 'holly', name: 'Holly', overrides: { [first.id]: { clue: 'Holly clue', answer: { value: 'HOLLY', match: 'exact', prompt: 'Which plant?' } } } }];
    const selected = huntForClueSet(hunt, team);
    expect(selected.stops[0]).toMatchObject({ clue: 'Holly clue', answer: { value: 'HOLLY', prompt: 'Which plant?' } });
    expect(selected.stops[1]).toEqual(second);
    expect(hunt.stops[0]).toEqual(first);
    expect(huntForClueSet(hunt, { ...team, clueSetId: undefined })).toBe(hunt);
    expect(unassignedTeams(hunt, [team, { ...team, id: 'other', clueSetId: undefined }]).map((t) => t.id)).toEqual(['other']);
  });

  it('gives a team its own hints, a blank one falling back to the default, kept through a hunt file and sealing', () => {
    const hunt = seedHunt();
    const stop = hunt.stops[0];
    stop.hints = ['Default one', 'Default two', 'Default three'];
    hunt.clueSets = [{ id: 'holly', name: 'Holly', overrides: { [stop.id]: { hints: ['Holly one', '  ', 'Holly three'] } } }];
    expect(huntForClueSet(hunt, team).stops[0].hints).toEqual(['Holly one', 'Default two', 'Holly three']);
    expect(huntForClueSet(hunt, { ...team, clueSetId: undefined }).stops[0].hints).toEqual(['Default one', 'Default two', 'Default three']);
    expect(sealHunt(huntForClueSet(hunt, team), 'salt', 'WORD').stops[0].hints).toEqual(['Holly one', 'Default two', 'Holly three']);
    const parsed = parseHuntFile(JSON.stringify({ hunt }), hunt);
    expect(parsed.ok && parsed.hunt.clueSets?.[0].overrides[stop.id].hints).toEqual(['Holly one', '', 'Holly three']);
    // All blank: no hints of its own, so nothing is kept.
    hunt.clueSets[0].overrides[stop.id].hints = ['', ' ', ''];
    expect(huntForClueSet(hunt, team).stops[0].hints).toEqual(['Default one', 'Default two', 'Default three']);
    const blank = parseHuntFile(JSON.stringify({ hunt }), hunt);
    expect(blank.ok && blank.hunt.clueSets?.[0].overrides[stop.id]).toBeUndefined();
  });

  it('gives each team its own jigsaw picture, and several live teams can share one Builder team', () => {
    const hunt = seedHunt();
    const stop = hunt.stops[0];
    stop.challenge = { kind: 'jigsaw', title: 'Jigsaw', prompt: 'Put it together', size: 3, image: 'https://example.com/default.png' };
    hunt.clueSets = [
      { id: 'red', name: 'Red', overrides: { [stop.id]: { challenge: { ...stop.challenge, image: 'https://example.com/red.png' } } } },
      { id: 'blue', name: 'Blue', overrides: { [stop.id]: { challenge: { ...stop.challenge, image: 'https://example.com/blue.png' } } } },
    ];
    const red1 = huntForClueSet(hunt, { ...team, id: 'r1', clueSetId: 'red' });
    const red2 = huntForClueSet(hunt, { ...team, id: 'r2', clueSetId: 'red' });
    const blue = huntForClueSet(hunt, { ...team, id: 'b1', clueSetId: 'blue' });
    expect(red1.stops[0].challenge?.image).toBe('https://example.com/red.png');
    expect(red2.stops[0].challenge?.image).toBe('https://example.com/red.png');
    expect(blue.stops[0].challenge?.image).toBe('https://example.com/blue.png');
    const parsed = parseHuntFile(JSON.stringify({ hunt }), hunt);
    expect(parsed.ok && parsed.hunt.clueSets?.[1].overrides[stop.id].challenge?.image).toBe('https://example.com/blue.png');
  });

  it('ignores a photo or sight override on a checkpoint of another type', () => {
    const hunt = seedHunt();
    const stop = hunt.stops.find((s) => s.type !== 'Photo')!;
    hunt.clueSets = [{ id: 'holly', name: 'Holly', overrides: { [stop.id]: { photo: { decoys: [], strictness: 'normal' } as never } } }];
    expect(huntForClueSet(hunt, team).stops.find((s) => s.id === stop.id)?.photo).toBe(stop.photo);
  });

  it('round trips six teams, drops old join codes and rejects a seventh', () => {
    const hunt = seedHunt();
    hunt.clueSets = Array.from({ length: 6 }, (_, i) => ({ id: `set-${i}`, name: `Team ${i + 1}`, overrides: {} }));
    const legacy = { ...hunt, clueSets: hunt.clueSets.map((s) => ({ ...s, code: `SET-${s.id}-ABCDEFGHJK` })) };
    const parsed = parseHuntFile(JSON.stringify({ hunt: legacy }), hunt);
    expect(parsed.ok && parsed.hunt.clueSets).toEqual(hunt.clueSets);
    hunt.clueSets.push({ id: 'seventh', name: 'Seventh', overrides: {} });
    expect(parseHuntFile(JSON.stringify({ hunt }), hunt)).toMatchObject({ ok: false, error: 'A hunt can have at most six Builder teams.' });
  });

  it('allows an unfinished draft but blocks publishing an empty answer', () => {
    const hunt = seedHunt();
    hunt.clueSets = [{ id: 'holly', name: 'Holly', overrides: {
      [hunt.stops[0].id]: { answer: { value: '', match: 'exact', prompt: 'Which plant?' } },
    } }];
    const parsed = parseHuntFile(JSON.stringify({ hunt }), hunt);
    expect(parsed.ok).toBe(true);
    expect(clueSetPublishProblem(hunt)).toMatch(/accepted answer/);
    hunt.clueSets[0].overrides[hunt.stops[0].id].answer!.value = 'HOLLY';
    expect(clueSetPublishProblem(hunt)).toBeNull();
  });

  it('keeps printed join codes as codes only, and checks them before publishing', () => {
    const hunt = seedHunt();
    const code = newJoinCode('Table 1');
    expect(code).toMatch(/^TABL-[A-Z2-9]{8}$/);
    hunt.joinCodes = [{ label: 'Table 1', code }];
    expect(printedJoinCode(hunt, code.toLowerCase().replace('-', ' '))).toEqual(hunt.joinCodes[0]);
    expect(printedJoinCode(hunt, 'NOPE-NOPE-NOPE')).toBeUndefined();
    expect(joinCodeCards(hunt)).toEqual([{ id: 'print-0', name: 'Table 1', code, wave: 1, session: 'live' }]);
    const parsed = parseHuntFile(JSON.stringify({ hunt }), hunt);
    expect(parsed.ok && parsed.hunt.joinCodes).toEqual(hunt.joinCodes);
    expect(clueSetPublishProblem(hunt)).toBeNull();
    hunt.joinCodes.push({ label: 'Table 2', code });
    expect(clueSetPublishProblem(hunt)).toMatch(/used twice/);
    hunt.joinCodes[1] = { label: 'Table 2', code: 'SHORT' };
    expect(clueSetPublishProblem(hunt)).toMatch(/at least 12/);
  });

  it('needs no default photo when every Builder team has its own', () => {
    const hunt = seedHunt();
    const stop = hunt.stops[0];
    stop.type = 'Photo';
    stop.photo = { decoys: [], strictness: 'normal' };
    hunt.features = { ...hunt.features, photo: true };
    const target = { sig: 'x', aspect: 1 } as never;
    const warned = () => featureWarnings(hunt).some((w) => /Photo checkpoint/.test(w));
    expect(photoCovered(hunt, stop)).toBe(false);
    expect(warned()).toBe(true);
    hunt.clueSets = [
      { id: 'red', name: 'Red', overrides: { [stop.id]: { photo: { target, decoys: [], strictness: 'normal' } } } },
      { id: 'blue', name: 'Blue', overrides: {} },
    ];
    expect(photoCovered(hunt, stop)).toBe(false); // Blue has nothing to find
    hunt.clueSets[1].overrides[stop.id] = { photo: { target, decoys: [], strictness: 'normal' } };
    expect(photoCovered(hunt, stop)).toBe(true);
    expect(warned()).toBe(false);
  });
});

describe('Team symbols and logos', () => {
  const hunt = () => ({ ...seedHunt(), clueSets: [{ id: 'elves', name: 'Elves', symbol: '🧝', logo: '/api/media/m_00000000-0000-0000-0000-000000000000', overrides: { [seedHunt().stops[0].id]: { clue: 'Secret elf clue' } } }, { id: 'deer', name: 'Reindeers', symbol: '🦌', overrides: {} }] });
  it('a team shows its Builder team’s mark, unless the Games Master picked a piece', () => {
    expect(teamMark(hunt(), { clueSetId: 'deer' })).toEqual({ symbol: '🦌' });
    expect(teamMark(hunt(), { clueSetId: 'elves' })).toMatchObject({ symbol: '🧝', logo: expect.stringMatching(/^\/api\/media/) });
    expect(teamMark(hunt(), { clueSetId: 'elves', icon: '🚀' })).toEqual({ symbol: '🚀' });
    expect(teamMark(hunt(), {})).toEqual({});
  });
  it('keeps symbols and logos in hunt files, and sends phones the marks but not the teams’ clues', () => {
    const parsed = parseHuntFile(JSON.stringify({ hunt: { ...hunt(), clueSets: [...hunt().clueSets, { id: 'bad', name: 'Bad', symbol: 'far too long a symbol', logo: 'javascript:alert(1)', overrides: {} }] } }), seedHunt());
    expect(parsed.ok && parsed.hunt.clueSets?.map((s) => [s.symbol, s.logo?.slice(0, 10)])).toEqual([['🧝', '/api/media'], ['🦌', undefined], [undefined, undefined]]);
    const sealed = sealHunt(hunt(), 'salt', '1234');
    expect(sealed.clueSets).toBeUndefined();
    expect(JSON.stringify(sealed)).not.toContain('Secret elf clue');
    expect(teamMark(sealed, { clueSetId: 'deer' })).toEqual({ symbol: '🦌' });
  });
});
