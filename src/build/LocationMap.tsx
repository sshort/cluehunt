// A real map for checkpoint locations: every checkpoint's pin (numbered, the chosen one highlighted),
// the route between them and the chosen one's hot-or-cold circle. Click the map, or drag the chosen
// pin, to put it there; search for the venue; switch streets and satellite. Pins placed here are
// "Placed on the map": good for planning, confirmed on site for hot or cold (setup and the route walk).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import * as E from '../shared/engine';
import type { Hunt } from '../shared/types';
import { MAP_PROVIDER, type PlaceHit } from '../shared/mapProvider';
import { setStopGps } from '../shared/store';
import type { PinSize } from '../components/SiteMap';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** A labelled spot on the map that isn't a checkpoint (ghost: a faint one). */
export interface MapMark { lat: number; lng: number; label: string; title?: string; ghost?: boolean }

/** A team's piece, beside the checkpoint it's at. */
export interface MapTeam { key: string; stopId: string; color: string; label: string; icon?: string; image?: string; flagged?: boolean; at?: { lat: number; lng: number; acc: number; t: number } }

/** Pin sizes on the real map, in pixels: the same Checkpoint dots setting as the site plan's. */
const PIN_PX: Record<Exclude<PinSize, 'off'>, number> = { xsmall: 14, small: 20, medium: 26, large: 32 };

