import { describe, expect, it } from 'vitest';
import { bearingDeg, bearingSpreadDeg, compassPoint, fmtDistance, GpsFilter, haversineM, radarScale, relativeWords } from './hotcold';

const here = { lat: 51.2804, lng: -0.9095 }; // a village green

describe('radar maths', () => {
  it('bearings point the right way', () => {
    expect(bearingDeg(here, { lat: here.lat + 0.001, lng: here.lng })).toBeCloseTo(0, 0);
    expect(bearingDeg(here, { lat: here.lat, lng: here.lng + 0.001 })).toBeCloseTo(90, 0);
    expect(bearingDeg(here, { lat: here.lat - 0.001, lng: here.lng })).toBeCloseTo(180, 0);
    expect(bearingDeg(here, { lat: here.lat, lng: here.lng - 0.001 })).toBeCloseTo(270, 0);
  });

  it('names compass points and directions relative to the phone', () => {
    expect(compassPoint(44)).toBe('north-east');
    expect(compassPoint(359)).toBe('north');
    expect(compassPoint(-90)).toBe('west');
    expect(relativeWords(90, 85)).toBe('straight ahead');
    expect(relativeWords(20, 300)).toBe('to your right'); // 80° right, across north
    expect(relativeWords(10, 300)).toBe('ahead, to your right'); // 70°
    expect(relativeWords(200, 290)).toBe('to your left');
    expect(relativeWords(180, 0)).toBe('behind you');
    expect(relativeWords(130, 0)).toBe('behind you, to your right');
  });

  it('shows real distances at any range, rounded to what GPS can tell', () => {
    expect(fmtDistance(4)).toBe('under 10 m');
    expect(fmtDistance(37)).toBe('35 m');
    expect(fmtDistance(83)).toBe('85 m');
    expect(fmtDistance(347)).toBe('350 m');
    expect(fmtDistance(1240)).toBe('1.2 km');
    expect(fmtDistance(12_400)).toBe('12 km');
    const d = haversineM(here, { lat: here.lat + 0.001, lng: here.lng });
    expect(d).toBeGreaterThan(110);
    expect(d).toBeLessThan(112);
  });

  it('picks a radar ring beyond the distance', () => {
    expect(radarScale(20)).toBe(25);
    expect(radarScale(90)).toBe(200);
    expect(radarScale(130)).toBe(200);
    expect(radarScale(800)).toBe(1000);
    expect(radarScale(900)).toBe(2000);
  });
});

describe('live radar tracking', () => {
  it('the filter settles jumpy readings near the true spot', () => {
    const f = new GpsFilter();
    let est = f.update({ ...here, acc: 10 }, 0);
    // ±10 m of noise round a standing player, one reading a second
    const noise = [[8, -6], [-9, 4], [5, 9], [-7, -8], [10, 2], [-4, -10], [6, 7], [-8, 5], [3, -9], [-6, 6]];
    noise.forEach(([n, e], i) => { est = f.update({ lat: here.lat + n / 111_000, lng: here.lng + e / 69_500, acc: 10 }, (i + 1) * 1000); });
    expect(haversineM(est, here)).toBeLessThan(4); // much closer than any one reading
    expect(est.acc).toBeLessThan(10);
  });

  it('follows a player who walks away, without lagging far behind', () => {
    const f = new GpsFilter();
    let est = f.update({ ...here, acc: 5 }, 0);
    for (let s = 1; s <= 30; s++) est = f.update({ lat: here.lat + (1.4 * s) / 111_000, lng: here.lng, acc: 5 }, s * 1000); // north at 1.4 m/s
    const walked = { lat: here.lat + 42 / 111_000, lng: here.lng };
    expect(haversineM(est, walked)).toBeLessThan(5);
  });

  it('keeps up with a walker even when GPS is fuzzy', () => {
    const f = new GpsFilter();
    let est = f.update({ ...here, acc: 15 }, 0);
    for (let s = 1; s <= 30; s++) est = f.update({ lat: here.lat + (1.4 * s) / 111_000, lng: here.lng, acc: 15 }, s * 1000);
    expect(haversineM(est, { lat: here.lat + 42 / 111_000, lng: here.lng })).toBeLessThan(8); // 6 m now; 11 m behind before
  });

  it('trusts a sharp reading more than a fuzzy one', () => {
    const f = new GpsFilter();
    f.update({ ...here, acc: 50 }, 0);
    const est = f.update({ lat: here.lat + 30 / 111_000, lng: here.lng, acc: 4 }, 1000);
    expect(haversineM(est, { lat: here.lat + 30 / 111_000, lng: here.lng })).toBeLessThan(3);
  });

  it('widens the arrow close in, and gives up on direction inside the error', () => {
    expect(bearingSpreadDeg(200, 5, 5)).toBeLessThan(3);
    expect(bearingSpreadDeg(30, 8, 8)).toBeGreaterThan(20);
    expect(bearingSpreadDeg(30, 8, 8)).toBeLessThan(25);
    expect(bearingSpreadDeg(8, 8, 8)).toBe(180);
  });
});
