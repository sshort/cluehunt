import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blankHunt } from './games';
import { CHRISTMAS_PRINTABLES, printableAssetUrl, printablesForHunt } from './printableCatalog';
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
