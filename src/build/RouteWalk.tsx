// Route walk (builder, phone): walk the hunt in stop order and set each stop's
// GPS location at its hiding spot. Saved to the draft; setup later confirms it.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import * as E from '../shared/engine';
import { haversineM, sampleGps } from '../shared/hotcold';
import { mapsPointUrl } from '../shared/gmaps';
import { setStopGps, useDB } from '../shared/store';
import { Phone } from '../play/PlayShell';
import { useOrgLinks } from '../play/GameRoutes';

export function RouteWalk() {
  const O = useOrgLinks();
  const db = useDB();
  const hunt = db.draft;
  const [params, setParams] = useSearchParams();
  const firstUnset = Math.max(0, hunt.stops.findIndex((s) => !E.plannedGps(s)));
  const wanted = hunt.stops.findIndex((s) => s.id === params.get('stop'));
  const idx = wanted >= 0 ? wanted : firstUnset;
  const stop = hunt.stops[idx];
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (!stop) return <Phone><div className="phone-body">No checkpoints yet. <Link to={O.build()}>Back to the Builder</Link></div></Phone>;

  const g = E.stopGps(stop);
  const planned = E.plannedGps(stop);
  const prev = hunt.stops.slice(0, idx).reverse().find((s) => E.plannedGps(s));
  const fromPrev = planned && prev ? Math.round(haversineM(E.plannedGps(prev)!, planned)) : null;
  const setCount = hunt.stops.filter((s) => E.plannedGps(s)).length;
  const go = (k: number) => {
    setParams({ stop: hunt.stops[Math.max(0, Math.min(hunt.stops.length - 1, k))].id });
    setMsg(null);
  };

  const capture = async () => {
    setBusy(true);
    setMsg({ ok: true, text: 'Hold still at the hiding spot. Reading GPS…' });
    try {
      const f = await sampleGps(5000);
      const acc = Math.round(f.acc);
      setStopGps(stop.id, { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), acc: f.acc, at: Date.now(), by: 'walk' });
      const fuzzy = stop.hotCold.enabled ? acc > stop.hotCold.radiusM : acc > 30;
      setMsg(fuzzy
        ? { ok: false, text: `Saved, but ±${acc} m is fuzzy${stop.hotCold.enabled ? ` for a ${stop.hotCold.radiusM} m hot-or-cold circle` : ''}. Step into the open and set it again.` }
        : { ok: true, text: `Saved: ${f.lat.toFixed(5)}, ${f.lng.toFixed(5)} (±${acc} m).` });
    } catch (e) {
      setMsg({ ok: false, text: `${e instanceof Error ? e.message : 'No GPS reading.'}${stop.hotCold.enabled ? '' : ' Indoors that’s normal: you can skip this checkpoint.'}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Phone banner={<div className="mode-banner" style={{ background: 'var(--tint)', color: 'var(--green-hover)' }}>BUILD MODE · ROUTE WALK · DRAFT</div>}>
      <div className="phone-body" style={{ paddingTop: 14, gap: 12 }}>
        <div className="col" style={{ gap: 6 }}>
          <div className="spread" style={{ fontSize: 13, fontWeight: 600 }}>
            <span>Checkpoint {E.stopLabel(hunt, idx)} of {hunt.stops.length}</span>
            <span className="muted">{setCount} of {hunt.stops.length} located</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${hunt.stops.length},minmax(0,1fr))`, gap: 4 }}>
            {hunt.stops.map((s, k) => (
              <button key={s.id} aria-label={`Checkpoint ${k + 1}: ${s.name}${E.plannedGps(s) ? ', located' : ''}`} onClick={() => go(k)} style={{ height: 6, border: 0, padding: 0, borderRadius: 3, background: k === idx ? 'var(--brass-dark)' : E.plannedGps(s) ? 'var(--green)' : s.hotCold.enabled ? '#E3B3A6' : '#E2DDD1' }} />
            ))}
          </div>
        </div>

        <section className="card r16" style={{ padding: 14, gap: 10 }}>
          <div className="row wrap" style={{ gap: 6 }}>
            <span className="tag green">{stop.type}</span>
            {stop.hotCold.enabled && <span className="tag" style={{ background: 'var(--warn-bg)', color: 'var(--brass-text)' }}>Hot or cold: GPS required</span>}
          </div>
          <h1 className="display" style={{ fontSize: 22 }}>{stop.name}</h1>
          <span className="muted" style={{ fontSize: 14 }}>{stop.location}</span>
          <p style={{ fontSize: 14, lineHeight: 1.45 }}><b style={{ fontWeight: 600 }}>Hiding spot:</b> {stop.findMe}</p>
          {stop.spotPhoto && <img src={stop.spotPhoto} alt={`The spot for ${stop.name}`} style={{ width: '100%', maxHeight: 260, objectFit: 'cover', borderRadius: 12 }} />}
          <div className="note" style={{ flexDirection: 'column', gap: 2 }}>
            {g ? (
              <>
                <span><b style={{ fontWeight: 600 }}>{E.GPS_SOURCE[g.by]}</b>{g.acc !== undefined ? ` · ±${Math.round(g.acc)} m` : ''}{g.at ? ` · ${E.fmtClock(g.at)}` : ''}</span>
                <span className="small muted">{g.lat.toFixed(5)}, {g.lng.toFixed(5)}{g.by === 'estimate' ? ' · placeholder only: set it here' : <> · <a href={mapsPointUrl(g)} target="_blank" rel="noreferrer">View in Google Maps</a></>}</span>
                {fromPrev !== null && <span className="small muted">{fromPrev} m from {prev!.name} (about {Math.max(1, Math.round(fromPrev / 70))} min walk)</span>}
              </>
            ) : (
              <span>No location yet.{stop.hotCold.enabled ? ' Needed for hot or cold.' : ' Optional indoors; useful for setup and pack-down.'}</span>
            )}
          </div>
        </section>

        <button className="btn big" disabled={busy} onClick={capture}>{planned ? 'Set again here' : 'Set GPS location here'}</button>
        {msg && <div className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</div>}
        {planned && <button className="mini" style={{ alignSelf: 'center', color: 'var(--error)' }} disabled={busy} onClick={() => { setStopGps(stop.id, undefined); setMsg({ ok: true, text: 'Location cleared.' }); }}>Clear location</button>}
        <span className="small muted" style={{ lineHeight: 1.45 }}>Stand where the item will be hidden. Locations go into the draft; publish to use them in play. The setup walkthrough confirms them on the day.</span>
      </div>
      <div style={{ padding: '12px 20px 20px', display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 10, flex: 'none' }}>
        <button className="btn outline" style={{ height: 50, borderRadius: 12 }} disabled={idx === 0} onClick={() => go(idx - 1)}>Previous</button>
        {idx < hunt.stops.length - 1
          ? <button className="btn" style={{ height: 50, borderRadius: 12 }} onClick={() => go(idx + 1)}>{planned || !stop.hotCold.enabled ? 'Next checkpoint' : 'Skip for now'}</button>
          : <Link to={O.build('map')} className="btn" style={{ height: 50, borderRadius: 12 }}>Done</Link>}
      </div>
    </Phone>
  );
}
