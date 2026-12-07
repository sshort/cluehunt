import { describe, expect, it } from 'vitest';
import { blankHunt, insertStop } from './games';
import { huntKml, huntPoints, mapsPointUrl, mapsRouteUrls } from './gmaps';

const at = (i: number) => ({ lat: 52.9 + i / 1000, lng: 0.55 + i / 1000 });

describe('Google Maps', () => {
  it('a pin link', () => {
    expect(mapsPointUrl({ lat: 52.94612345, lng: 0.5512 })).toBe('https://www.google.com/maps/search/?api=1&query=52.946123,0.5512');
  });

  it('one walking route for up to 11 checkpoints', () => {
    const urls = mapsRouteUrls(Array.from({ length: 11 }, (_, i) => at(i)));
    expect(urls).toHaveLength(1);
    const u = new URL(urls[0]);
    expect(u.searchParams.get('origin')).toBe('52.9,0.55');
    expect(u.searchParams.get('destination')).toBe('52.91,0.56');
    expect(u.searchParams.get('waypoints')!.split('|')).toHaveLength(9);
    expect(u.searchParams.get('travelmode')).toBe('walking');
  });

  it('splits a longer route into legs that join up', () => {
    const urls = mapsRouteUrls(Array.from({ length: 25 }, (_, i) => at(i))).map((s) => new URL(s).searchParams);
    expect(urls).toHaveLength(3);
    expect(urls[1].get('origin')).toBe(urls[0].get('destination'));
    expect(urls[2].get('origin')).toBe(urls[1].get('destination'));
    expect(urls[2].get('destination')).toBe('52.924,0.574');
    expect(mapsRouteUrls([at(0)])).toEqual([]);
  });

  it('a KML of the located checkpoints only, with the route between them', () => {
    const h = blankHunt('Fish & Chips <Hunt>');
    insertStop(h, { name: 'Pier', gps: { ...at(1), by: 'walk' } });
    insertStop(h, { name: 'Estimate only', gps: { ...at(2), by: 'estimate' } });
    insertStop(h, { name: 'Bandstand', location: 'Seafront', zone: 'Prom', findMe: 'Under the <third> bench', type: 'QR', code: 'BAND-03', gps: { ...at(3), by: 'manual' } });
    expect(huntPoints(h).map((p) => p.name)).toEqual(['Pier', 'Bandstand']);
    const kml = huntKml(h);
    expect(kml).toContain('<name>Fish &amp; Chips &lt;Hunt&gt;</name>');
    expect(kml.match(/<Point>/g)).toHaveLength(2);
    expect(kml).toContain('<coordinates>0.551,52.901,0 0.553,52.903,0</coordinates>');
    expect(kml).toContain('<description>Seafront (Prom)\nHiding spot: Under the &lt;third&gt; bench\nQR · code BAND-03</description>');
  });
});
