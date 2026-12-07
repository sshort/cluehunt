import { describe, expect, it } from 'vitest';
import { bearingDeg, compassPoint, fmtDistance, haversineM, radarScale, relativeWords } from './hotcold';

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
