import { describe, expect, it } from 'vitest';
import { seedDB } from '../../test/fixtures/sedgeford';
import { combination } from './engine';
import { huntForClueSet } from './clueSets';
import { DEFAULT_OPTIONS, packHtml, packSheets, printTeams, teamsForPrint, type PackKind, type PrintOptions } from './print';

const db = seedDB(0);
const input = {
  hunt: db.draft, teams: db.teams, setup: db.setup, kit: db.kit, starterKey: 'ROSE',
  joinUrl: 'https://hunt.example/g/test/join?key=ROSE', tagUrl: (c: string) => `https://hunt.example/g/test/t/${c}`,
  qr: (t: string) => `<svg data-qr="${t}"></svg>`,
};
const html = (pack: PackKind, more: Partial<PrintOptions> = {}) => packHtml(input, { ...DEFAULT_OPTIONS, pack, ...more });
const pages = (h: string) => h.split('<section class="page"').slice(1);

describe('print pack', () => {
  it('keeps answers, hints, codes and the combination off the player pack', () => {
    const h = html('player');
    for (const s of db.draft.stops) {
      if (s.answer?.value && s.answer.value.length > 3) expect(h).not.toContain(`>${s.answer.value}<`);
      for (const hint of s.hints.filter((x) => x.length > 12)) expect(h).not.toContain(hint);
      expect(h).not.toContain(`/t/${s.code}`);
    }
    expect(combination(db.draft).length).toBeGreaterThan(2);
    expect(h).not.toContain(combination(db.draft));
    expect(h).not.toContain('ORGANISER ONLY');
  });

  it('prints a join card and a scorecard per team, plus the blank scorecards', () => {
    const teams = printTeams(db.teams);
    const h = html('player', { blankScorecards: 3 });
    for (const t of teams) expect(h).toContain(`team=${t.code}`);
    expect(pages(h).filter((p) => p.includes('aria-label="Scorecard"'))).toHaveLength(teams.length + 3);
    expect(printTeams([{ id: 'b', name: 'Bot', code: 'X', wave: 1, session: 'live', bot: true }])).toEqual([]);
    // A player's own solo team isn't one of the organiser's teams: no card for it.
    expect(printTeams([{ id: 's', name: 'Pat', code: 'SOLO-8E119E', wave: 1, session: 'live' }])).toEqual([]);
  });

  it('prints prepared team codes and the selected set’s clue before anyone joins', () => {
    const hunt = structuredClone(db.draft);
    hunt.clueSets = [{ id: 'holly', name: 'Holly', code: 'SET-HOLLY123456', overrides: { [hunt.stops[0].id]: { clue: 'Find the holly branch' } } }];
    const teams = teamsForPrint(hunt, []);
    expect(teams).toHaveLength(1);
    const selected = huntForClueSet(hunt, teams[0]);
    const printed = packHtml({ ...input, hunt: selected, teams }, { ...DEFAULT_OPTIONS, pack: 'player' });
    expect(printed).toContain('team=SET-HOLLY123456');
    expect(printed).toContain('Find the holly branch');
    expect(teamsForPrint(hunt, teams)).toHaveLength(1);
  });

  it('marks every organiser page and includes every answer, code and the combination', () => {
    const h = html('organiser');
    const ps = pages(h);
    expect(ps.length).toBeGreaterThan(0);
    for (const p of ps) expect(p).toContain('ORGANISER ONLY');
    for (const s of db.draft.stops) {
      expect(h).toContain(s.code);
      if (s.answer) expect(h).toContain(s.answer.value.replace(/&/g, '&amp;'));
    }
    expect(h).toContain(combination(db.draft));
  });

  it('prints a tag for every code-bearing checkpoint and the setup checklist', () => {
    const h = html('crew');
    const fin = db.draft.stops.at(-1)!; // the finale opens from its clue: no tag
    for (const s of db.draft.stops.filter((x) => x !== fin && !['Mini-game', 'Sight', 'Live staff'].includes(x.type))) {
      expect(h).toContain(`<p class="tagcode">${s.code}</p>`);
      // NFC-only checkpoints get a tag box and the URL to write, not a QR.
      if (s.type === 'NFC') expect(h).toContain(`write <span class="code">https://hunt.example/g/test/t/${s.code}</span>`);
      else expect(h).toContain(`data-qr="https://hunt.example/g/test/t/${s.code}"`);
    }
    expect(h).not.toContain('<p class="tagcode">BAR-09</p>'); // a live staff password has no tag
    expect(h).not.toContain(`<p class="tagcode">${fin.code}</p>`);
    for (const i of db.setup) expect(h).toContain(i.code);
  });

  it('follows the options', () => {
    expect(packSheets({ ...DEFAULT_OPTIONS, pack: 'crew', sheets: { labels: false } })).toEqual(['tags', 'checklist']);
    expect(html('player', { paper: 'Letter' })).toContain('size: letter');
    const large = pages(html('player', { largePrint: true, sheets: { join: false, scorecards: false } }));
    expect(large).toHaveLength(db.draft.stops.length); // one clue per page
    expect(html('player', { inkSaver: true })).not.toContain('#2F6B4F');
  });

  it('escapes what organisers typed', () => {
    const hunt = { ...db.draft, title: '<script>x</script>' };
    expect(packHtml({ ...input, hunt }, DEFAULT_OPTIONS)).not.toContain('<script>x');
  });
});
