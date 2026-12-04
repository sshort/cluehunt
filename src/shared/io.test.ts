import { describe, expect, it } from 'vitest';
import { blankHunt, dbFromPackage } from './games';
import { exportPackage, FORMAT_VERSION, mediaRefs, parseHuntFile } from './io';
import type { Team } from './types';

// A 1×1 PNG.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const REF = '/api/media/m_00000000-0000-4000-8000-000000000001';

function game() {
  const hunt = blankHunt('Garden Party');
  hunt.sitePlan = REF;
  hunt.stops[0].challenge = { kind: 'jigsaw', title: 'Jigsaw', image: REF, size: 3 } as never;
  const teams: Team[] = [
    { id: 't1', name: 'Team Oak', code: 'OAK-12', wave: 2, session: 'live' },
    { id: 't2', name: 'Made up', code: 'BOT-1', wave: 1, session: 'live', bot: true },
  ];
  const setup = [{ id: 's1', item: 'QR card', code: hunt.stops[0].code, stopId: hunt.stops[0].id, spot: 'Under the bench', route: 'Main route', status: 'Placed' as const, photo: PNG }];
  return { hunt, setup, kit: [{ id: 'k1', name: 'Tape', qty: 2, packed: true }], teams, scheduled: [{ id: 'a1', text: 'Ten minutes left', sendAt: 1_800_000_000_000 }] };
}

describe('hunt file package', () => {
  it('finds the uploaded pictures a game uses', () => {
    expect(mediaRefs(game())).toEqual([REF]);
  });

  it('carries everything but players and progress, with uploaded pictures inside', async () => {
    const text = await exportPackage(game(), async () => PNG);
    const file = JSON.parse(text);
    expect(file.version).toBe(FORMAT_VERSION);
    expect(file.media).toEqual({ [REF]: PNG });
    expect(file.teams).toEqual([{ name: 'Team Oak', code: 'OAK-12', wave: 2, session: 'live' }]); // no made-up teams
    expect(file.scheduled).toEqual([{ text: 'Ten minutes left', sendAt: 1_800_000_000_000 }]);

    const r = parseHuntFile(text, blankHunt('x'));
    if (!r.ok) throw new Error(r.error);
    expect(r.warnings).toEqual([]);
    expect(r.hunt.sitePlan).toBe(PNG); // the picture itself, ready for any server
    expect(r.hunt.stops[0].challenge?.image).toBe(PNG);
    expect(r.setup?.[0]).toMatchObject({ spot: 'Under the bench', status: 'Placed', photo: PNG });
    expect(r.kit).toEqual([{ id: 'k1', name: 'Tape', qty: 2, packed: true }]);
    expect(r.teams?.map((t) => [t.name, t.code, t.wave])).toEqual([['Team Oak', 'OAK-12', 2]]);
    expect(r.scheduled?.[0]).toMatchObject({ text: 'Ten minutes left', sendAt: 1_800_000_000_000 });

    const d = dbFromPackage(r, 'A new title');
    expect([d.draft.title, d.teams.length, d.setup[0].status, d.kit.length, d.scheduled.length, d.versions.length]).toEqual(['A new title', 1, 'Placed', 1, 1, 0]);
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

  it('skips teams without a code or with a repeated one', () => {
    const r = parseHuntFile(JSON.stringify({ format: 'cluehunt.hunt', version: 2, hunt: blankHunt('x'), teams: [{ name: 'A', code: 'aa-1' }, { name: 'B', code: 'AA-1' }, { name: 'C' }] }), blankHunt('x'));
    if (!r.ok) throw new Error(r.error);
    expect(r.teams?.map((t) => t.code)).toEqual(['AA-1']);
    expect(r.warnings.filter((w) => w.startsWith('Team'))).toHaveLength(2);
  });

  it('still reads version 1 files', () => {
    const r = parseHuntFile(JSON.stringify({ format: 'cluehunt.hunt', version: 1, hunt: blankHunt('Old') }), blankHunt('x'));
    expect(r.ok && r.hunt.title).toBe('Old');
  });
});
