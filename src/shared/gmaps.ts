// Google Maps links and a KML export for a hunt's checkpoint locations. Only real
// planned locations (walked, typed in, set on site) count, never site-plan estimates.
// Links use Google's documented "Maps URLs" (no API key): they open the Maps app on
// a phone and maps.google.com elsewhere.
import { plannedGps, stopLabel } from './engine';
import type { Hunt, Stop } from './types';

export interface MapPoint {
  label: string; // the checkpoint's number in the hunt ("1", …, or the finale's label)
  name: string;
  description: string; // where it is and how it's found: for organisers, so hiding spots included
  lat: number;
  lng: number;
}

/** The hunt's located checkpoints, in hunt order. */
export function huntPoints(hunt: Hunt): MapPoint[] {
  return hunt.stops.flatMap((s, i) => {
    const g = plannedGps(s);
    return g ? [{ label: stopLabel(hunt, i), name: s.name, description: describeStop(s), lat: g.lat, lng: g.lng }] : [];
  });
}

/** A checkpoint's pin text, one fact a line; blank fields are left out. */
export function describeStop(s: Stop): string {
  const where = [s.location, s.zone && !s.location.includes(s.zone) ? `(${s.zone})` : ''].filter(Boolean).join(' ');
  return [
    where,
    s.findMe && `Hiding spot: ${s.findMe}`,
    s.backupSpot && `Backup spot: ${s.backupSpot}`,
    `${s.type}${s.code ? ` · code ${s.code}` : ''}`,
  ].filter(Boolean).join('\n');
}

const ll = (p: { lat: number; lng: number }) => `${+p.lat.toFixed(6)},${+p.lng.toFixed(6)}`;

/** One place, as a pin. */
export function mapsPointUrl(p: { lat: number; lng: number }): string {
  return `https://www.google.com/maps/search/?api=1&query=${ll(p)}`;
}

/** Google's directions links take an origin, a destination and up to 9 stops between. */
export const MAX_POINTS_PER_LEG = 11;

/**
 * Walking directions through the points in order. A hunt with more checkpoints than one
 * link takes is split into legs; each leg starts where the last one ended.
 */
export function mapsRouteUrls(points: { lat: number; lng: number }[], mode: 'walking' | 'driving' | 'bicycling' = 'walking'): string[] {
  if (points.length < 2) return [];
  const urls: string[] = [];
  for (let start = 0; start < points.length - 1; start += MAX_POINTS_PER_LEG - 1) {
    const leg = points.slice(start, start + MAX_POINTS_PER_LEG);
    const mid = leg.slice(1, -1).map(ll).join('|');
    urls.push(`https://www.google.com/maps/dir/?api=1&origin=${ll(leg[0])}&destination=${ll(leg[leg.length - 1])}${mid ? `&waypoints=${encodeURIComponent(mid)}` : ''}&travelmode=${mode}`);
  }
  return urls;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * A KML file of the checkpoints as numbered pins, joined by the route in hunt order.
 * Google My Maps imports it (Create a new map → Import), as do Google Earth and most map apps.
 */
export function huntKml(hunt: Hunt): string {
  const pts = huntPoints(hunt);
  const coords = (p: MapPoint) => `${+p.lng.toFixed(6)},${+p.lat.toFixed(6)},0`;
  const pins = pts.map((p) => `    <Placemark>
      <name>${esc(`${p.label}. ${p.name}`)}</name>
      <description>${esc(p.description)}</description>
      <styleUrl>#checkpoint</styleUrl>
      <Point><coordinates>${coords(p)}</coordinates></Point>
    </Placemark>`);
  const route = pts.length > 1 ? [`    <Placemark>
      <name>Route</name>
      <styleUrl>#route</styleUrl>
      <LineString><tessellate>1</tessellate><coordinates>${pts.map(coords).join(' ')}</coordinates></LineString>
    </Placemark>`] : [];
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${esc(hunt.title)}</name>
    <description>${esc(`${pts.length} of ${hunt.stops.length} checkpoints located. Organisers only: this shows where every checkpoint is.`)}</description>
    <Style id="checkpoint"><IconStyle><color>ff4f6b2f</color></IconStyle></Style>
    <Style id="route"><LineStyle><color>ff4f6b2f</color><width>4</width></LineStyle></Style>
${[...pins, ...route].join('\n')}
  </Document>
</kml>
`;
}
