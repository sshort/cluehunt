// The crew's walk round the venue, one item at a time, in the Builder's route-walk style.
// The same list serves both ends of the day:
//   setup:   place → scan to register → set GPS → photo
//   pack up: find it (its photo, spot and map link) → collected
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { tagUrl } from '../components/Qr';
import { Scanner } from '../components/Scanner';
import { challengeName } from '../shared/challenges';
import * as E from '../shared/engine';
import { mapsPointUrl } from '../shared/gmaps';
import { haversineM, sampleGps } from '../shared/hotcold';
import { measureSignal } from '../shared/offline';
import { liveHunt, setStopGps, update, useDB, useOpenGame } from '../shared/store';
import type { DB, Hunt, SetupItem, Stop } from '../shared/types';
import { FloorPlan } from '../components/FloorPlan';
import { Phone } from '../play/PlayShell';
import { useOrgLinks } from '../play/GameRoutes';
import { DayViews } from '../gm/CrewDay';

export type WalkMode = 'setup' | 'packup';
/** The route picker's "All routes": every item in checkpoint order. */
export const ALL_ROUTES = '*';

async function compress(file: File, maxPx = 640): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxPx / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7);
}

/** Whether an item's part of the day is finished. */
export function itemDone(i: SetupItem, mode: WalkMode): boolean {
  return mode === 'packup' ? !!i.collectedAt : i.status === 'Verified' && E.gpsDone(i) && !!i.photo;
}

/** Where an item is: the reading taken at setup, else its checkpoint's planned location. */
export function itemPlace(db: DB, i: SetupItem): { lat: number; lng: number; acc?: number; label: string } | undefined {
  if (i.gps) return { ...i.gps, label: 'Set at setup' };
  const p = E.plannedGps(db.draft.stops.find((s) => s.id === i.stopId));
  return p ? { ...p, label: `Planned (${E.GPS_SOURCE[p.by].toLowerCase()})` } : undefined;
}

/** The best picture of an item's spot: the photo taken at setup, else the Builder's spot photo. */
export function itemPicture(db: DB, i: SetupItem): { src: string; label: string } | undefined {
  if (i.photo) return { src: i.photo, label: 'Photo taken at setup' };
  const sp = db.draft.stops.find((s) => s.id === i.stopId)?.spotPhoto;
  return sp ? { src: sp, label: 'Spot photo from the Builder' } : undefined;
}

const LocationMap = lazy(() => import('../build/LocationMap'));

/** Where the item goes: the real map zoomed to it (with this phone as a blue dot), or its pin on the plan. */
function WhereItGoes({ hunt, stop }: { hunt: Hunt; stop: Stop }) {
  const [floor, setFloor] = useState(() => E.floorOf(hunt, stop));
  const style = E.venueMapStyle(hunt);
  const g = E.stopGps(stop);
  const desk = E.gpsFromDesk(E.plannedGps(stop));
  const onMap = style !== 'plan' && !!g;
  const onPlan = style !== 'gps' && E.onPlan(stop) && E.floorsOf(hunt).some((f) => f.plan);
  if (!onMap && !onPlan) return null;
  return (
    <details className="where-goes" open>
      <summary className="small" style={{ fontWeight: 600 }}>Where it goes{desk ? ' · placed from a desk: confirm with Set GPS here' : ''}</summary>
      {onMap
        ? <Suspense fallback={<div className="location-map" style={{ height: 200 }} />}><LocationMap hunt={hunt} selectedId={stop.id} editable={false} findBox={false} help={null} focus showMe pins="xsmall" height={200} /></Suspense>
        : <FloorPlan hunt={hunt} floor={floor} onFloor={setFloor} selected={stop.id} pins="small" height={200} />}
    </details>
  );
}

