import { describe, expect, it } from 'vitest';
import { blankHunt, dbFromPackage } from './games';
import { cleanPuzzle, exportPackage, FORMAT_VERSION, mediaRefs, parseHuntFile, type HuntPackage } from './io';
import type { SetupItem } from './types';

// A 1×1 PNG.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const REF = '/api/media/m_00000000-0000-4000-8000-000000000001';

function game() {
  const hunt = blankHunt('Garden Party');
  hunt.sitePlan = REF;
  hunt.stops[0].challenge = { kind: 'jigsaw', title: 'Jigsaw', prompt: '', image: REF, size: 3 };
  const setup: SetupItem[] = [{
    id: 's1', item: 'QR card', code: hunt.stops[0].code, stopId: hunt.stops[0].id, spot: 'Under the bench', route: 'Main route',
    status: 'Problem', problem: 'Card missing', placedAt: 1_700_000_000_000, gps: { lat: 51.5, lng: -0.1, acc: 6 }, gpsCheck: { outcome: 'confirmed' }, photo: PNG,
  }];
  // Live data that must never reach a file.
  const live = {
    teams: [{ id: 't1', name: 'Team Oak', code: 'OAK-123456789', wave: 2, session: 'live' as const }, { id: 't3', name: 'Steve', code: 'SOLO-3F9A1C', wave: 1, session: 'live' as const }],
    scheduled: [{ id: 'a1', text: 'Ten minutes left', sendAt: 1_800_000_000_000 }],
  };
  return { hunt, setup, kit: [{ id: 'k1', name: 'Tape', qty: 2, packed: true }], ...live } as HuntPackage;
}

describe('hunt file package', () => {
  it('finds the uploaded pictures a game uses', () => {
    expect(mediaRefs(game())).toEqual([REF]);
  });

  it('carries the game’s design with its pictures inside, and no live data', async () => {
    const g = game();
    const text = await exportPackage(g, async () => PNG);
    const file = JSON.parse(text);
    expect(file.version).toBe(FORMAT_VERSION);
    expect(file.media).toEqual({ [REF]: PNG });
    expect(Object.keys(file).sort()).toEqual(['exportedAt', 'format', 'hunt', 'kit', 'media', 'setup', 'version']);
    expect(text).not.toMatch(/OAK-123456789|SOLO-|Steve|Ten minutes left|Card missing/);
    // The setup plan keeps the spot, GPS and photo, but not that day's progress.
    expect(file.setup[0]).toEqual({ id: 's1', item: 'QR card', code: 'STP-01', stopId: g.setup![0].stopId, spot: 'Under the bench', route: 'Main route', status: 'Not placed', gps: { lat: 51.5, lng: -0.1, acc: 6 }, photo: PNG });
    expect(file.kit[0].packed).toBe(false);

    const r = parseHuntFile(text, blankHunt('x'));
    if (!r.ok) throw new Error(r.error);
    expect(r.warnings).toEqual([]);
    expect(r.hunt.sitePlan).toBe(PNG); // the picture itself, ready for any server
    expect(r.hunt.stops[0].challenge?.image).toBe(PNG);
    expect(r.setup?.[0]).toMatchObject({ spot: 'Under the bench', status: 'Not placed', photo: PNG });

    const d = dbFromPackage(r, 'A new title');
    expect([d.draft.title, d.teams.length, d.scheduled.length, d.setup[0].status, d.kit.length, d.versions.length]).toEqual(['A new title', 0, 0, 'Not placed', 1, 0]);
  });

  it('keeps a picture as a link, with a warning, when it couldn’t be fetched', async () => {
    const text = await exportPackage(game(), async () => {
      throw new Error('offline');
    });
    const r = parseHuntFile(text, blankHunt('x'));
    if (!r.ok) throw new Error(r.error);
    expect(r.hunt.sitePlan).toBe(REF);
    expect(r.warnings.join()).toMatch(/only a link/);
  });

  it('leaves live data in an older file behind, and says so', () => {
    const old = {
      format: 'cluehunt.hunt', version: 2, hunt: blankHunt('x'),
      teams: [{ name: 'Steve', code: 'SOLO-3F9A1C' }, { name: 'Oak', code: 'OAK-12' }],
      scheduled: [{ text: 'Speeches', sendAt: 1 }],
      setup: [{ id: 's', item: 'Card', code: 'A', spot: 'Shelf', status: 'Verified', problem: 'x' }],
      kit: [{ id: 'k', name: 'Tape', qty: 1, packed: true }],
    };
    const r = parseHuntFile(JSON.stringify(old), blankHunt('x'));
    if (!r.ok) throw new Error(r.error);
    expect('teams' in r || 'scheduled' in r).toBe(false);
    expect(r.setup?.[0].status).toBe('Not placed');
    expect(r.setup?.[0].problem).toBeUndefined();
    expect(r.kit?.[0].packed).toBe(false);
    expect(r.warnings.join(' ')).toMatch(/2 teams were left out.*announcements in the file were left out/);
  });

  it('still reads version 1 files', () => {
    const r = parseHuntFile(JSON.stringify({ format: 'cluehunt.hunt', version: 1, hunt: blankHunt('Old') }), blankHunt('x'));
    expect(r.ok && r.hunt.title).toBe('Old');
  });

  it('preserves safe downloadable print files and drops unsafe paths', async () => {
    const hunt = blankHunt('Printable hunt');
    hunt.printables = [
      { label: 'Cut template', path: '/printables/christmas-present/christmas-present-net.svg' },
      { label: 'Unsafe link', path: 'javascript:alert(1)' },
      { label: 'Outside printables', path: '/admin/secrets.pdf' },
    ];
    const text = await exportPackage({ hunt }, async () => '');
    const parsed = parseHuntFile(text, blankHunt('x'));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.hunt.printables).toEqual([{ label: 'Cut template', path: '/printables/christmas-present/christmas-present-net.svg' }]);
  });
});

describe('a made puzzle’s card or paper', () => {
  it('keeps each part’s weight, thickness and note, and drops what makes no sense', () => {
    const p = cleanPuzzle({ kind: 'jigsaw', name: 'J', materials: { picture: { gsm: 350, note: ' matte photo card ' }, extra: { mm: 0.5 }, bad: { gsm: 5 }, 'Not A Key': { gsm: 200 } } }, new Set(), new Set());
    expect(p?.materials).toEqual({ picture: { gsm: 350, note: 'matte photo card' }, extra: { mm: 0.5 } });
    expect(cleanPuzzle({ kind: 'jigsaw', name: 'J' }, new Set(), new Set())).not.toHaveProperty('materials');
  });
});
