// Picking checkpoints to print something for (Print → Stickers and Tags): narrow them by type and
// area, then tick them. Ticks stay when the filter changes.
import { useState, type ReactNode } from 'react';
import { stopLabel } from '../shared/engine';
import type { Hunt, Stop } from '../shared/types';

export interface PickRow {
  stop: Stop;
  kinds: string[];
  note?: ReactNode; // under its name, after its kinds
  extra?: ReactNode; // beside it while it's ticked (its copies)
}

export function CheckpointPicker({ hunt, rows, kinds: all, picked, onPick }: {
  hunt: Hunt;
  rows: PickRow[];
  kinds: readonly { kind: string; label: string; filterOnly?: boolean }[];
  picked: string[];
  onPick: (ids: string[]) => void;
}) {
  const [kind, setKind] = useState('');
  const [zone, setZone] = useState('');
  const kinds = all.map((k) => ({ ...k, n: rows.filter((r) => r.kinds.includes(k.kind)).length })).filter((k) => k.n);
  const zones = [...new Set(rows.map((r) => r.stop.zone).filter(Boolean))];
  const kindNow = kinds.some((k) => k.kind === kind) ? kind : '';
  const zoneNow = zones.includes(zone) ? zone : '';
  const shown = rows.filter((r) => (!kindNow || r.kinds.includes(kindNow)) && (!zoneNow || r.stop.zone === zoneNow));
  const shownIds = shown.map((r) => r.stop.id);
  const hidden = rows.filter((r) => picked.includes(r.stop.id) && !shownIds.includes(r.stop.id)).length;
  return (
    <section className="card col" style={{ gap: 12 }} aria-label="Which checkpoints">
      <h2 style={{ fontSize: 16, fontWeight: 600 }}>Which checkpoints</h2>
      <div className="row wrap" role="group" aria-label="Show checkpoints of type" style={{ gap: 6 }}>
        {[{ kind: '', label: 'All', n: rows.length }, ...kinds].map((k) => (
          <button key={k.kind} type="button" className={`chip${kindNow === k.kind ? ' on' : ''}`} aria-pressed={kindNow === k.kind} onClick={() => setKind(k.kind)}>{k.label} ({k.n})</button>
        ))}
      </div>
      {zones.length > 1 && (
        <select className="fld sm" aria-label="Area" value={zoneNow} onChange={(e) => setZone(e.target.value)}>
          <option value="">Every area</option>
          {zones.map((z) => <option key={z} value={z}>{z}</option>)}
        </select>
      )}
      <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
        <button type="button" className="mini" disabled={shownIds.every((id) => picked.includes(id))} onClick={() => onPick([...new Set([...picked, ...shownIds])])}>Select all shown</button>
        <button type="button" className="mini" disabled={!shownIds.some((id) => picked.includes(id))} onClick={() => onPick(picked.filter((id) => !shownIds.includes(id)))}>Clear all shown</button>
        {hidden > 0 && <span className="small muted">{hidden} more ticked, not shown</span>}
      </div>
      <div className="col" style={{ gap: 2, maxHeight: 400, overflowY: 'auto' }}>
        {shown.map(({ stop, kinds: ks, note, extra }) => (
          <div key={stop.id} className="row" style={{ gap: 8 }}>
          <label className="row grow" style={{ gap: 10, alignItems: 'flex-start', fontSize: 14, padding: '6px 2px', cursor: 'pointer' }}>
            <input type="checkbox" checked={picked.includes(stop.id)} onChange={(e) => onPick(e.target.checked ? [...picked, stop.id] : picked.filter((id) => id !== stop.id))} style={{ width: 18, height: 18, flex: 'none', accentColor: 'var(--green)' }} />
            <span className="col" style={{ gap: 1, minWidth: 0 }}>
              <span style={{ fontWeight: 600 }}>{stopLabel(hunt, hunt.stops.indexOf(stop))} · {stop.name}</span>
              <span className="small muted">{all.filter((k) => !k.filterOnly && ks.includes(k.kind)).map((k) => k.label).join(', ')}{note}</span>
            </span>
          </label>
          {picked.includes(stop.id) && extra}
          </div>
        ))}
        {!shown.length && <span className="small muted">No checkpoints match.</span>}
      </div>
    </section>
  );
}
