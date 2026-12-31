// "This photo was taken here": a phone photo uploaded for a checkpoint (its spot photo, a Sight or Photo
// reference) usually records where it was taken. That's offered as the checkpoint's location, beside
// the upload and on Map and GPS, without changing anything until the organiser says so.
import { useSyncExternalStore } from 'react';
import * as E from '../shared/engine';
import type { Stop } from '../shared/types';
import { metresBetween, readPhotoGps, type LatLng } from '../shared/locate';
import { setStopGps } from '../shared/store';

interface Offer { stopId: string; at: LatLng & { acc?: number }; what: string }
let offer: Offer | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

/** Read where a picked photo was taken (JPEGs only: phones write it there), to offer it for this checkpoint. */
export async function notePhotoPlace(stopId: string, file: File | undefined, what: string): Promise<void> {
  if (!file || !/jpe?g$/i.test(file.type || file.name)) return;
  try {
    const at = readPhotoGps(await file.slice(0, 256 * 1024).arrayBuffer());
    if (!at) return;
    offer = { stopId, at, what };
    tell();
  } catch {
    /* unreadable: nothing to offer */
  }
}

function useOffer(stopId: string): Offer | null {
  const o = useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => offer);
  return o?.stopId === stopId ? o : null;
}

/** The offer for this checkpoint, if its last photo says where it was taken. */
export function PhotoPlaceOffer({ stop }: { stop: Stop }) {
  const o = useOffer(stop.id);
  if (!o) return null;
  const g = E.stopGps(stop);
  const off = g ? Math.round(metresBetween(g, o.at)) : null;
  const close = () => { offer = null; tell(); };
  if (off !== null && off < 10) {
    return <div className="note small" role="status"><span style={{ flex: 1 }}>The {o.what} was taken {off} m from {stop.name}’s location: they agree.</span><button type="button" className="mini" onClick={close}>OK</button></div>;
  }
  return (
    <div className="note small" role="status" style={{ alignItems: 'center' }}>
      <span style={{ flex: 1 }}>
        {off === null ? <>The {o.what} says where it was taken{o.at.acc ? ` (±${o.at.acc} m)` : ''}. Use that as {stop.name}’s location?</>
          : <>The {o.what} was taken <b>{off} m</b> from {stop.name}’s location ({E.GPS_SOURCE[g!.by].toLowerCase()}). Use where the photo was taken instead?</>}
      </span>
      <button type="button" className="mini" onClick={() => { setStopGps(stop.id, { lat: o.at.lat, lng: o.at.lng, ...(o.at.acc ? { acc: o.at.acc } : {}), at: Date.now(), by: 'photo' }); close(); }}>Use the photo’s location</button>
      <button type="button" className="mini" onClick={close}>No</button>
    </div>
  );
}
