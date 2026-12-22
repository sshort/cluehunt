// Print → Stickers: pick checkpoints (narrowed by type and area), see the sticker sheets, print them.
// Starts with the puzzle checkpoints picked. The picks are for this print only: nothing is saved in the hunt.
import { useMemo, useRef, useState } from 'react';
import { stopLabel } from '../shared/engine';
import { printTeams, stickersHtml } from '../shared/print';
import { CHECKPOINT_KINDS, checkpointKinds, checkpointStickers, stickerSheets, type CheckpointKind } from '../shared/stickers';
import type { Hunt, Team } from '../shared/types';

export function StickerForm({ hunt, teams: all, inkSaver, onInkSaver }: { hunt: Hunt; teams: Team[]; inkSaver: boolean; onInkSaver: (on: boolean) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const rows = hunt.stops.map((stop, i) => ({ stop, label: stopLabel(hunt, i), kinds: checkpointKinds(hunt, stop) }));
  const [picked, setPicked] = useState<string[]>(() => rows.filter((r) => r.kinds.includes('puzzle')).map((r) => r.stop.id));
  const [kind, setKind] = useState<CheckpointKind | ''>('');
  const [zone, setZone] = useState('');
  const kinds = CHECKPOINT_KINDS.map((k) => ({ ...k, n: rows.filter((r) => r.kinds.includes(k.kind)).length })).filter((k) => k.n);
  const zones = [...new Set(hunt.stops.map((s) => s.zone).filter(Boolean))];
  const kindNow = kinds.some((k) => k.kind === kind) ? kind : '';
  const zoneNow = zones.includes(zone) ? zone : '';
  const shown = rows.filter((r) => (!kindNow || r.kinds.includes(kindNow)) && (!zoneNow || r.stop.zone === zoneNow));
  const shownIds = shown.map((r) => r.stop.id);
  const chosen = rows.filter((r) => picked.includes(r.stop.id));
  const hidden = chosen.filter((r) => !shownIds.includes(r.stop.id)).length;
  const teams = printTeams(all);
  const list = checkpointStickers(hunt, teams, picked);
  const sheets = stickerSheets(list.length);
  const html = useMemo(() => stickersHtml(hunt, list, inkSaver), [hunt, JSON.stringify(list), inkSaver]);
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const print = () => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
  };

  return (
    <div className="split" style={{ alignItems: 'flex-start' }}>
      <form className="side col" style={{ gap: 14, flex: '0 1 380px' }} onSubmit={(e) => { e.preventDefault(); print(); }}>
        <section className="card col" style={{ gap: 12 }} aria-label="Checkpoints for stickers">
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>Which checkpoints</h2>
          <div className="row wrap" role="group" aria-label="Show checkpoints of type" style={{ gap: 6 }}>
            {[{ kind: '' as const, label: 'All', n: rows.length }, ...kinds].map((k) => (
              <button key={k.kind} type="button" className={`chip${kindNow === k.kind ? ' on' : ''}`} aria-pressed={kindNow === k.kind} onClick={() => setKind(k.kind)}>{k.label} ({k.n})</button>
            ))}
          </div>
          {zones.length > 1 && (
            <select className="fld sm" aria-label="Area" value={zoneNow} onChange={(e) => setZone(e.target.value)}>
              <option value="">Every area</option>
              {zones.map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
          )}
          <div className="row wrap" style={{ gap: 8 }}>
            <button type="button" className="mini" disabled={shownIds.every((id) => picked.includes(id))} onClick={() => setPicked((p) => [...new Set([...p, ...shownIds])])}>Select all shown</button>
            <button type="button" className="mini" disabled={!shownIds.some((id) => picked.includes(id))} onClick={() => setPicked((p) => p.filter((id) => !shownIds.includes(id)))}>Clear all shown</button>
          </div>
          <div className="col" style={{ gap: 2, maxHeight: 400, overflowY: 'auto' }}>
            {shown.map(({ stop, label, kinds: ks }) => (
              <label key={stop.id} className="row" style={{ gap: 10, alignItems: 'flex-start', fontSize: 14, padding: '6px 2px', cursor: 'pointer' }}>
                <input type="checkbox" checked={picked.includes(stop.id)} onChange={(e) => { const on = e.target.checked; setPicked((p) => (on ? [...p, stop.id] : p.filter((id) => id !== stop.id))); }} style={{ width: 18, height: 18, flex: 'none', accentColor: 'var(--green)' }} />
                <span className="col" style={{ gap: 1, minWidth: 0 }}>
                  <span style={{ fontWeight: 600 }}>{label} · {stop.name}</span>
                  <span className="small muted">{CHECKPOINT_KINDS.filter((k) => ks.includes(k.kind)).map((k) => k.label).join(', ')}</span>
                </span>
              </label>
            ))}
            {!shown.length && <span className="small muted">No checkpoints match.</span>}
          </div>
        </section>
        <label className="row" style={{ gap: 8, fontSize: 14 }}><input type="checkbox" checked={inkSaver} onChange={(e) => onInkSaver(e.target.checked)} />Ink saver (black only)</label>
        <span className="small" role="status">{plural(chosen.length, 'checkpoint')} selected{hidden ? ` (${hidden} not shown)` : ''}: {plural(list.length, 'sticker')} on {plural(sheets, 'sheet')}</span>
        <button type="submit" className="primary-sm" style={{ height: 44 }} disabled={!list.length}>Print stickers</button>
        <span className="small muted" style={{ lineHeight: 1.45 }}>One sticker per team at each checkpoint, or one per puzzle where there are puzzles. For Avery J8160 (or L7160) A4 sheets, 21 a sheet: print at 100% with Default margins. Try a plain sheet held against the stickers first.</span>
      </form>
      <section className="main card flush" aria-label="Sticker preview" style={{ overflow: 'hidden' }}>
        <iframe ref={frame} title="Sticker preview" srcDoc={html} style={{ width: '100%', height: 'min(80vh, 1100px)', border: 0, display: 'block', background: '#E8E4DA' }} />
      </section>
    </div>
  );
}