export default function LocationMap({ hunt, selectedId, onSelect, editable = true, height = 360, teams = [], findBox = true, pins = 'small', onPickPlace, marks = [], help, focus = false, showMe = false }: {
  focus?: boolean; showMe?: boolean;
  onPickPlace?: (lat: number, lng: number) => void; marks?: MapMark[]; help?: ReactNode;
  pins?: PinSize; hunt: Hunt; selectedId?: string; onSelect?: (id: string) => void; editable?: boolean; height?: number | string; teams?: MapTeam[]; findBox?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const fitted = useRef(false);
  const latest = useRef({ hunt, selectedId, editable, onSelect, onPickPlace });
  latest.current = { hunt, selectedId, editable, onSelect, onPickPlace };
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PlaceHit[] | null>(null);
  const [note, setNote] = useState('');

  // Put the chosen checkpoint at a place: asking first when that would replace a reading taken on site.
  const place = (lat: number, lng: number) => {
    const { hunt: h, selectedId: id, editable: can } = latest.current;
    const stop = h.stops.find((s) => s.id === id);
    if (!can || !stop) return;
    const g = E.stopGps(stop);
    if (g && (g.by === 'walk' || g.by === 'setup') && !confirm(`${stop.name}’s location was read on site${g.acc !== undefined ? ` (±${Math.round(g.acc)} m)` : ''}, which is usually more accurate than a map. Replace it with this point?`)) return false;
    setStopGps(stop.id, { lat: +lat.toFixed(6), lng: +lng.toFixed(6), at: Date.now(), by: 'map' });
    return true;
  };

  useEffect(() => {
    if (!box.current || map.current) return;
    const m = L.map(box.current, { zoomControl: true, attributionControl: true }).setView([54, -2.5], 5);
    const streets = L.tileLayer(MAP_PROVIDER.streets.url, { attribution: MAP_PROVIDER.streets.attribution, maxZoom: MAP_PROVIDER.streets.maxZoom });
    const satellite = L.tileLayer(MAP_PROVIDER.satellite.url, { attribution: MAP_PROVIDER.satellite.attribution, maxZoom: MAP_PROVIDER.satellite.maxZoom });
    streets.addTo(m);
    L.control.layers({ Streets: streets, Satellite: satellite }, undefined, { position: 'topright' }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => { const pick = latest.current.onPickPlace; if (pick) pick(e.latlng.lat, e.latlng.lng); else place(e.latlng.lat, e.latlng.lng); });
    map.current = m;
    // The box can be sized after the map starts (a tab opening): measure again.
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; layer.current = null; fitted.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pins, the route and the chosen checkpoint's hot-or-cold circle, redrawn when they change.
  useEffect(() => {
    const m = map.current; const g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    const pts: L.LatLngExpression[] = [];
    hunt.stops.forEach((s, i) => {
      const at = E.stopGps(s);
      if (!at) return;
      const sel = s.id === selectedId;
      pts.push([at.lat, at.lng]);
      if (pins === 'off' && !sel) return; // dots off: only the one being placed
      const px = Math.round(PIN_PX[pins === 'off' ? 'xsmall' : pins] * (sel ? 1.25 : 1));
      const icon = L.divIcon({
        className: `map-pin${sel ? ' sel' : ''}${at.by === 'estimate' ? ' est' : ''}`,
        html: `<span style="width:${px}px;height:${px}px;font-size:${Math.max(8, Math.round(px * 0.45))}px;border-width:${px < 20 ? 1.5 : 2}px"><b>${esc(E.stopLabel(hunt, i))}</b></span>`, iconSize: [px, px], iconAnchor: [px / 2, px],
      });
      const mk = L.marker([at.lat, at.lng], { icon, draggable: editable && sel, title: `${E.stopLabel(hunt, i)}. ${s.name} · ${E.GPS_SOURCE[at.by]}`, zIndexOffset: sel ? 1000 : 0, keyboard: true });
      mk.on('click', () => latest.current.onSelect?.(s.id));
      mk.on('dragend', () => { const p = mk.getLatLng(); if (place(p.lat, p.lng) === false) mk.setLatLng([at.lat, at.lng]); });
      mk.addTo(g);
      if (sel && s.hotCold?.enabled && s.hotCold.radiusM > 0) L.circle([at.lat, at.lng], { radius: s.hotCold.radiusM, color: '#b5852a', weight: 1, fillOpacity: 0.08 }).addTo(g);
    });
    if (pts.length > 1) L.polyline(pts, { color: '#2f6b4f', weight: 2, opacity: 0.6, dashArray: '6 6' }).addTo(g);
    // Extra marks: lining up a plan (anchors, and where the plan puts each pin).
    for (const k of marks) {
      L.marker([k.lat, k.lng], { icon: L.divIcon({ className: `map-mark${k.ghost ? ' ghost' : ''}`, html: `<span>${esc(k.label)}</span>`, iconSize: [22, 22], iconAnchor: [11, 11] }), title: k.title ?? k.label, interactive: false, keyboard: false, zIndexOffset: k.ghost ? 500 : 3000 }).addTo(g);
    }
    // Team pieces in a row beside their checkpoint's pin.
    const seen = new Map<string, number>();
    for (const t of teams) {
      if (t.at) {
        // Where its phones last said it was (hunts that share positions).
        const mins = Math.max(0, Math.round((Date.now() - t.at.t) / 60_000));
        const inner = t.image ? `<img src="${esc(t.image)}" alt="">` : esc(t.icon || '');
        L.marker([t.at.lat, t.at.lng], {
          icon: L.divIcon({ className: `map-team live${t.flagged ? ' flagged' : ''}${mins >= 5 ? ' stale' : ''}`, html: `<span style="border-color:${esc(t.color)}${t.icon || t.image ? '' : `;background:${esc(t.color)}`}">${inner}</span>`, iconSize: [24, 24], iconAnchor: [12, 12] }),
          title: `${t.label} · seen ${mins ? `${mins} min ago` : 'just now'} (±${t.at.acc} m)${t.flagged ? ' · needs attention' : ''}`, keyboard: false, zIndexOffset: 2500,
        }).addTo(g);
        continue;
      }
      const s = hunt.stops.find((x) => x.id === t.stopId);
      const at = s && E.stopGps(s);
      if (!at) continue;
      const k = seen.get(t.stopId) ?? 0;
      seen.set(t.stopId, k + 1);
      const inner = t.image ? `<img src="${esc(t.image)}" alt="">` : esc(t.icon || '');
      L.marker([at.lat, at.lng], {
        icon: L.divIcon({ className: `map-team${t.flagged ? ' flagged' : ''}`, html: `<span style="border-color:${esc(t.color)}${t.icon || t.image ? '' : `;background:${esc(t.color)}`}">${inner}</span>`, iconSize: [24, 24], iconAnchor: [-6 - (k % 4) * 26, 34 - Math.floor(k / 4) * 26] }),
        title: `${t.label}${t.flagged ? ' · needs attention' : ''}`, interactive: true, keyboard: false, zIndexOffset: 2000,
      }).addTo(g);
    }
    // The first time there's something to show: frame it.
    const chosen = focus && hunt.stops.find((x) => x.id === selectedId);
    const chosenAt = chosen && E.stopGps(chosen);
    if (!fitted.current && chosenAt) {
      fitted.current = true;
      m.setView([chosenAt.lat, chosenAt.lng], 18);
    } else if (!fitted.current && pts.length) {
      fitted.current = true;
      if (pts.length === 1) m.setView(pts[0], 18); else m.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 19 });
    }
  }, [hunt, selectedId, editable, teams, pins, marks]);

  // This device, as a blue dot (the crew phone on the setup walk).
  useEffect(() => {
    if (!showMe || !('geolocation' in navigator)) return;
    let dot: L.CircleMarker | null = null;
    const id = navigator.geolocation.watchPosition((p) => {
      const m = map.current;
      if (!m) return;
      const at: L.LatLngExpression = [p.coords.latitude, p.coords.longitude];
      if (dot) dot.setLatLng(at);
      else dot = L.circleMarker(at, { radius: 7, color: '#fff', weight: 2, fillColor: '#2a6fdb', fillOpacity: 1 }).bindTooltip('You').addTo(m);
    }, () => undefined, { enableHighAccuracy: true, maximumAge: 5000 });
    return () => { navigator.geolocation.clearWatch(id); dot?.remove(); };
  }, [showMe]);

  // Choosing another checkpoint with a location: bring it into view.
  useEffect(() => {
    const s = hunt.stops.find((x) => x.id === selectedId);
    const at = s && E.stopGps(s);
    if (at && map.current && !map.current.getBounds().contains([at.lat, at.lng])) map.current.panTo([at.lat, at.lng]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const search = async () => {
    if (!query.trim()) return;
    setNote(''); setHits(null);
    try {
      const found = await MAP_PROVIDER.search(query.trim());
      if (!found.length) setNote('Nothing found: try a postcode, or the venue’s name and town.');
      else if (found.length === 1) go(found[0]); else setHits(found);
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Search isn’t working right now.');
    }
  };
  const go = (h: PlaceHit) => { setHits(null); map.current?.setView([h.lat, h.lng], 18); };
  const nearMe = () => {
    if (!('geolocation' in navigator)) return setNote('This device can’t share its location.');
    navigator.geolocation.getCurrentPosition((p) => map.current?.setView([p.coords.latitude, p.coords.longitude], 18), () => setNote('Couldn’t get this device’s location.'), { enableHighAccuracy: true, timeout: 10000 });
  };
  const chosen = hunt.stops.find((s) => s.id === selectedId);
  return (
    <div className="col" style={{ gap: 8 }}>
      {findBox && <form className="row wrap" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); void search(); }}>
        <input className="fld sm" style={{ flex: '1 1 220px' }} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find the venue: a postcode, or its name and town" aria-label="Find a place on the map" />
        <button className="mini" type="submit">Find</button>
        <button className="mini" type="button" onClick={nearMe} title="Show where this device is">Near me</button>
      </form>}
      {hits && <ul className="card r12 map-hits">{hits.map((h) => <li key={`${h.lat},${h.lng}`}><button type="button" className="menu-item" onClick={() => go(h)}>{h.name}</button></li>)}</ul>}
      {note && <span className="small" style={{ color: 'var(--brass-text)' }}>{note}</span>}
      <div ref={box} className="location-map" style={{ height }} />
      {help ?? (editable && <span className="small muted">
        {chosen ? <>Click the map{E.stopGps(chosen) ? ', or drag its highlighted pin,' : ''} to put <b>{chosen.name}</b> there. </> : null}
        Map pins are close but not exact: for hot or cold, confirm the spot on site with a phone.
      </span>)}
    </div>
  );
}
