import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseHuntFile } from './io';
import { huntIssues } from './issues';
import { stalePuzzleRefs } from './sightPuzzle';
import type { Hunt } from './types';
import type { JigsawPuzzle } from './puzzleJigsaw';
import type { MadePuzzle } from './puzzles';

// The Christmas hunt: checkpoint Team Jigsaw is a Sight checkpoint where each team assembles its own jigsaw.
const xmas = () => JSON.parse(readFileSync('test/fixtures/christmas-table-example.hunt.json', 'utf8')).hunt as Hunt;
const JIGSAW = 'stop_mxeyt5uiof15';
const elves = (h: Hunt) => h.clueSets!.find((c) => c.name === 'Team Elves')!;
const jigsawOf = (h: Hunt, name: string) => h.puzzles!.find((p: MadePuzzle) => p.name === name) as JigsawPuzzle;

/** Team Elves' reference photo, made from its jigsaw's picture. */
function linked() {
  const h = xmas();
  const p = jigsawOf(h, 'Elves Jigsaw');
  elves(h).overrides[JIGSAW].sight!.refs[0].fromPuzzle = { id: p.id, picture: p.picture! };
  return h;
}

describe('Sight photos made from a puzzle’s picture', () => {
  it('are up to date until the picture changes', () => {
    expect(stalePuzzleRefs(linked())).toEqual([]);
    expect(stalePuzzleRefs(xmas())).toEqual([]); // photos taken by hand aren't tied to anything
  });

  it('say when the picture has changed, with where to fix it', () => {
    const h = linked();
    jigsawOf(h, 'Elves Jigsaw').picture = '/api/media/m_new-picture';
    expect(stalePuzzleRefs(h)).toMatchObject([{ stopId: JIGSAW, teamId: elves(h).id, index: 0, picture: '/api/media/m_new-picture' }]);
    const issue = huntIssues(h).find((i) => i.puzzlePictures)!;
    expect(issue.text).toMatch(/^Team Jigsaw \(Team Elves\) has a reference photo of an older puzzle picture/);
    expect(issue.fix).toEqual({ stopId: JIGSAW, tab: 'arrival', teamId: elves(h).id });
  });

  it('say when the team plays another puzzle there now', () => {
    const h = linked();
    elves(h).overrides[JIGSAW].puzzleId = jigsawOf(h, 'Reindeer Jigsaw').id;
    expect(stalePuzzleRefs(h)).toMatchObject([{ puzzle: { name: 'Reindeer Jigsaw' } }]);
  });

  it('keep their tie through a hunt file', () => {
    const h = linked();
    const r = parseHuntFile(JSON.stringify({ hunt: h }), h);
    expect(r.ok && elves(r.hunt).overrides[JIGSAW].sight!.refs[0].fromPuzzle).toEqual({ id: jigsawOf(h, 'Elves Jigsaw').id, picture: jigsawOf(h, 'Elves Jigsaw').picture });
  });
});
