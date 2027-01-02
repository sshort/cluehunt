import { describe, expect, it } from 'vitest';
import { loggedReading, radarWords, spreadOf, type Reading } from './radar';

const at = (dist: number, bearing: number | null = 90, acc = 5): Reading => ({ dist, bearing, acc, t: 1 });
const words = (reading: Reading | null, more: Partial<Parameters<typeof radarWords>[0]> = {}) =>
  radarWords({ status: { available: true }, reading, hasTarget: true, live: !!reading, heading: null, spread: spreadOf(reading, more.heading ?? null), radiusM: 30, checkpoint: 'Checkpoint 2', ...more });

describe('the radar', () => {
  it('gives the distance, and the way to go by compass point or by which way the phone faces', () => {
    expect(words(at(150))).toEqual(['150 m', 'to the east']);
    const [far, way] = words(at(150), { heading: { deg: 90, level: 3 } });
    expect(far).toBe('150 m');
    expect(way).toMatch(/ahead.*\(east\)/);
    expect(words(at(150), { heading: { deg: 180, level: 3 } })[1]).toMatch(/left/);
  });
  it('stops pointing where GPS or the compass can’t tell', () => {
    expect(words(at(20, 90, 20))[1]).toMatch(/can’t tell the direction/);
    expect(words(at(12))[1]).toMatch(/in the area/);
    expect(spreadOf(at(200), { deg: 0, level: 0 })).toBeGreaterThan(spreadOf(at(200), { deg: 0, level: 3 }));
    expect(spreadOf(at(200, null), null)).toBe(180);
  });
  it('says why there’s no reading', () => {
    expect(words(null)[0]).toBe('Finding you…');
    expect(words(null, { hasTarget: false })[0]).toBe('No target');
    expect(words(null, { status: { available: false, reason: 'locked', unlocksInMs: 60_000 } })[0]).toBe('Not yet');
    expect(words(null, { status: { available: false, reason: 'off' } })[1]).toMatch(/indoors/);
  });
  it('shows a teammate’s reading, but not a plain hot-or-cold ping', () => {
    const ping = { id: 'a', t: 5, kind: 'ping', session: 'live', data: { band: 'Hot', acc: 4, dist: 40, bearing: 10 } } as const;
    expect(loggedReading(ping as never)).toEqual({ dist: 40, bearing: 10, acc: 4, t: 5 });
    expect(loggedReading({ ...ping, data: { band: 'Hot', acc: 4 } } as never)).toBeNull();
    expect(loggedReading(undefined)).toBeNull();
  });
});
