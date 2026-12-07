// The hunt's checkpoint locations in Google Maps: the walking route (in parts past
// Google's 11-point limit) and a KML file for Google My Maps. In the Builder (Venue map)
// and the Games Master console (beside its maps, and on the setup page).
import { downloadText } from './Qr';
import { huntKml, huntPoints, mapsRouteUrls } from '../shared/gmaps';
import type { Hunt } from '../shared/types';

export function GoogleMapsPanel({ hunt, compact = false, label = true }: { hunt: Hunt; compact?: boolean; label?: boolean }) {
  const pts = huntPoints(hunt);
  const routes = mapsRouteUrls(pts);
  const file = `${(hunt.title || 'hunt').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'hunt'}-checkpoints.kml`;
  const btn = { fontSize: compact ? 13 : 14, ...(compact ? { height: 32, padding: '0 10px' } : {}) };
  return (
    <div className="col" style={{ gap: 8, ...(compact ? {} : { borderTop: '1px solid var(--line)', paddingTop: 14 }) }}>
      {!compact && <h3 style={{ fontSize: 15, fontWeight: 600 }}>Google Maps</h3>}
      {pts.length < 2 ? (
        <span className="small muted">{compact ? 'Google Maps: set GPS on at least two checkpoints (Builder → Venue map) to see the route.' : 'Set GPS locations on at least two checkpoints (Walk the route, or Quick add on a phone) to see the route in Google Maps.'}</span>
      ) : (
        <>
          <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
            {compact && label && <span className="small" style={{ fontWeight: 600 }}>Google Maps:</span>}
            {routes.map((u, i) => (
              <a key={u} href={u} target="_blank" rel="noreferrer" className="ghost" style={btn}>{routes.length > 1 ? `Route part ${i + 1} of ${routes.length}` : compact ? 'Walking route' : 'Open the walking route'}</a>
            ))}
            <button className="ghost" style={btn} onClick={() => downloadText(file, huntKml(hunt), 'application/vnd.google-earth.kml+xml')}>Download KML</button>
          </div>
          {compact ? (
            <span className="small muted">{pts.length} of {hunt.stops.length} checkpoints located. Import the KML into Google My Maps for a map to keep. Organisers only: it shows every hiding spot.</span>
          ) : (
            <span className="small muted" style={{ lineHeight: 1.45 }}>
              {pts.length} of {hunt.stops.length} checkpoints located; the route visits them in hunt order{pts.length < hunt.stops.length ? ', skipping any without GPS' : ''}.
              {routes.length > 1 ? ' Google’s links take 11 stops at most, so the route comes in parts: each starts where the last ended.' : ''}
              {' '}To keep it as a map, open <a href="https://www.google.com/maps/d/" target="_blank" rel="noreferrer">Google My Maps</a>, create a map, choose <b>Import</b> and pick the KML file: you get numbered pins, each named for its checkpoint with its hiding spot and code, and the route line. Google Earth opens the file too.
              {' '}It shows where every checkpoint is hidden, so keep it among organisers.
            </span>
          )}
        </>
      )}
    </div>
  );
}
