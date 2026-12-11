import { describe, expect, it } from 'vitest';
import { svgDataUrl, svgSizeMm } from './puzzleKit';

describe('a file’s size for Design Space', () => {
  it('reads an SVG’s width and height in mm', () => {
    expect(svgSizeMm(svgDataUrl('<svg xmlns="http://www.w3.org/2000/svg" width="150mm" height="225.5mm" viewBox="0 0 150 225.5"></svg>'))).toEqual({ w: 150, h: 225.5 });
  });
  it('gives nothing for a size it can’t read', () => {
    expect(svgSizeMm(svgDataUrl('<svg width="100" height="100"></svg>'))).toBeNull();
    expect(svgSizeMm('/api/media/m_1')).toBeNull();
  });
});
