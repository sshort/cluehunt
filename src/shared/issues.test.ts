import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { featuresOf } from './features';
import { huntIssues } from './issues';
import { seedHunt } from '../../test/fixtures/sedgeford';
import type { Hunt } from './types';

const fix = (h: Hunt, text: RegExp) => {
  const i = huntIssues(h).find((x) => text.test(x.text));
  i!.quickFix!.apply(h);
  return h;
};

describe('huntIssues', () => {
  it('finds nothing in a game that adds up (each team answers its own question)', () => {
    const h = JSON.parse(readFileSync('test/fixtures/christmas-table-example.hunt.json', 'utf8')).hunt as Hunt;
    h.puzzles = h.puzzles!.filter((p) => p.stopId); // its spare Letter grid: below
    expect(huntIssues(h)).toEqual([]);
    const dome = h.stops.find((s) => s.name === 'The Shadow Dome')!;
    delete h.clueSets![0].overrides[dome.id];
    expect(huntIssues(h).find((i) => /nothing for players/.test(i.text))?.fix).toEqual({ stopId: dome.id, tab: 'activity' });
  });

  it('wants a real GPS location for hot or cold', () => {
    expect(huntIssues(seedHunt(0)).map((i) => i.fix)).toEqual([{ stopId: seedHunt(0).stops.find((s) => s.hotCold.enabled)!.id, tab: 'place' }]);
  });

  it('fixes a switched-off feature in one tap', () => {
    const h = seedHunt(0);
    h.features = { ...featuresOf(h), hotCold: false };
    h.stops[1].hotCold.enabled = true;
    expect(huntIssues(h).find((i) => i.quickFix)).toMatchObject({ fix: 'features', quickFix: { label: 'Switch on Hot or cold' } });
    expect(featuresOf(fix(h, /hot or cold/)).hotCold).toBe(true);
  });

  it('switches on what a checkpoint’s type needs', () => {
    const h = seedHunt(0);
    const i = h.stops.findIndex((s) => s.type === 'QR');
    h.features = { ...featuresOf(h), qr: false };
    expect(huntIssues(h).find((x) => /type that’s/.test(x.text))?.fix).toEqual({ stopId: h.stops[i].id, tab: 'arrival' });
    expect(featuresOf(fix(h, /type that’s switched off/)).qr).toBe(true);
  });

  it('points at the checkpoint with no clue, and the second of two with one code', () => {
    const h = seedHunt(0);
    h.stops[2].clue = ' ';
    h.stops[4].code = h.stops[3].code.toLowerCase();
    const issues = huntIssues(h);
    expect(issues.find((i) => /no clue/.test(i.text))?.fix).toEqual({ stopId: h.stops[2].id, tab: 'clue' });
    expect(issues.find((i) => /use the code/.test(i.text))?.fix).toEqual({ stopId: h.stops[4].id, tab: 'arrival' });
  });

  it('lists old Sight fingerprints, fixed on the page', () => {
    const h = JSON.parse(readFileSync('hunts/desk-general-knowledge.hunt.json', 'utf8')).hunt as Hunt;
    const i = huntIssues(h).find((x) => /older fingerprints/.test(x.text));
    expect(i).toMatchObject({ fingerprints: true, fix: { stopId: h.stops[0].id, tab: 'arrival' } });
  });

  it('puts what stops publishing first', () => {
    const h = seedHunt(0);
    h.stops[2].clue = '';
    h.joinCodes = [{ code: 'AB', label: 'Table 1' }];
    const issues = huntIssues(h);
    expect(issues[0]).toMatchObject({ blocks: true, fix: 'print' });
    expect(issues.some((i) => /no clue/.test(i.text) && !i.blocks)).toBe(true);
  });

  it('wants spare puzzles in the Workshop, not the hunt', () => {
    const h = JSON.parse(readFileSync('test/fixtures/christmas-table-example.hunt.json', 'utf8')).hunt as Hunt;
    const spare = h.puzzles!.filter((p) => !p.stopId);
    expect(spare.map((p) => p.name)).toEqual(['Letter grid']);
    expect(huntIssues(h).find((i) => i.toWorkshop)).toMatchObject({ text: expect.stringMatching(/^Letter grid isn’t at a checkpoint, so nobody plays it/), fix: 'puzzles', toWorkshop: [spare[0].id] });
  });

  it('turns the Christmas kit’s parcel files into a Folded parcel puzzle', () => {
    const h = JSON.parse(readFileSync('test/fixtures/christmas-table-example.hunt.json', 'utf8')).hunt as Hunt;
    h.puzzles = h.puzzles!.filter((p) => p.kind !== 'parcel'); // an older copy, before the parcel was a puzzle
    const present = h.stops.find((s) => s.id === 'present')!;
    const kit = huntIssues(h).find((i) => /bundled parcel files/.test(i.text))!;
    expect(kit).toMatchObject({ fix: { stopId: 'present', tab: 'activity' }, quickFix: { label: 'Make it a Folded parcel' } });
    kit.quickFix!.apply(h);
    expect(h.puzzles!.find((p) => p.kind === 'parcel')).toMatchObject({ stopId: 'present', answer: present.answer!.value.toUpperCase(), decoys: 'STOCKING, SNOWBALL, REINDEER' });
    expect(huntIssues(h).some((i) => /bundled/.test(i.text))).toBe(false);
  });

  it('points the kit’s Carol masks to Puzzles', () => {
    const h = JSON.parse(readFileSync('test/fixtures/christmas-table-example.hunt.json', 'utf8')).hunt as Hunt;
    h.puzzles = h.puzzles!.filter((p) => p.stopId !== 'carols');
    expect(huntIssues(h).find((i) => /bundled mask and grid files/.test(i.text))?.fix).toBe('puzzles');
  });
});
