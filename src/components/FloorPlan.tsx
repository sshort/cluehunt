// The venue's plan pictures with their checkpoints: tabs for each floor when there's more than one, and
// on each only the checkpoints (and team pieces) on it. The Builder (and its Map and GPS) and the Games Master use it.
import type { ComponentProps } from 'react';
import * as E from '../shared/engine';
import type { Hunt } from '../shared/types';
import { SiteMap } from './SiteMap';

type MapProps = Omit<ComponentProps<typeof SiteMap>, 'plan' | 'fit' | 'stops' | 'labels' | 'rooms'>;

export function FloorTabs({ hunt, floor, onFloor, count = true }: { hunt: Hunt; floor: string; onFloor: (id: string) => void; count?: boolean }) {
  const floors = E.floorsOf(hunt);
  if (floors.length < 2) return null;
  return (
    <div className="row wrap floor-tabs" role="tablist" aria-label="Floors" style={{ gap: 4 }}>
      {floors.map((f) => {
        const n = hunt.stops.filter((s) => E.onPlan(s) && E.floorOf(hunt, s) === f.id).length;
        return <button key={f.id || 'main'} type="button" role="tab" aria-selected={floor === f.id} className={`mini${floor === f.id ? ' on' : ''}`} onClick={() => onFloor(f.id)}>{f.name}{count ? ` · ${n}` : ''}</button>;
      })}
    </div>
  );
}

export function FloorPlan({ hunt, floor, onFloor, showRooms = false, onRoom, dots = [], tabs = true, ...rest }: MapProps & { hunt: Hunt; floor: string; onFloor: (id: string) => void; showRooms?: boolean; onRoom?: (i: number) => void; tabs?: boolean }) {
  const floors = E.floorsOf(hunt);
  const f = floors.find((x) => x.id === floor) ?? floors[0];
  const on = hunt.stops.map((s, i) => ({ s, label: E.stopLabel(hunt, i) })).filter(({ s }) => E.floorOf(hunt, s) === f.id);
  return (
    <div className="col" style={{ gap: 6 }}>
      {tabs && <FloorTabs hunt={hunt} floor={f.id} onFloor={onFloor} />}
      <SiteMap {...rest} plan={f.plan} fit={f.fit} stops={on.map((x) => x.s)} labels={on.map((x) => x.label)} dots={dots.filter((d) => (d.floor ?? '') === f.id)}
        rooms={showRooms ? f.rooms : undefined} onRoom={onRoom} />
    </div>
  );
}
