import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { joinCodeCards } from './clueSets';
import { blankHunt } from './games';
import { parseHuntFile } from './io';
import { DEFAULT_OPTIONS, packHtml, packSheets } from './print';
import { J8160, puzzleStickers } from './stickers';
import type { Hunt, Team } from './types';

const read = (f: string): Hunt => {
  const r = parseHuntFile(readFileSync(`test/fixtures/${f}`, 'utf8'), blankHunt(''));
  if (!r.ok) throw new Error(r.error);
  return r.hunt;
};
const xmas = read('christmas-table-example.hunt.json');
const team = (name: string, clueSetId?: string, icon?: string): Team => ({ id: name, name, code: `C-${name}`, wave: 1, session: 'live', ...(clueSetId ? { clueSetId } : {}), ...(icon ? { icon } : {}) });
const pack = (hunt: Hunt, teams: Team[], sheets = { stickers: true }) =>
  packHtml({ hunt, teams, setup: [], kit: [], joinUrl: 'x', tagUrl: (c) => c, qr: () => '<svg></svg>' }, { ...DEFAULT_OPTIONS, pack: 'crew', sheets });

describe('puzzle stickers', () => {
  it('makes one per puzzle per Builder team, in checkpoint order, with its name, mark and checkpoint', () => {
    const list = puzzleStickers(xmas, joinCodeCards(xmas));
    const placed = (xmas.puzzles ?? []).filter((p) => xmas.stops.some((s) => s.id === p.stopId));
    expect(list.length).toBeGreaterThanOrEqual(placed.length);
    expect(list[0]).toMatchObject({ team: 'Team Elves', mark: { symbol: '🧝' }, checkpoint: expect.stringMatching(/^\d+ · /) });
    const order = list.map((s) => Number(s.checkpoint.split(' ')[0]));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(list.map((s) => s.team))).toEqual(new Set(['Team Elves', 'Team Reindeers']));
  });

  it('gives each live team playing a Builder team its own sticker, with its own name too', () => {
    const elves = xmas.clueSets![0];
    const list = puzzleStickers(xmas, [team('Table 1', elves.id), team('Table 2', elves.id)]).filter((s) => s.team === elves.name);
    const perPuzzle = puzzleStickers(xmas, []).filter((s) => s.team === elves.name).length;
    expect(list).toHaveLength(perPuzzle * 2);
    expect(list.slice(0, 2).map((s) => s.also)).toEqual(['Table 1', 'Table 2']);
  });

  it('without Builder teams, one per team with its piece, or one to write a name on', () => {
    const plain: Hunt = { ...xmas, clueSets: [], joinCodes: [] };
    const placed = (plain.puzzles ?? []).filter((p) => p.kind !== 'gridMask' && plain.stops.some((s) => s.id === p.stopId));
    expect(placed.length).toBeGreaterThan(0);
    const two = puzzleStickers(plain, [team('Hawthorn', undefined, '🦉'), team('Rowan')]);
    expect(two.filter((s) => s.team === 'Hawthorn')[0].mark).toEqual({ symbol: '🦉' });
    expect(two.filter((s) => s.team === 'Rowan').length).toBe(two.filter((s) => s.team === 'Hawthorn').length);
    expect(puzzleStickers(plain, []).every((s) => s.team === '')).toBe(true);
  });

  it('prints on J8160 sheets, 21 to an A4 page with no margin, only when ticked', () => {
    expect(packSheets({ ...DEFAULT_OPTIONS, pack: 'crew' })).not.toContain('stickers');
    expect(pack(xmas, [], {} as never)).not.toContain('sticker-page"');
    const many = Array.from({ length: 12 }, (_, i) => team(`T${i}`, xmas.clueSets![i % 2].id));
    const n = puzzleStickers(xmas, many).length;
    const h = pack(xmas, many);
    expect(h.split('class="page sticker-page"').length - 1).toBe(Math.ceil(n / J8160.perSheet));
    expect(h.split('class="sticker"').length - 1).toBe(n);
    expect(h).toContain('@page stickers { size: A4; margin: 0; }');
    expect(h).toContain(`grid-template-columns: repeat(3, 63.5mm); grid-auto-rows: 38.1mm; column-gap: 2.54mm`);
    expect(pack({ ...xmas, puzzles: [] }, [])).toContain('No puzzles at checkpoints yet');
  });
});
