// The kinds of lock a hunt can end with (locks.ts), and that each reaches what the app says about the goal.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { goalSummary, huntGoal, missionLine } from './goal';
import { parseHuntFile } from './io';
import { LOCK_KINDS, LOCK_TYPES, lockType, maxWheels, PHONE_LOCK } from './locks';
import { MYSTERY_LIMITS } from './mysteryWord';
import type { Hunt } from './types';

const christmas = () => JSON.parse(readFileSync('test/fixtures/christmas-table.hunt.json', 'utf8')).hunt as Hunt;

describe('lock types', () => {
  it('letter wheels go up to the longest mystery word', () => {
    expect(maxWheels(true)).toBe(MYSTERY_LIMITS.max);
    expect(maxWheels(false)).toBe(10);
  });

  it('no real lock: the cryptex on the phone', () => {
    expect(lockType(null)).toBe(PHONE_LOCK);
    expect(huntGoal(christmas()).type).toBe(PHONE_LOCK);
  });

  it('every kind names itself in the goal summary and the mission', () => {
    for (const kind of LOCK_KINDS) {
      const h = christmas();
      h.stops.at(-1)!.lock = { kind, finish: 'code' };
      expect(goalSummary(h)[0]).toContain(`Teams open ${LOCK_TYPES[kind].real}`);
      expect(missionLine(h)).toContain(`the real ${LOCK_TYPES[kind].name}`);
    }
  });

  it('a hunt file keeps 12 letter wheels, but not 12 number wheels', () => {
    const h = christmas();
    const fin = h.stops.at(-1)!;
    fin.lock = { kind: 'cryptex', finish: 'code', wheels: 12 };
    fin.opensWith = 'word';
    const wheels = () => { const r = parseHuntFile(JSON.stringify({ hunt: h }), h); if (!r.ok) throw new Error(r.error); return r.hunt.stops.at(-1)!.lock?.wheels; };
    expect(wheels()).toBe(12);
    delete fin.opensWith;
    expect(wheels()).toBeUndefined();
  });
});
