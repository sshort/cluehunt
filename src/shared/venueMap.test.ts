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
  it('puts a pin outside the plan (a hand-edited file) in the tray, where it can be placed again', () => {
    const h = fresh();
    h.stops[0].map = { x: 21, y: 89 }; // below the plan: pins live in 100 × 70
    h.stops[1].map = { x: 104, y: 20 };
    expect(E.offPlan(h).map((s) => s.id)).toEqual([h.stops[0].id, h.stops[1].id]);
    expect(E.onPlan({ map: { x: 100, y: 70 } })).toBe(true);
    expect(E.onPlan({ map: { x: 0, y: 0 } })).toBe(true);
    E.placeOnPlan(h, h.stops[0].id, '', 30, 60);
    expect(E.offPlan(h).map((s) => s.id)).toEqual([h.stops[1].id]);
  });
  it('moves several pins at once, leaving pins off the plan alone', () => {
    const h = fresh();
    const [a, b] = h.stops;
    b.map = { x: 50, y: 35, unplaced: true };
    const floorBefore = a.map.floor;
    E.movePins(h, [{ id: a.id, x: 12.5, y: 40 }, { id: b.id, x: 1, y: 1 }]);
    expect(a.map).toMatchObject({ x: 12.5, y: 40 });
    expect(a.map.floor).toBe(floorBefore);
    expect(b.map).toEqual({ x: 50, y: 35, unplaced: true });
  });
});

import { sealHunt } from './seal';

describe('floors and room names', () => {
  const withFloors = () => {
    const h = fresh();
    h.sitePlan = 'data:image/png;base64,AAAA';
    h.planRooms = [{ name: 'Kitchen', x: 30, y: 30 }, { name: 'Utility', x: 60, y: 30 }];
    h.moreFloors = [{ id: 'floor_up', name: 'First floor', rooms: [{ name: 'Bedroom 1', x: 20, y: 20 }] }];
    return h;
  };
  it('lists the main plan first, then more floors; a pin on a removed floor counts as the main plan', () => {
    const h = withFloors();
    expect(E.floorsOf(h).map((f) => f.name)).toEqual(['Ground floor', 'First floor']);
    h.stops[0].map = { x: 1, y: 1, floor: 'floor_gone' };
    expect(E.floorOf(h, h.stops[0])).toBe('');
  });
  it('names a checkpoint’s location after the room its pin is placed in, without overwriting a real one', () => {
    const h = withFloors();
    const s = h.stops[0];
    s.location = '[Location]';
    expect(E.placeOnPlan(h, s.id, '', 31, 32)).toBe('Kitchen');
    expect(s.location).toBe('Kitchen');
    expect(E.placeOnPlan(h, s.id, '', 61, 29)).toBe('Utility'); // moved rooms: follows
    expect(E.placeOnPlan(h, s.id, 'floor_up', 21, 21)).toBe('Bedroom 1');
    expect(s.map).toEqual({ x: 21, y: 21, floor: 'floor_up' });
    s.location = 'Under the stairs';
    expect(E.placeOnPlan(h, s.id, '', 30, 30)).toBeUndefined();
    expect(s.location).toBe('Under the stairs');
  });
  it('keeps floors and rooms through a save, and renames the main plan via patchFloor', () => {
    const h = withFloors();
    E.patchFloor(h, '', { name: 'Downstairs' });
    E.patchFloor(h, 'floor_up', { fit: 'fit' });
    const r = parseHuntFile(exportHunt(h), h);
    if (!r.ok) throw new Error('did not parse');
    expect(r.hunt.sitePlanName).toBe('Downstairs');
    expect(r.hunt.planRooms).toHaveLength(2);
    expect(r.hunt.moreFloors).toEqual([{ id: 'floor_up', name: 'First floor', fit: 'fit', rooms: [{ name: 'Bedroom 1', x: 20, y: 20 }] }]);
  });
  it('gives players the plan only when offered, and never where the pins are', () => {
    const h = withFloors();
    h.stops[0].map = { x: 12, y: 34 };
    const hidden = sealHunt(h, 'salt', '1234');
    expect(hidden.sitePlan).toBeUndefined();
    expect(hidden.moreFloors).toBeUndefined();
    expect(hidden.stops[0].map).toEqual({ x: 50, y: 35 });
    h.playerPlan = true;
    const shown = sealHunt(h, 'salt', '1234');
    expect(shown.sitePlan).toBe(h.sitePlan);
    expect(shown.moreFloors?.[0].name).toBe('First floor');
    expect(shown.stops[0].map).toEqual({ x: 50, y: 35 });
  });
});

describe('sharing where teams are', () => {
  it('keeps only sensible positions, and each team’s latest', () => {
    expect(E.whereData({ lat: 52.94, lng: 0.55, acc: 12.4 })).toEqual({ lat: 52.94, lng: 0.55, acc: 12 });
    expect(E.whereData({ lat: 95, lng: 0.55, acc: 12 })).toBeNull();
    expect(E.whereData({ lat: 52.94, lng: 0.55 })).toBeNull();
    const ev = (t: number, teamId: string, lat: number, session: 'live' | 'test' = 'live') => ({ id: `w${t}${teamId}`, t, kind: 'where' as const, session, teamId, data: { lat, lng: 0.5, acc: 10 } });
    const seen = E.lastPositions([ev(1, 'a', 52.1), ev(3, 'a', 52.3), ev(2, 'a', 52.2), ev(5, 'b', 52.5, 'test')], 'live');
    expect(seen.get('a')).toEqual({ lat: 52.3, lng: 0.5, acc: 10, t: 3 });
    expect(seen.has('b')).toBe(false);
  });
});

describe('players’ screens', () => {
  it('defaults to Outdoor for GPS or hot-or-cold venues and Indoor otherwise, until chosen, and keeps the choice', () => {
    const h = fresh();
    expect(E.playerThemeOf(h)).toBe('indoor');
    h.stops[0].gps = { lat: 52.9, lng: 0.5, by: 'walk' };
    expect(E.playerThemeOf(h)).toBe('outdoor');
    h.playerTheme = 'auto';
    const r = parseHuntFile(exportHunt(h), h);
    if (!r.ok) throw new Error('did not parse');
    expect(r.hunt.playerTheme).toBe('auto');
  });
});
