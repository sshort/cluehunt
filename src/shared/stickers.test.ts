import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defaultChallenge } from './challenges';
import { joinCodeCards } from './clueSets';
import { blankHunt } from './games';
import { parseHuntFile } from './io';
import { stickersHtml } from './print';
import { checkpointKinds, checkpointStickers, J8160, labelsBefore, MAX_COPIES, nextLabel, stickerSheets, stickerTeams, teamStickers } from './stickers';
import type { Hunt, Stop, Team } from './types';

const read = (f: string): Hunt => {
  const r = parseHuntFile(readFileSync(`test/fixtures/${f}`, 'utf8'), blankHunt(''));
  if (!r.ok) throw new Error(r.error);
  return r.hunt;
};
const xmas = read('christmas-table-example.hunt.json');
const team = (name: string, clueSetId?: string, icon?: string): Team => ({ id: name, name, code: `C-${name}`, wave: 1, session: 'live', ...(clueSetId ? { clueSetId } : {}), ...(icon ? { icon } : {}) });
const puzzled = xmas.stops.filter((s) => xmas.puzzles!.some((p) => p.stopId === s.id)).map((s) => s.id);
const bare = xmas.stops.find((s) => !puzzled.includes(s.id))!;

describe('checkpoint stickers', () => {
  it('makes one per puzzle per Builder team, in checkpoint order, with its name, mark and checkpoint', () => {
    const list = checkpointStickers(xmas, joinCodeCards(xmas), puzzled);
    const placed = (xmas.puzzles ?? []).filter((p) => xmas.stops.some((s) => s.id === p.stopId));
    expect(list.length).toBeGreaterThanOrEqual(placed.length);
    expect(list[0]).toMatchObject({ team: 'Team Elves', mark: { symbol: '🧝' }, checkpoint: expect.stringMatching(/^\d+ · /) });
    const order = list.map((s) => Number(s.checkpoint!.split(' ')[0]));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(list.map((s) => s.team))).toEqual(new Set(['Team Elves', 'Team Reindeers']));
  });

  it('gives each live team playing a Builder team its own sticker, with its own name too', () => {
    const elves = xmas.clueSets![0];
    const list = checkpointStickers(xmas, [team('Table 1', elves.id), team('Table 2', elves.id)], puzzled).filter((s) => s.team === elves.name);
    const perPuzzle = checkpointStickers(xmas, [], puzzled).filter((s) => s.team === elves.name).length;
    expect(list).toHaveLength(perPuzzle * 2);
    expect(list.slice(0, 2).map((s) => s.also)).toEqual(['Table 1', 'Table 2']);
  });

  it('without Builder teams, one per team with its piece, or one to write a name on', () => {
    const plain: Hunt = { ...xmas, clueSets: [], joinCodes: [] };
    const placed = (plain.puzzles ?? []).filter((p) => p.kind !== 'gridMask' && plain.stops.some((s) => s.id === p.stopId));
    expect(placed.length).toBeGreaterThan(0);
    const two = checkpointStickers(plain, [team('Hawthorn', undefined, '🦉'), team('Rowan')], puzzled);
    expect(two.filter((s) => s.team === 'Hawthorn')[0].mark).toEqual({ symbol: '🦉' });
    expect(two.filter((s) => s.team === 'Rowan').length).toBe(two.filter((s) => s.team === 'Hawthorn').length);
    expect(checkpointStickers(plain, [], puzzled).every((s) => s.team === '')).toBe(true);
  });

  it('prints on J8160 sheets, 21 to an A4 page with no margin, in a document of its own', () => {
    const many = Array.from({ length: 12 }, (_, i) => team(`T${i}`, xmas.clueSets![i % 2].id));
    const list = checkpointStickers(xmas, many, puzzled);
    const h = stickersHtml(xmas, list);
    expect(h.split('class="sticker-page"').length - 1).toBe(Math.ceil(list.length / J8160.perSheet));
    expect(h.split('class="sticker"').length - 1).toBe(list.length);
    expect(h).toContain('@page { size: A4; margin: 0; }');
    expect(h).toContain('grid-template-columns: repeat(3, 63.5mm); grid-auto-rows: 38.1mm; column-gap: 2.54mm');
    expect(stickersHtml(xmas, [])).toContain('Pick checkpoints or teams');
  });

  it('makes them only for the checkpoints picked, in checkpoint order', () => {
    expect(checkpointStickers(xmas, [], [])).toEqual([]);
    const names = (ids: string[]) => [...new Set(checkpointStickers(xmas, [], ids).map((s) => s.checkpoint))];
    expect(names([bare.id, puzzled[0]])).toEqual(names([puzzled[0], bare.id]));
    expect(names([bare.id, puzzled[0]])).toHaveLength(2);
  });

  it('gives each team one at a checkpoint without a puzzle, naming no puzzle', () => {
    const list = checkpointStickers(xmas, [], [bare.id]);
    expect(list.map((s) => s.team)).toEqual(['Team Elves', 'Team Reindeers']);
    expect(list.every((s) => s.puzzle === undefined)).toBe(true);
    const plain: Hunt = { ...xmas, clueSets: [], joinCodes: [], puzzles: [] };
    const two = checkpointStickers(plain, [team('Hawthorn'), team('Rowan')], [bare.id]);
    expect(two.map((s) => s.team)).toEqual(['Hawthorn', 'Rowan']);
    expect(checkpointStickers(plain, [], [bare.id])).toMatchObject([{ team: '' }]);
    expect(stickersHtml(plain, two)).not.toContain('undefined');
  });

  it('prints copies of each, together, as many as each checkpoint asks for', () => {
    const [a, b] = puzzled;
    const one = checkpointStickers(xmas, [], [a, b]);
    const list = checkpointStickers(xmas, [], [a, b], (id) => (id === a ? 3 : 1));
    const ofA = checkpointStickers(xmas, [], [a]).length;
    expect(list).toHaveLength(one.length + ofA * 2);
    expect(list.slice(0, 3)).toEqual([one[0], one[0], one[0]]);
    expect(checkpointStickers(xmas, [], [a], () => 0)).toEqual([]);
    expect(checkpointStickers(xmas, [], [a], () => 1e9)).toHaveLength(ofA * MAX_COPIES);
  });

  it('makes team stickers for no checkpoint, as many as asked for each team', () => {
    const [elves, deer] = stickerTeams(xmas, []);
    expect([elves.team, deer.team]).toEqual(['Team Elves', 'Team Reindeers']);
    const list = teamStickers(xmas, [], { [elves.key]: 4, [deer.key]: 2 });
    expect(list.map((s) => s.team)).toEqual([...Array(4).fill('Team Elves'), ...Array(2).fill('Team Reindeers')]);
    expect(list.every((s) => s.checkpoint === undefined && s.puzzle === undefined)).toBe(true);
    expect(list[0].mark).toEqual({ symbol: '🧝' });
    expect(teamStickers(xmas, [], {})).toEqual([]);
    const h = stickersHtml(xmas, list);
    expect(h).toContain('sticker-plain');
    expect(h).not.toContain('undefined');
    // Live teams get their own, and a hunt with no teams one to write on.
    const live = stickerTeams(xmas, [team('Table 1', xmas.clueSets![0].id), team('Table 2', xmas.clueSets![0].id)]);
    expect(live.map((t) => t.also)).toEqual(['Table 1', 'Table 2', undefined]);
    expect(new Set(live.map((t) => t.key)).size).toBe(3);
    expect(stickerTeams({ ...xmas, clueSets: [], joinCodes: [] }, []).map((t) => t.team)).toEqual(['']);
  });

  it('starts at a label on a part-used sheet, and says where the next one starts', () => {
    expect(labelsBefore(1, 1)).toBe(0);
    expect(labelsBefore(3, 2)).toBe(7);
    expect(labelsBefore(J8160.rows, J8160.cols)).toBe(J8160.perSheet - 1);
    expect(stickerSheets(0, 7)).toBe(0);
    expect(stickerSheets(14, 7)).toBe(1);
    expect(stickerSheets(15, 7)).toBe(2);
    expect(nextLabel(4, 7)).toEqual({ row: 4, col: 3 });
    expect(nextLabel(14, 7)).toBeUndefined();
    const list = teamStickers(xmas, [], { [stickerTeams(xmas, [])[0].key]: 15 });
    const h = stickersHtml(xmas, list, false, 7);
    expect(h.split('class="sticker-used"').length - 1).toBe(7);
    const pages = h.split('class="sticker-page"').slice(1);
    expect(pages.map((x) => x.split('class="sticker sticker-plain"').length - 1)).toEqual([14, 1]);
  });

  it('sorts checkpoints into types by what any team does there', () => {
    const base = { ...bare, challenge: undefined, answer: undefined };
    const hunt: Hunt = { ...xmas, clueSets: [], stops: [base] };
    const kinds = (s: Partial<Stop>, h: Partial<Hunt> = {}) => checkpointKinds({ ...hunt, ...h }, { ...base, ...s });
    expect(kinds({})).toEqual(['other']);
    expect(kinds({ challenge: defaultChallenge('activity') })).toEqual(['activity']);
    expect(kinds({ challenge: defaultChallenge('dial'), answer: { value: 'x', match: 'exact', prompt: '?' } })).toEqual(['game', 'question']);
    expect(kinds({ challenge: defaultChallenge('dial') }, { clueSets: [{ id: 'e', name: 'Elves', overrides: { [base.id]: { challenge: defaultChallenge('activity') } } }] })).toEqual(['activity', 'game']);
    expect(checkpointKinds(xmas, xmas.stops.find((s) => s.id === puzzled[0])!)).toContain('puzzle');
  });
});