export function SetupWalk({ mode = 'setup' }: { mode?: WalkMode }) {
  const O = useOrgLinks();
  const db = useDB();
  const game = useOpenGame();
  const hunt = liveHunt(db);
  const packup = mode === 'packup';
  const home = O.gm(packup ? 'pack-up' : 'setup');
  const [params, setParams] = useSearchParams();
  const routes = [...new Set(db.setup.map((i) => i.route))];
  const asked = db.setup.find((i) => i.id === params.get('item'));
  const route = params.get('route') ?? ALL_ROUTES;
  const all = route === ALL_ROUTES || !routes.includes(route);
  const order = (i: SetupItem) => (i.stopId ? hunt.stops.findIndex((s) => s.id === i.stopId) : -1);
  const items = all ? [...db.setup].sort((a, b) => order(a) - order(b)) : db.setup.filter((i) => i.route === route);
  const wanted = items.findIndex((i) => i.id === asked?.id);
  const idx = wanted >= 0 ? wanted : Math.max(0, items.findIndex((i) => !itemDone(i, mode)));
  const item = items[idx];
  const [scanning, setScanning] = useState(false);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  // Name the item in the link, so finishing it doesn't jump to the next open one.
  useEffect(() => {
    if (item && params.get('item') !== item.id) setParams({ route, item: item.id }, { replace: true });
  }, [item?.id, route]);

  if (!item) return <Phone><div className="phone-body"><DayViews mode={mode} view="walk" />No items to {packup ? 'collect' : 'place'} yet. They come from the published hunt’s checkpoints.</div></Phone>;

  const stop = hunt.stops.find((s) => s.id === item.stopId);
  const draftStop = db.draft.stops.find((s) => s.id === item.stopId);
  const scannable = !!stop && E.normalizeCode(item.code) === E.normalizeCode(stop.code);
  const patch = (p: Partial<SetupItem>) => update((d) => Object.assign(d.setup.find((x) => x.id === item.id)!, p));
  const go = (k: number) => {
    const next = items[Math.max(0, Math.min(items.length - 1, k))];
    setParams({ route, item: next.id });
    setMsg(null);
    setScanning(false);
  };

  const place = itemPlace(db, item);
  const prev = items.slice(0, idx).reverse().map((i) => ({ i, p: itemPlace(db, i) })).find((x) => x.p);
  const fromPrev = place && prev ? Math.round(haversineM(prev.p!, place)) : null;
  const picture = itemPicture(db, item);
  const doneCount = items.filter((i) => itemDone(i, mode)).length;

  /* ---------- setup steps ---------- */
  const placed = !!item.placedAt || item.status === 'Placed' || item.status === 'Verified';
  const registered = item.status === 'Verified';
  const needGps = E.gpsRequired(hunt, item);
  const gpsSet = E.gpsDone(item);
  const step = !placed ? 0 : !registered ? 1 : !gpsSet ? 2 : !item.photo ? 3 : 4;
  // The stop's location from the build phase; only the stop's own trigger item is checked against it.
  const plan = scannable ? E.plannedGps(draftStop) : undefined;
  const mismatch = item.gpsCheck?.outcome === 'mismatch';

  const register = (raw?: string) => {
    if (scannable && raw !== undefined && E.normalizeCode(raw) !== E.normalizeCode(item.code)) {
      setMsg({ ok: false, text: `That’s ${raw}. This item should be ${item.code}.` });
      return;
    }
    setScanning(false);
    patch({ status: 'Verified', problem: undefined });
    setMsg({ ok: true, text: `${item.code} linked to ${stop?.name ?? 'the hunt'}. Now ${plan ? 'confirm' : 'set'} its GPS location.` });
    setCode('');
  };

  // Stand at the hiding spot and take a smoothed reading. With a plan: confirm it
  // (close enough) or flag the difference for crew to decide. Without: set it.
  const setGps = async () => {
    setBusy(true);
    setMsg({ ok: true, text: 'Hold still at the spot. Reading GPS…' });
    try {
      const f = await sampleGps(5000);
      const gps = { lat: +f.lat.toFixed(6), lng: +f.lng.toFixed(6), acc: f.acc, at: Date.now() };
      const acc = Math.round(f.acc);
      const r = stop?.hotCold.radiusM ?? 30;
      const fuzzy = needGps && acc > r ? ` ±${acc} m is fuzzy for a ${r} m circle, so retake in the open if you can.` : '';
      if (plan) {
        const cmp = E.compareToPlan(plan, gps);
        if (cmp.within) {
          patch({ gps, gpsSkipped: undefined, gpsCheck: { outcome: 'confirmed', distM: cmp.distM } });
          // A plan set from a desk (a map pin, a photo, typed): the reading here is better, so keep it.
          const better = E.gpsFromDesk(plan) && stop;
          if (better) setStopGps(stop.id, { ...gps, by: 'setup' });
          setMsg({ ok: !fuzzy, text: `Confirmed: ${cmp.distM} m from the planned spot (±${acc} m)${better ? ` · this reading is now ${stop.name}’s location` : ''}.${fuzzy}` });
        } else {
          patch({ gps, gpsSkipped: undefined, gpsCheck: { outcome: 'mismatch', distM: cmp.distM } });
          setMsg(null);
        }
      } else {
        patch({ gps, gpsSkipped: undefined, gpsCheck: { outcome: 'set' } });
        if (scannable && stop) setStopGps(stop.id, { ...gps, by: 'setup' });
        setMsg({ ok: !fuzzy, text: `Location set: ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)} (±${acc} m)${scannable && stop ? ` · saved as ${stop.name}’s location` : ''}.${fuzzy}` });
      }
    } catch (e) {
      setMsg({ ok: false, text: `${e instanceof Error ? e.message : 'No GPS reading.'}${needGps ? ' This checkpoint needs GPS for hot or cold: try again outside.' : ''}` });
    } finally {
      setBusy(false);
    }
  };
  const acceptHere = () => {
    if (!item.gps || !stop) return;
    setStopGps(stop.id, { ...item.gps, by: 'setup' });
    patch({ gpsCheck: { outcome: 'updated', distM: item.gpsCheck?.distM } });
    setMsg({ ok: true, text: `${stop.name}’s location updated to where the item is now.` });
  };
  const photo = async (f?: File) => {
    if (!f) return;
    patch({ photo: await compress(f) });
    setMsg({ ok: true, text: 'Photo saved for the “find me” hint and pack up.' });
  };

  // Optional, and not a step: no signal is fine once players have joined (clues open from the copy on their phone).
  const signal = E.signalAt(item);
  const checkSignal = async () => {
    setBusy(true);
    const r = await measureSignal();
    patch({ signal: { ms: r.ok ? r.ms : null, at: Date.now() } });
    setBusy(false);
  };

  const steps = [
    { label: 'Place it', todo: 'Put it in the spot shown above', done: item.placedAt ? `Placed ${E.fmtClock(item.placedAt)}` : 'Placed', action: 'Done', go: () => patch({ placedAt: Date.now(), status: item.status === 'Not placed' || item.status === 'Problem' ? 'Placed' : item.status, problem: undefined }) },
    { label: scannable ? 'Scan to register' : 'Confirm in place', todo: scannable ? `Links this item to ${stop ? `Checkpoint ${E.stopLabel(hunt, hunt.stops.indexOf(stop))}` : 'its checkpoint'}` : 'Confirms the item is in its spot', done: scannable ? `${item.code} linked` : `${item.code} confirmed`, action: scannable ? 'Scan' : 'Confirm', go: () => (scannable ? setScanning(true) : register()) },
    {
      label: plan ? 'Confirm GPS location' : 'Set GPS location',
      important: needGps,
      todo: mismatch
        ? `Reading is ${item.gpsCheck?.distM} m from the planned spot: choose below`
        : plan
          ? `Planned on the ${E.GPS_SOURCE[plan.by].toLowerCase()}${plan.acc !== undefined ? ` (±${Math.round(plan.acc)} m)` : ''}. Stand at the spot to confirm it`
          : needGps
            ? 'Required, and not set while building: stand at the hiding spot to set it (hot-or-cold target)'
            : scannable ? 'Not set while building: stand at the spot to set it. Used for pack up' : 'Stand at the spot. Used to find it again at pack up',
      done: !item.gps ? 'Skipped (indoors)'
        : item.gpsCheck?.outcome === 'confirmed' ? `Confirmed · ${item.gpsCheck.distM} m from plan · ±${Math.round(item.gps.acc)} m`
        : item.gpsCheck?.outcome === 'updated' ? `Location moved ${item.gpsCheck.distM} m to here · ±${Math.round(item.gps.acc)} m`
        : `Set · ${item.gps.lat.toFixed(5)}, ${item.gps.lng.toFixed(5)} · ±${Math.round(item.gps.acc)} m`,
      action: mismatch ? 'Retake' : plan ? 'Confirm' : 'Set GPS',
      go: setGps,
      skip: needGps ? undefined : () => { patch({ gpsSkipped: true, gpsCheck: undefined }); setMsg({ ok: true, text: 'GPS skipped for this indoor item.' }); },
    },
    { label: 'Photo in place', todo: 'Used for the “find me” hint and pack up', done: 'Photo saved', action: 'Take photo', go: () => file.current?.click() },
  ] as { label: string; todo: string; done: string; action: string; go: () => void; important?: boolean; skip?: () => void }[];

  const barColour = (it: SetupItem, k: number) => k === idx ? 'var(--brass-dark)'
    : itemDone(it, mode) ? 'var(--green)'
    : !packup && it.status === 'Problem' ? 'var(--error)'
    : !packup && it.status !== 'Not placed' ? '#B9CDBF' : '#E2DDD1';
  const last = idx === items.length - 1;
  // Across every route: what the list shows warnings for.
  const attention = packup ? 0 : db.setup.filter((i) => i.status === 'Problem' || i.gpsCheck?.outcome === 'mismatch').length;
  const finished = packup ? !!item.collectedAt : step >= 4;

  return (
    <Phone banner={<div className="mode-banner" style={{ background: packup ? '#EFE6D2' : '#DCE8E0', color: packup ? 'var(--brass-text)' : 'var(--green-hover)' }}>{packup ? 'PACK UP' : 'SETUP'} · {all ? 'ALL ROUTES' : `${route.toUpperCase()} ROUTE`}</div>}>
      <div className="phone-body" style={{ paddingTop: 14, gap: 12 }}>
        <DayViews mode={mode} view="walk" note={attention ? `${attention} ⚠` : undefined} />
        <div className="col" style={{ gap: 6 }}>
          <div className="spread" style={{ fontSize: 13, fontWeight: 600 }}>
            <span>Item {idx + 1} of {items.length}</span>
            <span className="muted">{doneCount} of {items.length} {packup ? 'collected' : 'set up'}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${items.length},minmax(0,1fr))`, gap: 4 }}>
            {items.map((it, k) => <button key={it.id} aria-label={`Item ${k + 1}: ${it.item}${itemDone(it, mode) ? packup ? ', collected' : ', done' : ''}`} onClick={() => go(k)} style={{ height: 6, border: 0, padding: 0, borderRadius: 3, background: barColour(it, k) }} />)}
          </div>
          {routes.length > 1 && (
            <select className="fld sm" aria-label="Route" value={all ? ALL_ROUTES : route} onChange={(e) => { const v = e.target.value; const next = v === ALL_ROUTES ? [...db.setup].sort((a, b) => order(a) - order(b)) : db.setup.filter((i) => i.route === v); setParams({ route: v, item: (next.find((i) => !itemDone(i, mode)) ?? next[0]).id }); setMsg(null); setScanning(false); }}>
              <option value={ALL_ROUTES}>All routes · {db.setup.filter((i) => itemDone(i, mode)).length}/{db.setup.length}</option>
              {routes.map((r) => <option key={r} value={r}>{r} route · {db.setup.filter((i) => i.route === r && itemDone(i, mode)).length}/{db.setup.filter((i) => i.route === r).length}</option>)}
            </select>
          )}
        </div>

        <section className="card r16" style={{ padding: 14, gap: 10 }}>
          <div className="row wrap" style={{ gap: 6 }}>
            <span className="tag green">{item.item}</span>
            <span className="tag">{item.code}</span>
            {all && routes.length > 1 && <span className="tag">{item.route} route</span>}
            {!packup && needGps && <span className="tag" style={{ background: 'var(--warn-bg)', color: 'var(--brass-text)' }}>Hot or cold: GPS required</span>}
            {packup && item.collectedAt && <span className="tag green">Collected {E.fmtClock(item.collectedAt)}</span>}
          </div>
          <h1 className="display" style={{ fontSize: 22 }}>{stop?.name ?? item.item}</h1>
          {stop && <span className="muted" style={{ fontSize: 14 }}>{stop ? `Checkpoint ${E.stopLabel(hunt, hunt.stops.indexOf(stop))}` : ''}{draftStop?.location ? ` · ${draftStop.location}` : ''}</span>}
          <p style={{ fontSize: 14, lineHeight: 1.45, overflowWrap: 'anywhere' }}><b style={{ fontWeight: 600 }}>{packup ? 'Where it is:' : 'Hiding spot:'}</b> {item.spot}{stop?.backupSpot ? <span className="muted"> · Backup: {stop.backupSpot}</span> : null}</p>
          {picture ? (
            <figure className="col" style={{ gap: 4, margin: 0 }}>
              <img src={picture.src} alt={`The spot for ${item.item}`} style={{ width: '100%', maxHeight: 260, objectFit: 'cover', borderRadius: 12 }} />
              <figcaption className="small muted">{picture.label}</figcaption>
            </figure>
          ) : !packup && (
            <div className="small muted" style={{ padding: '14px 12px', borderRadius: 12, border: '1px dashed #BDB6A6', textAlign: 'center' }}>No photo of the spot yet: take one below once it’s placed.</div>
          )}
          {draftStop && <WhereItGoes hunt={db.draft} stop={draftStop} />}
          {!packup && stop?.type === 'Mini-game' && stop.challenge && (
            <div className="note" style={{ flexDirection: 'column', gap: 2 }}>
              <span>No tag here: players open the mini-game from their clue.</span>
              <span style={{ color: 'var(--brass-text)', fontWeight: 600 }}>{challengeName(stop.challenge.kind)} · {stop.challenge.title}</span>
            </div>
          )}
          {!packup && scannable && stop && stop.type !== 'Mini-game' && (
            <div className="note" style={{ flexDirection: 'column', gap: 2 }}>
              <span>{stop.type.includes('NFC') ? 'Tag and QR open' : 'QR opens'} <b style={{ wordBreak: 'break-all' }}>{tagUrl(game.slug, stop.code)}</b></span>
              {stop.challenge && <span style={{ color: 'var(--brass-text)', fontWeight: 600 }}>Players must solve: {challengeName(stop.challenge.kind)} · {stop.challenge.title}</span>}
            </div>
          )}
          <div className="note" style={{ flexDirection: 'column', gap: 2 }}>
            {place ? (
              <>
                <span><b style={{ fontWeight: 600 }}>{place.label}</b>{place.acc !== undefined ? ` · ±${Math.round(place.acc)} m` : ''}</span>
                <span className="small muted">{place.lat.toFixed(5)}, {place.lng.toFixed(5)} · <a href={mapsPointUrl(place)} target="_blank" rel="noreferrer">View in Google Maps</a></span>
                {fromPrev !== null && <span className="small muted">{fromPrev} m from {prev!.i.item} at {hunt.stops.find((s) => s.id === prev!.i.stopId)?.name ?? 'the start'} (about {Math.max(1, Math.round(fromPrev / 70))} min walk)</span>}
              </>
            ) : (
              <span>No location yet.{packup ? ' Use the spot and photo to find it.' : ' Set it at the spot below.'}</span>
            )}
          </div>
          {item.problem && <div className="err">Problem: {item.problem}</div>}
        </section>

        {packup ? (
          <>
            <button className={`btn big ${item.collectedAt ? 'outline' : ''}`} onClick={() => patch({ collectedAt: item.collectedAt ? undefined : Date.now() })}>{item.collectedAt ? 'Collected ✓ (tap to undo)' : 'Collected it'}</button>
            <span className="small muted" style={{ lineHeight: 1.45 }}>Pick it up and check it off. Items still out are listed under Pack up, and the pack-up list downloads for the record.</span>
          </>
        ) : (
          <>
            {scanning && (
              <div className="card" style={{ padding: 12, gap: 10 }}>
                <Scanner height={220} hint={`Scan ${item.code}`} onResult={(t) => register(t)} />
                <div className="row">
                  <input className="fld sm grow" placeholder="Or type the code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
                  <button className="primary-sm" style={{ height: 42 }} disabled={!code} onClick={() => register(code)}>OK</button>
                  <button className="mini" style={{ height: 42 }} onClick={() => setScanning(false)}>Close</button>
                </div>
              </div>
            )}
            <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void photo(e.target.files?.[0])} />
            <section className="col">
              {steps.map((s, i) => {
                const done = i < step;
                const current = i === step;
                return (
                  <div key={i} className="row" style={{ gap: 12, background: '#fff', border: `1px solid ${current ? (s.important ? 'var(--brass-dark)' : 'var(--green)') : 'var(--border)'}`, borderRadius: 12, padding: '10px 12px' }}>
                    <span className={`dot ${done ? 'on' : ''}`} style={{ fontSize: 13 }}>{done ? '✓' : i + 1}</span>
                    <span className="grow col" style={{ gap: 1, minWidth: 0 }}>
                      <span className="row" style={{ gap: 6, fontSize: 14, fontWeight: 600 }}>{s.label}{s.important && <span className="tag" style={{ background: 'var(--warn-bg)', color: 'var(--brass-text)', fontSize: 10, padding: '2px 6px' }}>Important</span>}</span>
                      <span className="small muted">{done ? s.done : s.todo}</span>
                    </span>
                    {current && s.skip && <button className="mini" style={{ height: 36, fontSize: 12 }} disabled={busy} onClick={s.skip}>Indoors: skip</button>}
                    {(current || (done && i >= 2)) && <button className="primary-sm" style={{ height: 36, padding: '0 12px', fontSize: 13 }} disabled={busy} onClick={s.go}>{done ? 'Retake' : s.action}</button>}
                  </div>
                );
              })}
            </section>
            <section className="row" aria-label="Signal check" style={{ gap: 12, background: '#fff', border: '1px solid var(--border)', borderRadius: 12, padding: '10px 12px' }}>
              <span className={`dot ${signal?.level === 'good' ? 'on' : ''}`} style={{ fontSize: 13 }}>{!signal ? '?' : signal.level === 'good' ? '✓' : '!'}</span>
              <span className="grow col" style={{ gap: 1, minWidth: 0 }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>Check signal <span className="muted" style={{ fontWeight: 400 }}>(optional)</span></span>
                <span className="small" role="status" style={{ color: signal && signal.level !== 'good' ? 'var(--brass-text)' : 'var(--muted)' }}>
                  {!signal ? 'Turn off Wi-Fi first, to test the phone signal'
                    : signal.level === 'good' ? signal.text
                    : `${signal.text}. Clues open from the copy on players’ phones, if they joined first. Keep the printed code as a backup`}
                </span>
              </span>
              <button className="mini" style={{ height: 36, fontSize: 12 }} disabled={busy} onClick={checkSignal}>{signal ? 'Check again' : 'Check'}</button>
            </section>
            {mismatch && item.gps && plan && (
              <div className="card" role="alert" style={{ gap: 8, background: 'var(--warn-bg)', borderColor: '#C9A867' }}>
                <b style={{ color: 'var(--brass-text)' }}>{item.gpsCheck?.distM} m from the planned spot</b>
                <span style={{ fontSize: 14, lineHeight: 1.45 }}>The route walk put {stop?.name ?? 'this checkpoint'} somewhere else (allowed ±{E.confirmToleranceM(plan, item.gps.acc)} m). Is the item in the right place?</span>
                <div className="row wrap">
                  <button className="primary-sm" disabled={busy} onClick={acceptHere}>It’s here: use this position</button>
                  <button className="ghost" disabled={busy} onClick={setGps}>I moved it: retake</button>
                </div>
              </div>
            )}
            <button className="mini" style={{ alignSelf: 'center', color: 'var(--error)' }} onClick={() => { const r = prompt('What’s wrong with this spot?'); if (r) { patch({ status: 'Problem', problem: r }); if (!last) go(idx + 1); } }}>Can’t place it here…</button>
          </>
        )}
        {msg && <div className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</div>}
      </div>
      <div style={{ padding: '12px 20px 20px', display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 10, flex: 'none' }}>
        <button className="btn outline" style={{ height: 50, borderRadius: 12 }} disabled={idx === 0} onClick={() => go(idx - 1)}>Previous</button>
        {!last
          ? <button className="btn" style={{ height: 50, borderRadius: 12 }} onClick={() => go(idx + 1)}>{finished ? 'Next item' : 'Skip for now'}</button>
          : <Link to={home} className="btn" style={{ height: 50, borderRadius: 12 }}>Done</Link>}
      </div>
    </Phone>
  );
}
