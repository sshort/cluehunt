import { describe, expect, it } from 'vitest';
import * as E from './engine';
import { insertStop } from './games';
import { exportHunt, parseHuntFile } from './io';
import { seedHunt } from '../../test/fixtures/sedgeford';

const fresh = () => { const h = seedHunt(); h.stops.forEach((s) => { delete s.gps; delete s.hotCold.lat; delete s.hotCold.lng; s.hotCold.enabled = false; }); delete h.sitePlan; delete h.venueMap; h.features = { ...h.features, hotCold: false }; return h; };

describe('how a venue is mapped', () => {
  it('follows what the hunt has until one is chosen', () => {
    const h = fresh();
    expect(E.venueMapStyle(h)).toBe('plan');
    h.sitePlan = 'data:image/png;base64,AAAA';
    expect(E.venueMapStyle(h)).toBe('plan');
    h.stops[0].gps = { lat: 52.9, lng: 0.5, by: 'map' };
    expect(E.venueMapStyle(h)).toBe('both');
    delete h.sitePlan;
    expect(E.venueMapStyle(h)).toBe('gps');
    h.venueMap = 'plan';
    expect(E.venueMapStyle(h)).toBe('plan');
  });
  it('puts a new checkpoint in the tray, off the plan, and keeps that through a save', () => {
    const h = fresh();
    expect(E.offPlan(h)).toHaveLength(0);
    const id = insertStop(h);
    expect(E.offPlan(h).map((s) => s.id)).toEqual([id]);
    h.venueMap = 'both';
    const back = parseHuntFile(exportHunt(h), h);
    if (!back.ok) throw new Error('did not parse');
    expect(back.hunt.venueMap).toBe('both');
    expect(E.offPlan(back.hunt).map((s) => s.id)).toEqual([id]);
    expect(E.offMap(back.hunt).length).toBe(back.hunt.stops.length);
  });
});
