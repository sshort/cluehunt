// On-site tech rehearsal checklist (phone). Auto checks pass by scanning;
// manual checks are ticked; GPS checks take a real reading.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Scanner } from '../components/Scanner';
import * as E from '../shared/engine';
import { measureSignal } from '../shared/offline';
import { haversineM, sampleGps } from '../shared/hotcold';
import { liveHunt, update, useDB } from '../shared/store';
import type { RehearsalCheck } from '../shared/types';
import { Phone } from '../play/PlayShell';
import { useOrgLinks } from '../play/GameRoutes';

const LOOK: Record<RehearsalCheck['status'], { mark: string; bg: string; fg: string; bd: string; nc: string }> = {
  pass: { mark: '✓', bg: '#2F6B4F', fg: '#fff', bd: '#2F6B4F', nc: '#5B6660' },
  fail: { mark: '✕', bg: '#FBF1EE', fg: '#A3402D', bd: '#A3402D', nc: '#A3402D' },
  warn: { mark: '!', bg: '#F3E6C6', fg: '#5E4210', bd: '#B5832A', nc: '#5E4210' },
  todo: { mark: '', bg: '#fff', fg: '#1F2A24', bd: '#BDB6A6', nc: '#5B6660' },
};
const CYCLE: RehearsalCheck['status'][] = ['todo', 'pass', 'fail'];

function device() {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : 'Desktop';
  const br = /CriOS|Chrome/.test(ua) ? 'Chrome' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : 'Browser';
  return `${os} · ${br}`;
}

