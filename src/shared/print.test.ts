import { describe, expect, it } from 'vitest';
import { seedDB } from '../../test/fixtures/sedgeford';
import { combination } from './engine';
import { huntForClueSet } from './clueSets';
import type { PrintableFile } from './types';
import { DEFAULT_OPTIONS, packHtml, packSheets, printTeams, type PackKind, type PrintOptions } from './print';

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

  it('prints a Builder team’s clue on the cards of the live team that plays it', () => {
    const hunt = structuredClone(db.draft);
    hunt.clueSets = [{ id: 'holly', name: 'Holly', overrides: { [hunt.stops[0].id]: { clue: 'Find the holly branch' } } }];
    const teams = [{ id: 'red', name: 'Red table', code: 'REDX-ABCDEFGH', wave: 1, session: 'live' as const, clueSetId: 'holly' }];
    const selected = huntForClueSet(hunt, teams[0]);
    const printed = packHtml({ ...input, hunt: selected, teams }, { ...DEFAULT_OPTIONS, pack: 'player' });
    expect(printed).toContain('team=REDX-ABCDEFGH');
    expect(printed).toContain('Find the holly branch');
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

  it('lists each Builder team’s own version in the host script where the teams differ', () => {
    const hunt = structuredClone(db.draft);
    const [a, b] = hunt.stops;
    hunt.clueSets = [
      { id: 'elves', name: 'Elves', symbol: '🧝', overrides: { [a.id]: { clue: 'Elves look under the holly', answer: { match: 'exact', value: 'robin', prompt: 'Which bird?' } } } },
      { id: 'deer', name: 'Reindeers', overrides: { [a.id]: { clue: 'Reindeers look by the sleigh', hints: ['Try the shed', '', ''] } } },
    ];
    const h = packHtml({ ...input, hunt }, { ...DEFAULT_OPTIONS, pack: 'organiser' });
    const stopHtml = (s: typeof a) => h.slice(h.indexOf(`${s.name} <span`), h.indexOf('<div class="stop">', h.indexOf(`${s.name} <span`)));
    const first = stopHtml(a);
    expect(first).toContain('🧝');
    expect(first).toContain('Elves look under the holly');
    expect(first).toContain('robin');
    expect(first).toContain('Reindeers look by the sleigh');
    expect(first).toContain('Try the shed');
    expect(first).toContain(a.code);
    // Teams playing the same version: printed once, with no team headings.
    expect(stopHtml(b)).not.toContain('class="team-version"');
    expect(h).toContain('what differs is listed under each team’s name');
    // One team picked: only its own version, as before.
    const one = packHtml({ ...input, hunt, forTeam: { name: 'Elves', mark: { symbol: '🧝' } } }, { ...DEFAULT_OPTIONS, pack: 'organiser' });
    expect(one).not.toContain('class="team-version"');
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

  it('prints an uploaded file with its own pack, at its real size, as many to a sheet as fit', () => {
    const card = (more: Partial<PrintableFile> = {}): PrintableFile => ({ label: 'How to play', path: '/api/media/m_00000000-0000-0000-0000-000000000001', pages: [{ src: '/api/media/p1', w: 148, h: 210 }], pack: 'player', ...more });
    const sheetsOf = (h: string) => pages(h).filter((p) => p.includes('aria-label="How to play"'));
    // One A5 card: one page, real size, listed after the pack's own sheets.
    const one = packHtml({ ...input, files: [card()] }, DEFAULT_OPTIONS);
    expect(sheetsOf(one)).toHaveLength(1);
    expect(one).toContain('width:148.00mm;height:210.00mm');
    expect(packSheets(DEFAULT_OPTIONS, [card()]).at(-1)).toBe('file:/api/media/m_00000000-0000-0000-0000-000000000001');
    // Not in another pack, not when hidden or ticked off.
    expect(sheetsOf(packHtml({ ...input, files: [card()] }, { ...DEFAULT_OPTIONS, pack: 'crew' }))).toHaveLength(0);
    expect(sheetsOf(packHtml({ ...input, files: [card({ hidden: true })] }, DEFAULT_OPTIONS))).toHaveLength(0);
    expect(sheetsOf(packHtml({ ...input, files: [card()] }, { ...DEFAULT_OPTIONS, sheets: { [`file:${card().path}`]: false } }))).toHaveLength(0);
    // A copy for each team, as many to a sheet as fit: 90 × 120 mm cards go four to A4 (186 × 273 mm inside the margins).
    const five = Array.from({ length: 5 }, (_, i) => ({ id: `t${i}`, name: `Team ${i}`, code: `CODE-${i}`, wave: 1, session: 'live' as const }));
    const small = card({ perTeam: true, pages: [{ src: '/api/media/p1', w: 90, h: 120 }] });
    const printed = sheetsOf(packHtml({ ...input, teams: five, files: [small] }, DEFAULT_OPTIONS));
    expect(printed.join('').match(/class="upload-page"/g)).toHaveLength(5);
    expect(printed).toHaveLength(2);
    expect(printed[0]).toContain('repeat(2,90.00mm)');
    // Too big for the paper: shrunk to fit, and it says so.
    const a3 = packHtml({ ...input, files: [card({ pages: [{ src: '/api/media/p1', w: 297, h: 420 }] })] }, DEFAULT_OPTIONS);
    expect(a3).toMatch(/Shrunk to \d+% to fit A4 paper/);
  });

  it('escapes what organisers typed', () => {
    const hunt = { ...db.draft, title: '<script>x</script>' };
    expect(packHtml({ ...input, hunt }, DEFAULT_OPTIONS)).not.toContain('<script>x');
  });
});
