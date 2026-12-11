// Set a checkpoint's location at the spot: the phone listens to its GPS, showing the accuracy as it
// settles (±25 m … ±8 m … ±4 m), and saves the average of the best readings when told to. It stops by
// itself after a minute, keeping what it has.
import { useEffect, useRef, useState } from 'react';
import * as E from '../shared/engine';
import type { Stop } from '../shared/types';
import { QUALITY_TEXT, quality, settle, type Reading } from '../shared/gpsCapture';
import { setStopGps } from '../shared/store';

const MAX_MS = 60_000;
const readingsText = (n: number) => `${n} reading${n === 1 ? '' : 's'}`;

export function GpsCapture({ stop, label, onSaved }: { stop: Stop; label: string; onSaved?: (r: Reading) => void }) {
  const [readings, setReadings] = useState<Reading[] | null>(null); // null: not listening
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const watch = useRef<number | null>(null);
  const radius = stop.hotCold.enabled ? stop.hotCold.radiusM : undefined;

  const stopListening = () => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
  };
  useEffect(() => stopListening, []);
  // A new checkpoint: start afresh.
  useEffect(() => { stopListening(); setReadings(null); setMsg(null); }, [stop.id]);
  useEffect(() => {
    if (readings === null || watch.current === null) return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() - startedAt > MAX_MS) stopListening();
    }, 500);
    return () => clearInterval(t);
  }, [readings === null, startedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = () => {
    if (!('geolocation' in navigator)) return setMsg({ ok: false, text: 'This phone can’t share its location.' });
    setMsg(null);
    setReadings([]);
    setStartedAt(Date.now());
    setNow(Date.now());
    watch.current = navigator.geolocation.watchPosition(
      (p) => setReadings((r) => [...(r ?? []), { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }]),
      (err) => {
        stopListening();
        setReadings(null);
        setMsg({ ok: false, text: err.code === err.PERMISSION_DENIED ? 'Location permission was declined: allow it for this site in the browser’s settings.' : 'Couldn’t get a GPS reading. Try again in the open.' });
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: MAX_MS },
    );
  };

  const best = readings && settle(readings);
  const latest = readings?.at(-1);
  const q = best && quality(best.acc, radius);
  const save = () => {
    if (!best || q === 'vague') return;
    stopListening();
    setStopGps(stop.id, { lat: best.lat, lng: best.lng, acc: best.acc, at: Date.now(), by: 'walk' });
    setReadings(null);
    setMsg({ ok: q !== 'rough' || !radius, text: `Saved: ±${Math.round(best.acc)} m from ${readingsText(readings!.length)}.${q === 'rough' && radius ? ` That’s loose for a ${radius} m hot-or-cold circle: step into the open and set it again if you can.` : ''}` });
    onSaved?.(best);
  };
  const listening = readings !== null && watch.current !== null;
  const secs = readings ? Math.round((now - startedAt) / 1000) : 0;

  if (readings === null) {
    return (
      <div className="col" style={{ gap: 8 }}>
        <button className="btn big" onClick={start}>{label}</button>
        {msg && <div className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</div>}
      </div>
    );
  }
  return (
    <div className="card r16 gps-capture" style={{ padding: 14, gap: 10 }} aria-live="polite">
      <div className="spread">
        <span className="small muted">{listening ? `Listening · ${secs} s · ${readingsText(readings.length)}` : `Stopped · ${readingsText(readings.length)}`}</span>
        {E.stopGps(stop) && <span className="small muted">Replaces {E.GPS_SOURCE[E.stopGps(stop)!.by].toLowerCase()}</span>}
      </div>
      {best ? (
        <>
          <div className={`gps-acc ${q}`}><b>±{Math.round(best.acc)} m</b><span>{QUALITY_TEXT[q!]}</span></div>
          <div className="gps-bar" aria-hidden><span className={q!} style={{ width: `${Math.max(6, Math.min(100, 100 - Math.log2(Math.max(1, best.acc)) * 14))}%` }} /></div>
          {latest && latest.acc > best.acc * 1.5 && <span className="small muted">Latest reading ±{Math.round(latest.acc)} m: keeping the better ones.</span>}
        </>
      ) : <span>Waiting for the first reading… hold the phone flat, in the open.</span>}
      <span className="small muted">Stand where the item will be hidden and keep still: it usually settles in 10–20 seconds.</span>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn" style={{ flex: 1 }} disabled={!best || q === 'vague'} onClick={save}>Save this location</button>
        <button className="btn outline" onClick={() => { stopListening(); setReadings(null); }}>Cancel</button>
      </div>
    </div>
  );
}