export function Rehearsal() {
  const O = useOrgLinks();
  const db = useDB();
  const hunt = liveHunt(db);
  const [scanning, setScanning] = useState(false);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const checks = db.rehearsal;
  const passed = checks.filter((c) => c.status === 'pass').length;
  const failed = checks.filter((c) => c.status === 'fail').length;

  const set = (id: string, patch: Partial<RehearsalCheck>) => update((d) => Object.assign(d.rehearsal.find((c) => c.id === id)!, patch, { at: Date.now() }));

  const onScan = (raw: string) => {
    const c = E.normalizeCode(raw);
    const hits = checks.filter((x) => x.code && E.normalizeCode(x.code) === c);
    if (!hits.length) return setMsg(`${raw}: no check uses that code`);
    hits.forEach((h) => set(h.id, { status: 'pass', note: `Scanned ${E.fmtClock(Date.now())}` }));
    setMsg(`${hits[0].code} works ✓`);
    setScanning(false);
    setCode('');
  };

  const gpsCheck = async (c: RehearsalCheck) => {
    const stop = hunt.stops.find((s) => s.id === c.stopId)!;
    setBusy(c.id);
    try {
      const fix = await sampleGps(4000);
      const r = stop.hotCold.radiusM;
      const target = E.stopGps(stop);
      const dist = target ? Math.round(haversineM(fix, target)) : null;
      const acc = Math.round(fix.acc);
      if (acc <= r / 2) set(c.id, { status: 'pass', note: `±${acc} m${dist !== null ? ` · ${dist} m from target` : ''}` });
      else if (acc <= r) set(c.id, { status: 'warn', note: `±${acc} m, so use a wider ring` });
      else set(c.id, { status: 'fail', note: `±${acc} m: too fuzzy for a ${r} m circle` });
    } catch (e) {
      set(c.id, { status: 'fail', note: e instanceof Error ? e.message : 'No GPS' });
    } finally {
      setBusy(null);
    }
  };

  // Stand at the stop: is there signal, and how slow? No signal is fine as long as
  // players joined beforehand (links and puzzles open from the copy on the phone).
  const signalCheck = async (c: RehearsalCheck) => {
    setBusy(c.id);
    const r = await measureSignal();
    if (!r.ok) set(c.id, { status: 'warn', note: 'No signal here: works from the offline copy. Players must have joined first; keep the printed code as backup' });
    else if (r.ms! > 1500) set(c.id, { status: 'warn', note: `Weak signal (${(r.ms! / 1000).toFixed(1)} s). Pages fall back to the offline copy` });
    else set(c.id, { status: 'pass', note: `Good signal (${r.ms} ms)` });
    setBusy(null);
  };

  const addNote = () => {
    const n = prompt('Note for the dry-run report:');
    if (n) update((d) => d.rehearsalNotes.push(`${n} · Tech rehearsal, ${device()}`));
  };

  return (
    <Phone banner={<div className="mode-banner" style={{ background: 'var(--warn-bg)', color: 'var(--brass-text)' }}>TEST MODE · TECH REHEARSAL</div>}>
      <div className="phone-body" style={{ paddingTop: 16, gap: 12 }}>
        <div className="col" style={{ gap: 4 }}>
          <div className="spread"><h1 className="display" style={{ fontSize: 24 }}>Walk-through checklist</h1><Link to={O.build('playtest')} className="small">Exit</Link></div>
          <span className="muted" style={{ fontSize: 13 }}>Testing on {device()} · {E.fmtClock(Date.now())}</span>
        </div>
        <div className="col" style={{ gap: 6 }}>
          <div className="spread" style={{ fontSize: 13, fontWeight: 600 }}><span>{passed} of {checks.length} checks passed</span><span style={{ color: 'var(--error)' }}>{failed} failed</span></div>
          <div className="bar"><div style={{ width: `${(passed / checks.length) * 100}%` }} /></div>
        </div>
        {msg && <div className="ok" role="status">{msg}</div>}

        {scanning && (
          <div className="card" style={{ gap: 10, padding: 12 }}>
            <Scanner height={260} hint="Scan the item’s QR" onResult={onScan} />
            <div className="row">
              <input className="fld sm grow" placeholder="Or type its code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && onScan(code)} />
              <button className="primary-sm" style={{ height: 42 }} onClick={() => onScan(code)} disabled={!code}>Check</button>
              <button className="mini" style={{ height: 42 }} onClick={() => setScanning(false)}>Close</button>
            </div>
          </div>
        )}

        <div className="col" style={{ gap: 10 }}>
          {hunt.stops.map((s, i) => {
            const items = checks.filter((c) => c.stopId === s.id);
            if (!items.length) return null;
            return (
              <section key={s.id} className="card" style={{ padding: '10px 12px', gap: 2 }}>
                <h2 style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>Stop {E.stopLabel(hunt, i)} · {s.name}</h2>
                {items.map((it) => {
                  const l = LOOK[it.status];
                  const isGps = it.id.endsWith('_gps');
                  const isSignal = it.id.endsWith('_signal');
                  const onClick = isSignal ? () => signalCheck(it) : isGps ? () => gpsCheck(it) : it.how === 'tick' ? () => set(it.id, { status: CYCLE[(CYCLE.indexOf(it.status) + 1) % CYCLE.length], note: undefined }) : () => setScanning(true);
                  return (
                    <button key={it.id} onClick={onClick} disabled={busy === it.id} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 40, border: 0, background: 'transparent', padding: '2px 0', textAlign: 'left' }}>
                      <span style={{ flex: 'none', width: 22, height: 22, borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 600, background: l.bg, color: l.fg, border: `1.5px solid ${l.bd}` }}>{l.mark}</span>
                      <span className="grow col" style={{ gap: 1 }}>
                        <span style={{ fontSize: 13 }}>{it.label}</span>
                        {it.note && <span className="small" style={{ color: l.nc }}>{it.note}</span>}
                      </span>
                      <span style={{ fontSize: 11 }} className="muted">{busy === it.id ? 'Reading…' : isGps || isSignal ? 'Tap to measure' : it.how === 'auto' ? 'Scan' : 'Tap to tick'}</span>
                    </button>
                  );
                })}
              </section>
            );
          })}
        </div>
      </div>
      <div style={{ padding: '12px 20px 20px', display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 10, flex: 'none' }}>
        <button className="btn outline" style={{ height: 50, borderRadius: 12, border: '1px solid var(--ink)', background: '#fff' }} onClick={addNote}>Add a note</button>
        <button className="btn" style={{ height: 50, borderRadius: 12 }} onClick={() => { setMsg(''); setScanning(true); }}>Scan next item</button>
      </div>
    </Phone>
  );
}
