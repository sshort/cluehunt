import { describe, expect, it } from 'vitest';
import { metresBetween } from './locate';
import { planGeo, type GeoAnchor } from './planGeo';

// A made-up plan: 1 unit = 2 m, turned 30° anticlockwise, its (0,0) at a known place.
const origin = { lat: 52.9412, lng: 0.5536 };
const truth = (x: number, y: number) => {
  const t = Math.PI / 6; const e0 = x * 2; const n0 = -y * 2;
  const e = e0 * Math.cos(t) - n0 * Math.sin(t); const n = e0 * Math.sin(t) + n0 * Math.cos(t);
  return { lat: origin.lat + n / 110_540, lng: origin.lng + e / (111_320 * Math.cos((origin.lat * Math.PI) / 180)) };
};
const anchor = (x: number, y: number): GeoAnchor => ({ x, y, ...truth(x, y) });

describe('lining a plan up with the map', () => {
  it('needs two different spots', () => {
    expect(planGeo([anchor(10, 10)])).toBeNull();
    expect(planGeo([anchor(10, 10), anchor(10, 10)])).toBeNull();
  });
  it('fits exactly from two spots: rotation and scale', () => {
    const g = planGeo([anchor(10, 10), anchor(80, 50)])!;
    expect(metresBetween(g.toMap(40, 20), truth(40, 20))).toBeLessThan(0.05);
    expect(g.toPlan(truth(60, 30).lat, truth(60, 30).lng)).toEqual({ x: 60, y: 30 });
    expect(g.metresPerUnit).toBeCloseTo(2, 2);
    expect(g.worstM).toBe(0);
  });
  it('fits from three or more, reporting the worst miss', () => {
    const g = planGeo([anchor(10, 10), anchor(80, 50), anchor(20, 60)])!;
    expect(metresBetween(g.toMap(50, 40), truth(50, 40))).toBeLessThan(0.05);
    const off = planGeo([anchor(10, 10), anchor(80, 50), anchor(20, 60), { ...anchor(70, 5), lat: truth(70, 5).lat + 0.00005 }])!;
    expect(off.worstM).toBeGreaterThan(1);
  });
  it('refuses three spots in a line', () => {
    expect(planGeo([anchor(0, 0), anchor(10, 10), anchor(20, 20)])).toBeNull();
  });
});

import * as E from './engine';
import { seedHunt } from '../../test/fixtures/sedgeford';

describe('a lined-up plan and the checkpoints', () => {
  const setup = () => {
    const h = seedHunt();
    h.stops.forEach((s) => { delete s.gps; delete s.hotCold.lat; delete s.hotCold.lng; });
    h.planGeo = [anchor(10, 10), anchor(80, 50)];
    return h;
  };
  it('estimates a place from a pin, but never replaces a real one', () => {
    const h = setup();
    E.placeOnPlan(h, h.stops[0].id, '', 40, 20);
    expect(h.stops[0].gps?.by).toBe('estimate');
    expect(metresBetween(h.stops[0].gps!, truth(40, 20))).toBeLessThan(0.1);
    h.stops[1].gps = { lat: 52.95, lng: 0.56, by: 'walk' };
    E.placeOnPlan(h, h.stops[1].id, '', 40, 20);
    expect(h.stops[1].gps).toEqual({ lat: 52.95, lng: 0.56, by: 'walk' });
  });
  it('fills in both ways: estimates for pins, pins for real places', () => {
    const h = setup();
    h.stops[0].map = { x: 30, y: 30 };
    h.stops[1].map = { x: 50, y: 35, unplaced: true };
    h.stops[1].gps = { ...truth(60, 40), by: 'walk' };
    const r = E.fillFromPlan(h, '');
    expect(r.pinned).toBe(1);
    expect(h.stops[1].map).toEqual({ x: 60, y: 40 });
    expect(h.stops[0].gps?.by).toBe('estimate');
    expect(r.estimated).toBe(h.stops.filter((s) => !s.map.unplaced && s.gps?.by === 'estimate').length);
  });
});
