import { describe, expect, it } from 'vitest';
import { quality, settle } from './gpsCapture';

describe('settling a GPS location', () => {
  it('averages only the best readings and claims no better than the best one', () => {
    const r = settle([
      { lat: 52.95, lng: 0.56, acc: 60 }, // an early wild one: ignored
      { lat: 52.9410, lng: 0.5530, acc: 4 },
      { lat: 52.9412, lng: 0.5532, acc: 4 },
      { lat: 52.9420, lng: 0.5540, acc: 20 }, // too loose: ignored
    ])!;
    expect(r).toEqual({ lat: 52.9411, lng: 0.5531, acc: 4 });
  });
  it('gives nothing without readings', () => {
    expect(settle([])).toBeNull();
  });
  it('rates accuracy against the hot-or-cold circle', () => {
    expect(quality(3)).toBe('great');
    expect(quality(12, 40)).toBe('good');
    expect(quality(12, 15)).toBe('rough');
    expect(quality(150)).toBe('vague');
  });
});
