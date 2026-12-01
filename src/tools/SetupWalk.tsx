// Setup walkthrough (crew phone): place → scan to register (stores GPS) → photo.
import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Scanner } from '../components/Scanner';
import * as E from '../shared/engine';
import { sampleGps } from '../shared/hotcold';
import { liveHunt, update, useDB } from '../shared/store';
import type { SetupItem } from '../shared/types';
import { Phone } from '../play/PlayShell';

async function compress(file: File, maxPx = 640): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxPx / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7);
}

export function SetupWalk() {
  const db = useDB();
  const hunt = liveHunt(db);
  const [params, setParams] = useSearchParams();
  const routes = [...new Set(db.setup.map((i) => i.route))];
  const route = params.get('route') ?? routes[0];
  const items = db.setup.filter((i) => i.route === route);
  const firstOpen = Math.max(0, items.findIndex((i) => i.status !== 'Verified' || !i.photo));
  const [pos, setPos] = useState<number | null>(null);
  const idx = Math.min(pos ?? firstOpen, items.length - 1);
  const item = items[idx];
  const [scanning, setScanning] = useState(false);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  if (!item) return <Phone><div className="phone-body">No items on this route. <Link to="/build/setup">Back</Link></div></Phone>;

  const stop = hunt.stops.find((s) => s.id === item.stopId);
  const scannable = !!stop && E.normalizeCode(item.code) === E.normalizeCode(stop.code);
  const patch = (p: Partial<SetupItem>) => update((d) => Object.assign(d.setup.find((x) => x.id === item.id)!, p));

  const placed = !!item.placedAt || item.status === 'Placed' || item.status === 'Verified';
  const registered = item.status === 'Verified';
  const photographed = !!item.photo;
  const step = !placed ? 0 : !registered ? 1 : !photographed ? 2 : 3;

  const register = async (raw?: string) => {
    if (scannable && raw !== undefined && E.normalizeCode(raw) !== E.normalizeCode(item.code)) {
      setMsg({ ok: false, text: `That’s ${raw}. This item should be ${item.code}.` });
      return;
    }
    setScanning(false);
    setBusy(true);
    setMsg({ ok: true, text: 'Saving GPS…' });
    let gps: SetupItem['gps'];
    try {
      const f = await sampleGps(3000);
      gps = { lat: f.lat, lng: f.lng, acc: f.acc };
    } catch {
      gps = undefined;
    }
    patch({ status: 'Verified', problem: undefined, gps });
    // Outdoor stops: the registered position becomes the hot-or-cold target in the draft.
    if (gps && stop?.hotCold.enabled) {
      update((d) => {
        const s = d.draft.stops.find((x) => x.id === stop.id);
        if (s) Object.assign(s.hotCold, { lat: +gps!.lat.toFixed(6), lng: +gps!.lng.toFixed(6) });
      });
    }
    setMsg({ ok: true, text: `${item.code} linked to ${stop?.name ?? 'the hunt'}${gps ? ` · GPS ±${Math.round(gps.acc)} m saved` : ' · no GPS (indoors?)'}` });
    setBusy(false);
    setCode('');
  };

  const photo = async (f?: File) => {
    if (!f) return;
    patch({ photo: await compress(f) });
    setMsg({ ok: true, text: 'Photo saved for the “find me” hint and pack-down.' });
  };

  const steps = [
    { label: 'Place it', todo: 'Put it in the spot shown above', done: item.placedAt ? `Placed ${E.fmtClock(item.placedAt)}` : 'Placed', action: 'Done', go: () => patch({ placedAt: Date.now(), status: item.status === 'Not placed' || item.status === 'Problem' ? 'Placed' : item.status, problem: undefined }) },
    { label: scannable ? 'Scan to register' : 'Confirm in place', todo: scannable ? `Links this item to ${stop ? `Stop ${E.stopLabel(hunt, hunt.stops.indexOf(stop))}` : 'its stop'} and saves GPS` : 'Saves GPS for pack-down', done: item.gps ? `${item.code} linked · GPS ±${Math.round(item.gps.acc)} m saved` : `${item.code} confirmed`, action: scannable ? 'Scan' : 'Confirm', go: () => (scannable ? setScanning(true) : register()) },
    { label: 'Photo in place', todo: 'Used for the “find me” hint and pack-down', done: 'Photo saved', action: 'Take photo', go: () => file.current?.click() },
  ];

  const go = (d: number) => {
    setPos(Math.max(0, Math.min(items.length - 1, idx + d)));
    setMsg(null);
    setScanning(false);
  };

  return (
    <Phone banner={<div className="mode-banner" style={{ background: '#DCE8E0', color: 'var(--green-hover)' }}>SETUP MODE · {route.toUpperCase()} ROUTE</div>}>
      <div className="phone-body" style={{ paddingTop: 14, gap: 12 }}>
        <div className="col" style={{ gap: 6 }}>
          <div className="spread" style={{ fontSize: 13, fontWeight: 600 }}>
            <span>Item {idx + 1} of {items.length} on your route</span>
            <span className="muted">{stop ? `Stop ${E.stopLabel(hunt, hunt.stops.indexOf(stop))} · ${stop.name}` : 'Join'}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${items.length},minmax(0,1fr))`, gap: 4 }}>
            {items.map((it, k) => <button key={it.id} aria-label={`Item ${k + 1}: ${it.item}`} onClick={() => setPos(k)} style={{ height: 6, border: 0, padding: 0, borderRadius: 3, background: k === idx ? 'var(--brass-dark)' : it.status === 'Verified' ? 'var(--green)' : it.status === 'Problem' ? 'var(--error)' : '#E2DDD1' }} />)}
          </div>
          <select className="fld sm" aria-label="Route" value={route} onChange={(e) => { setParams({ route: e.target.value }); setPos(null); setMsg(null); }}>
            {routes.map((r) => <option key={r}>{r}</option>)}
          </select>
        </div>

        <section className="card r16" style={{ padding: 14, gap: 10 }}>
          <div className="row" style={{ gap: 6 }}><span className="tag green">{item.item}</span><span className="tag">{item.code}</span></div>
          <h1 className="display" style={{ fontSize: 22 }}>{stop?.name ?? item.item}</h1>
          {item.photo ? (
            <img src={item.photo} alt={`Photo of ${item.item} in place`} style={{ height: 130, width: '100%', objectFit: 'cover', borderRadius: 12 }} />
          ) : (
            <div role="img" aria-label="Reference photo of the spot" style={{ height: 130, borderRadius: 12, background: '#E6ECE7', border: '1px dashed #BDB6A6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, color: '#4A524D' }}>[Reference photo of the spot]</div>
          )}
          <p style={{ fontSize: 14, lineHeight: 1.45 }}>{item.spot}{stop?.backupSpot ? <span className="muted"> · Backup: {stop.backupSpot}</span> : null}</p>
          {item.problem && <div className="err">Problem: {item.problem}</div>}
        </section>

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
        <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={(e) => photo(e.target.files?.[0])} />

        <section className="col">
          {steps.map((s, i) => {
            const done = i < step;
            const current = i === step;
            return (
              <div key={i} className="row" style={{ gap: 12, background: '#fff', border: `1px solid ${current ? 'var(--green)' : 'var(--border)'}`, borderRadius: 12, padding: '10px 12px' }}>
                <span className={`dot ${done ? 'on' : ''}`} style={{ fontSize: 13 }}>{done ? '✓' : i + 1}</span>
                <span className="grow col" style={{ gap: 1 }}>
                  <span style={{ fontSize: 14, fontWeight: 600 }}>{s.label}</span>
                  <span className="small muted">{done ? s.done : s.todo}</span>
                </span>
                {(current || (done && i === 2)) && <button className="primary-sm" style={{ height: 36, padding: '0 12px', fontSize: 13 }} disabled={busy} onClick={s.go}>{done ? 'Retake' : s.action}</button>}
              </div>
            );
          })}
        </section>
        {msg && <div className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</div>}
      </div>
      <div style={{ padding: '12px 20px 20px', display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 10, flex: 'none' }}>
        <button className="btn outline" style={{ height: 50, borderRadius: 12, border: '1px solid var(--ink)', background: '#fff', fontSize: 14 }} onClick={() => { const r = prompt('What’s wrong with this spot?'); if (r) { patch({ status: 'Problem', problem: r }); go(1); } }}>Can’t place here</button>
        <button className="btn" style={{ height: 50, borderRadius: 12, background: step >= 3 ? 'var(--green)' : '#E2DDD1', color: step >= 3 ? '#fff' : '#4A524D' }} onClick={() => (idx < items.length - 1 ? go(1) : setMsg({ ok: true, text: 'Route complete. Thank you!' }))}>{idx < items.length - 1 ? 'Next item' : 'Finish route'}</button>
      </div>
    </Phone>
  );
}
