import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { seedHunt } from '../../test/fixtures/sedgeford';
import { checkpointNeeds, checkpointSummary } from './checkpointInfo';
import { stopVersion } from './clueSets';
import { parseHuntFile } from './io';
import { choosePuzzleFor, puzzleFor } from './puzzles';
import { clearTeamAt, clearTeamPart, giveTeamPart, teamPartsAt, teamsWithPart } from './teamParts';
import type { Hunt } from './types';

const christmas = (): Hunt => {
  const r = parseHuntFile(readFileSync('test/fixtures/christmas-table-example.hunt.json', 'utf8'), seedHunt());
  if (!r.ok) throw new Error(r.error);
  return r.hunt;
};
const stopOf = (h: Hunt, name: string) => h.stops.find((s) => s.name === name)!;

describe('A team’s own parts of a checkpoint', () => {
  it('lists what each team has of its own in the Christmas table hunt', () => {
    const h = christmas();
    for (const team of h.clueSets!) {
      expect(Object.fromEntries(h.stops.map((s) => [s.name, teamPartsAt(s, team)]).filter(([, p]) => p.length))).toEqual({
        'A Cracker to Start': ['hints', 'answer'],
        'Team Jigsaw': ['sight', 'puzzle'],
        'Wrap the Last Present': ['clue'],
        'The Twelfth Delivery': ['clue', 'hints', 'answer'],
        'The Shadow Dome': ['answer'],
        'Untangle the Lights': ['clue', 'hints', 'answer'],
        'The Carol Code': ['hints', 'challenge', 'answer'],
      });
    }
  });

  it('gives and clears one part without touching the others or the other team', () => {
    const h = christmas();
    const [elves, deer] = h.clueSets!;
    const carol = stopOf(h, 'The Carol Code');
    const before = structuredClone(deer.overrides);
    giveTeamPart(h, carol.id, elves.id, 'clue');
    expect(elves.overrides[carol.id].clue).toBe(carol.clue);
    clearTeamPart(h, carol.id, elves.id, 'challenge');
    expect(teamPartsAt(carol, elves)).toEqual(['clue', 'hints', 'answer']);
    expect(stopVersion(h, carol, elves.id).challenge).toEqual(carol.challenge);
    expect(deer.overrides).toEqual(before);
  });

  it('blank hints use the default’s; clearing the last part leaves nothing behind', () => {
    const h = seedHunt();
    h.clueSets = [{ id: 'red', name: 'Red', overrides: {} }];
    const s = h.stops[0];
    giveTeamPart(h, s.id, 'red', 'hints');
    expect(stopVersion(h, s, 'red').hints).toEqual(s.hints);
    clearTeamPart(h, s.id, 'red', 'hints');
    expect(h.clueSets[0].overrides).toEqual({});
  });

  it('a team can’t have its own mini-game where the default has none (players would never see it)', () => {
    const h = christmas();
    const dome = stopOf(h, 'The Shadow Dome');
    giveTeamPart(h, dome.id, h.clueSets![0].id, 'challenge');
    expect(h.clueSets![0].overrides[dome.id].challenge).toBeUndefined();
  });

  it('a team’s own question switches Answers on', () => {
    const h = seedHunt();
    h.clueSets = [{ id: 'red', name: 'Red', overrides: {} }];
    h.features = { ...h.features!, answers: false };
    giveTeamPart(h, h.stops[0].id, 'red', 'answer');
    expect(h.features.answers).toBe(true);
  });

  it('a puzzle nobody plays once a team goes back to the default is kept for later', () => {
    const h = christmas();
    const [elves, deer] = h.clueSets!;
    const jig = stopOf(h, 'Team Jigsaw');
    const own = puzzleFor(h, jig.id, elves.id)!;
    clearTeamPart(h, jig.id, elves.id, 'puzzle');
    expect(puzzleFor(h, jig.id, elves.id)).toBeUndefined();
    expect(h.puzzles!.find((p) => p.id === own.id)!.stopId).toBe('');
    expect(puzzleFor(h, jig.id, deer.id)?.name).toBe('Reindeer Jigsaw');
    choosePuzzleFor(h, jig.id, elves.id, own.id);
    expect(puzzleFor(h, jig.id, elves.id)?.id).toBe(own.id);
    expect(teamsWithPart(h, jig, 'puzzle')).toHaveLength(2);
  });

  it('clears a whole team’s version', () => {
    const h = christmas();
    const elves = h.clueSets![0];
    const jig = stopOf(h, 'Team Jigsaw');
    clearTeamAt(h, jig.id, elves.id);
    expect(elves.overrides[jig.id]).toBeUndefined();
  });
});

describe('A checkpoint in a few words', () => {
  it('counts what only the teams have', () => {
    const h = christmas();
    expect(checkpointSummary(h, stopOf(h, 'Team Jigsaw'))).toBe('Camera, puzzle');
    expect(checkpointSummary(h, stopOf(h, 'The Shadow Dome'))).toBe('Puzzle, question');
    expect(checkpointSummary(h, h.stops.at(-1)!)).toMatch(/^Real /);
  });

  it('a finished hunt needs nothing: every team’s own question or picture stands in for the default', () => {
    const h = christmas();
    for (const s of h.stops) for (const t of ['', ...h.clueSets!.map((x) => x.id)]) expect(checkpointNeeds(h, s, t), `${s.name} ${t}`).toEqual([]);
  });

  it('says what one team is missing', () => {
    const h = christmas();
    const [elves, deer] = h.clueSets!;
    const jig = stopOf(h, 'Team Jigsaw');
    const dome = stopOf(h, 'The Shadow Dome');
    clearTeamPart(h, jig.id, elves.id, 'sight');
    clearTeamPart(h, dome.id, elves.id, 'answer');
    expect(checkpointNeeds(h, jig, elves.id)).toEqual([{ text: 'Needs a picture', tab: 'arrival' }]);
    expect(checkpointNeeds(h, jig)).toEqual([{ text: 'Needs a picture', tab: 'arrival' }]);
    expect(checkpointNeeds(h, jig, deer.id)).toEqual([]);
    expect(checkpointNeeds(h, dome, elves.id)).toEqual([{ text: 'Needs something to do', tab: 'activity' }]);
  });

  it('hot or cold needs a real GPS location, and a code can’t be used twice', () => {
    const h = seedHunt();
    const s = h.stops[0];
    s.hotCold.enabled = true;
    delete s.gps;
    s.code = h.stops[1].code;
    expect(checkpointNeeds(h, s).map((n) => n.text)).toEqual(expect.arrayContaining(['Needs GPS', 'Code used twice']));
  });
});
