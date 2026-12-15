import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blankHunt } from './games';
import { exportPackage, parseHuntFile } from './io';
import { CHRISTMAS_PRINTABLES, printableAssetUrl, printableDownloadName, printableFormat, printablesForHunt } from './printableCatalog';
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
    const hunt = JSON.parse(readFileSync('test/fixtures/christmas-table.hunt.json', 'utf8')).hunt as Hunt;
    const files = printablesForHunt(hunt);
    expect(files.filter((f) => !f.teamPack)).toHaveLength(3);
    expect(files.every((f) => f.label.includes(f.checkpointId === 'carols' ? 'The Carol Code' : 'Wrap the Last Present'))).toBe(true);
    expect(printableDownloadName(files.find((f) => f.path.endsWith('mask-holly.svg'))!)).toContain('checkpoint-5-the-carol-code');
    for (const team of ['Team A', 'Team B', 'Team C', 'Team D']) {
      expect(files.filter((f) => f.teamPack === team).map((f) => f.path)).toHaveLength(3);
    }
  });

  it('with Builder teams, bundled files for teams the hunt doesn’t have are spare, not packs', () => {
    const hunt = JSON.parse(readFileSync('test/fixtures/christmas-table.hunt.json', 'utf8')).hunt as Hunt;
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
    const hunt = JSON.parse(readFileSync('test/fixtures/christmas-table.hunt.json', 'utf8')).hunt as Hunt;
    delete hunt.printables;
    expect(printablesForHunt(hunt)).toHaveLength(15);
    expect(printablesForHunt(blankHunt('Another game'))).toEqual([]);
  });

  it('uses fresh URLs for bundled files, including older imported links', () => {
    for (const file of CHRISTMAS_PRINTABLES) expect(printableAssetUrl(file.path)).toMatch(/\?v=[a-f0-9]+$/);
    expect(printableAssetUrl('/printables/another-game/card.pdf')).toBe('/printables/another-game/card.pdf');
  });

  it('keeps a game’s custom label and fills in known preview details', () => {
    const hunt = JSON.parse(readFileSync('test/fixtures/christmas-table.hunt.json', 'utf8')).hunt as Hunt;
    hunt.printables = [{ label: 'My parcel cut file', path: CHRISTMAS_PRINTABLES[9].path }];
    expect(printablesForHunt(hunt)[0]).toMatchObject({ label: 'Checkpoint 7 · Wrap the Last Present · My parcel cut file', group: 'Checkpoint 7 · Wrap the Last Present', kind: 'Folded present' });
  });

  it('updates older Christmas download labels to where the checkpoint is now', () => {
    const hunt = JSON.parse(readFileSync('test/fixtures/christmas-table.hunt.json', 'utf8')).hunt as Hunt;
    hunt.stops.splice(1, 1); // the Carol Code moves up to checkpoint 4
    hunt.printables = [{ label: 'Stop 5 · Team A holly grid', path: CHRISTMAS_PRINTABLES[1].path, group: 'Stop 5 · Carol masks' }];
    expect(printablesForHunt(hunt)[0]).toMatchObject({ label: 'Checkpoint 4 · The Carol Code · Team A holly grid', group: 'Checkpoint 4 · The Carol Code' });
  });

  it('gives the parcel files saved under their earlier names their current ones', () => {
    const hunt = JSON.parse(readFileSync('test/fixtures/christmas-table.hunt.json', 'utf8')).hunt as Hunt;
    const at = (name: string) => CHRISTMAS_PRINTABLES.find((f) => f.path.endsWith(`christmas-present-${name}.svg`))!.path;
    hunt.printables = [
      { label: 'Checkpoint 7 · Parcel net (cut and score)', path: at('net') },
      { label: 'Checkpoint 7 · Common symbol face', path: at('insert-back') },
      { label: 'Checkpoint 7 · Team B hidden letter face', path: at('insert-bell') },
      { label: 'Checkpoint 7 · My own name', path: at('insert-holly') },
    ];
    expect(printablesForHunt(hunt).map((f) => f.label.replace(/^Checkpoint \d+ · [^·]+ · /, ''))).toEqual([
      'Parcel wrapper (cut and score)', 'Insert card: symbol side', 'Team B insert card: bell letter side', 'My own name',
    ]);
  });

  it('drops bundled files whose checkpoint is gone, and a saved checkpoint number with it', () => {
    const hunt = JSON.parse(readFileSync('test/fixtures/christmas-table.hunt.json', 'utf8')).hunt as Hunt;
    hunt.stops = hunt.stops.filter((s) => s.id !== 'present');
    hunt.printables = [
      { label: 'Checkpoint 8 · Wrap the Last Present · Parcel net', path: CHRISTMAS_PRINTABLES[9].path, group: 'Checkpoint 8 · Wrap the Last Present', checkpointId: '' },
      { label: 'Checkpoint 8 · Score sheet', path: '/printables/custom/score.svg', group: 'Checkpoint 8 · Score sheet', checkpointId: '' },
    ];
    const [net, sheet] = printablesForHunt(hunt);
    expect(net.unused).toBe(true);
    expect(sheet).toMatchObject({ label: 'Score sheet', group: 'Score sheet', kind: 'Uploaded' });
    expect(sheet.unused).toBeUndefined();
  });

  it('keeps a file the organiser marked not needed, hidden, through saving', () => {
    const hunt = JSON.parse(readFileSync('test/fixtures/christmas-table.hunt.json', 'utf8')).hunt as Hunt;
    hunt.printables = CHRISTMAS_PRINTABLES.map((f, i) => (i === 11 ? { ...f, hidden: true } : { ...f }));
    expect(printablesForHunt(hunt)[11].hidden).toBe(true);
    const parsed = parseHuntFile(JSON.stringify({ hunt }), hunt);
    expect(parsed.ok && parsed.hunt.printables?.filter((f) => f.hidden).map((f) => f.path)).toEqual([CHRISTMAS_PRINTABLES[11].path]);
  });

  it('keeps an uploaded file, its pages and its pack through a hunt file, and nothing it shouldn’t', async () => {
    const hunt = JSON.parse(readFileSync('test/fixtures/christmas-table.hunt.json', 'utf8')).hunt as Hunt;
    const pdf = '/api/media/m_00000000-0000-0000-0000-0000000000aa';
    const page = '/api/media/m_00000000-0000-0000-0000-0000000000bb';
    hunt.printables = [
      { label: 'How to play', path: pdf, fileName: 'how-to-play.pdf', checkpointId: '', teamPack: '', pack: 'player', perTeam: true, pages: [{ src: page, w: 148, h: 210 }] },
      { label: 'Web file', path: 'https://example.com/x.pdf' }, // only this hunt's own files
      { label: 'Bad pages', path: page, pages: [{ src: 'javascript:alert(1)', w: 10, h: 10 }, { src: page, w: 0, h: 99 }] },
      { label: 'No pack', path: pdf.replace('aa', 'cc'), pages: [{ src: page, w: 99999, h: 1 }] },
    ];
    const parsed = parseHuntFile(JSON.stringify({ hunt }), hunt);
    if (!parsed.ok) throw new Error(parsed.error);
    const [card, bad, noPack] = parsed.hunt.printables!;
    expect(card).toMatchObject({ label: 'How to play', path: pdf, fileName: 'how-to-play.pdf', pack: 'player', perTeam: true, pages: [{ src: page, w: 148, h: 210 }] });
    expect(parsed.hunt.printables).toHaveLength(3);
    expect(bad.pages).toBeUndefined(); // no usable page: a download only
    expect(noPack).toMatchObject({ pack: 'organiser', pages: [{ w: 600, h: 5 }] }); // never the player pack by default; sizes kept sane
    expect(printablesForHunt(parsed.hunt)[0]).toMatchObject({ kind: 'Uploaded', fileName: 'how-to-play.pdf' });
    expect(printableFormat(printablesForHunt(parsed.hunt)[0])).toBe('PDF');
    // Exported with the files inside, and back: the PDF and its page come in as data, to store again.
    const file = await exportPackage({ hunt: parsed.hunt }, async (url) => (url === pdf ? 'data:application/pdf;base64,JVBERi0=' : 'data:image/png;base64,iVBORw0KGgo='));
    const back = parseHuntFile(file, hunt);
    if (!back.ok) throw new Error(back.error);
    expect(back.hunt.printables![0]).toMatchObject({ path: 'data:application/pdf;base64,JVBERi0=', pages: [{ src: 'data:image/png;base64,iVBORw0KGgo=' }] });
  });

  it('a kit file saved with no checkpoint counts as removed, labelled with its own checkpoint', () => {
    const hunt = JSON.parse(readFileSync('test/fixtures/christmas-table.hunt.json', 'utf8')).hunt as Hunt;
    hunt.printables = CHRISTMAS_PRINTABLES.map((f, i) => (i === 10 ? { ...f, checkpointId: '' } : { ...f }));
    expect(printablesForHunt(hunt)[10]).toMatchObject({ hidden: true, checkpointId: 'present', group: 'Checkpoint 7 · Wrap the Last Present' });
    expect(printablesForHunt(hunt)[10].unused).toBeUndefined();
    // An uploaded file with no checkpoint is just that.
    hunt.printables[0] = { label: 'Menu', path: '/printables/custom/menu.svg', checkpointId: '' };
    expect(printablesForHunt(hunt)[0].hidden).toBeUndefined();
  });

  it('a made puzzle at a checkpoint replaces its bundled files', () => {
    const hunt = JSON.parse(readFileSync('test/fixtures/christmas-table.hunt.json', 'utf8')).hunt as Hunt;
    hunt.puzzles = [{ id: 'pz', kind: 'sliceform', name: 'Torch shadow', stopId: 'carols', answer: 'STAR' } as unknown as NonNullable<Hunt['puzzles']>[number]];
    const files = printablesForHunt(hunt);
    expect(files.filter((f) => f.checkpointId === 'carols').every((f) => f.unused)).toBe(true);
    expect(files.filter((f) => f.checkpointId === 'present').some((f) => f.unused)).toBe(false);
  });

  it('gives the bundled table kits to Builder teams in order; kits beyond them are spare', () => {
    const hunt = JSON.parse(readFileSync('test/fixtures/christmas-table.hunt.json', 'utf8')).hunt as Hunt;
    hunt.clueSets = [{ id: 'e', name: 'Elves', overrides: {} }, { id: 'r', name: 'Reindeer', overrides: {} }];
    const files = printablesForHunt(hunt);
    expect(files.filter((f) => f.teamPack === 'Elves').map((f) => f.path.split('-').at(-1))).toEqual(['holly.svg', 'holly.svg', 'holly.svg']);
    expect(files.filter((f) => f.teamPack === 'Reindeer')).toHaveLength(3);
    expect([...new Set(files.map((f) => f.spareFor).filter(Boolean))]).toEqual(['Team C', 'Team D']);
    expect(files.find((f) => f.path.endsWith('grid-holly.svg'))?.label).toMatch(/· holly grid$/);
    // One the organiser made shared stays shared.
    hunt.printables = CHRISTMAS_PRINTABLES.map((f, i) => (i === 1 ? { ...f, teamPack: '' } : { ...f }));
    expect(printablesForHunt(hunt)[1].teamPack).toBeUndefined();
  });
});
