import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blankHunt } from './games';
import { parseHuntFile } from './io';
import { CHRISTMAS_PRINTABLES, printableAssetUrl, printableDownloadName, printablesForHunt } from './printableCatalog';
import type { Hunt } from './types';

describe('printable descriptions and old Christmas copies', () => {
  it('describes every bundled Christmas SVG', () => {
    expect(CHRISTMAS_PRINTABLES).toHaveLength(15);
    for (const file of CHRISTMAS_PRINTABLES) {
      expect(file.description?.length).toBeGreaterThan(20);
      expect(file.group).toMatch(/^Checkpoint [57]/);
      expect(readFileSync(`public${file.path}`, 'utf8')).toContain('<svg');
    }
  });

  it('groups four Christmas packs with three team files and three shared files', () => {
    const hunt = JSON.parse(readFileSync('hunts/christmas-table.hunt.json', 'utf8')).hunt as Hunt;
    const files = printablesForHunt(hunt);
    expect(files.filter((f) => !f.teamPack)).toHaveLength(3);
    expect(files.every((f) => f.label.includes(f.checkpointId === 'carols' ? 'The Carol Code' : 'Wrap the Last Present'))).toBe(true);
    expect(printableDownloadName(files.find((f) => f.path.endsWith('mask-holly.svg'))!)).toContain('checkpoint-5-the-carol-code');
    for (const team of ['Team A', 'Team B', 'Team C', 'Team D']) {
      expect(files.filter((f) => f.teamPack === team).map((f) => f.path)).toHaveLength(3);
    }
  });

  it('with Builder teams, bundled files for teams the hunt doesn’t have are spare, not packs', () => {
    const hunt = JSON.parse(readFileSync('hunts/christmas-table.hunt.json', 'utf8')).hunt as Hunt;
    hunt.clueSets = [{ id: 'a', name: 'Team A', overrides: {} }, { id: 'b', name: 'team b', overrides: {} }];
    const files = printablesForHunt(hunt);
    expect([...new Set(files.map((f) => f.teamPack).filter(Boolean))]).toEqual(['Team A', 'team b']);
    expect([...new Set(files.map((f) => f.spareFor).filter(Boolean))]).toEqual(['Team C', 'Team D']);
    expect(files.filter((f) => !f.teamPack && !f.spareFor)).toHaveLength(3);
    // A spare file's name drops the team it was made for; a pack's keeps it.
    expect(files.find((f) => f.path.endsWith('grid-mitten.svg'))?.label).toMatch(/· mitten grid$/);
    expect(files.find((f) => f.path.endsWith('grid-holly.svg'))?.label).toMatch(/Team A holly grid$/);
  });

  it('uses Builder clue set names for custom file packs and preserves explicit shared files', () => {
    const hunt = blankHunt('Example');
    hunt.clueSets = [{ id: 'holly', name: 'Holly team', overrides: {} }];
    hunt.printables = [
      { label: 'Holly card', path: '/printables/custom/holly.svg', teamPack: 'holly' },
      { label: 'Shared card', path: CHRISTMAS_PRINTABLES[0].path, teamPack: '' },
    ];
    expect(printablesForHunt(hunt).map((f) => f.teamPack)).toEqual(['Holly team', undefined]);
    const parsed = parseHuntFile(JSON.stringify({ hunt }), hunt);
    expect(parsed.ok && parsed.hunt.printables?.map((f) => f.teamPack)).toEqual(['holly', '']);
  });

  it('shows the bundled files for an older copy with no download metadata', () => {
    const hunt = JSON.parse(readFileSync('hunts/christmas-table.hunt.json', 'utf8')).hunt as Hunt;
    delete hunt.printables;
    expect(printablesForHunt(hunt)).toHaveLength(15);
    expect(printablesForHunt(blankHunt('Another game'))).toEqual([]);
  });

  it('uses fresh URLs for bundled files, including older imported links', () => {
    for (const file of CHRISTMAS_PRINTABLES) expect(printableAssetUrl(file.path)).toMatch(/\?v=[a-f0-9]+$/);
    expect(printableAssetUrl('/printables/another-game/card.pdf')).toBe('/printables/another-game/card.pdf');
  });

  it('keeps a game’s custom label and fills in known preview details', () => {
    const hunt = blankHunt('Example');
    hunt.printables = [{ label: 'My parcel cut file', path: CHRISTMAS_PRINTABLES[9].path }];
    expect(printablesForHunt(hunt)[0]).toMatchObject({ label: 'My parcel cut file', group: 'Checkpoint 7 · Folded present' });
  });

  it('updates older Christmas download labels without changing custom labels', () => {
    const hunt = blankHunt('Example');
    hunt.printables = [{ label: 'Stop 5 · Team A holly grid', path: CHRISTMAS_PRINTABLES[1].path, group: 'Stop 5 · Carol masks' }];
    expect(printablesForHunt(hunt)[0]).toMatchObject({ label: 'Checkpoint 5 · Team A holly grid', group: 'Checkpoint 5 · Carol masks' });
  });
});
