// Print studio: add a file made elsewhere (a PDF or picture) to one of the packs. It prints at its
// real size with that pack, and is listed under Downloads with the hunt's other files.
import { useState } from 'react';
import type { PackKind } from '../shared/print';
import type { PrintableFile } from '../shared/types';
import { isPdf, pictureWidthMm, uploadPrintable } from './uploadPrintable';

const PACK_NAMES: Record<PackKind, string> = { player: 'Player pack', crew: 'Crew pack', organiser: 'Organiser pack' };

export function AddPrintable({ pack, onAdd }: { pack: PackKind; onAdd: (file: PrintableFile) => void }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [label, setLabel] = useState('');
  const [into, setInto] = useState<PackKind>(pack);
  const [perTeam, setPerTeam] = useState(false);
  const [widthMm, setWidthMm] = useState(100);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const reset = () => { setOpen(false); setFile(null); setLabel(''); setPerTeam(false); setError(''); setBusy(''); };
  const choose = async (f: File | undefined) => {
    setError('');
    setFile(f ?? null);
    if (!f) return;
    if (!label) setLabel(f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 80));
    if (!isPdf(f)) setWidthMm(await pictureWidthMm(f).catch(() => 100));
  };
  const add = async () => {
    if (!file || busy) return;
    setError('');
    setBusy('Reading…');
    try {
      const made = await uploadPrintable(file, { label, pack: into, perTeam, widthMm }, setBusy);
      onAdd(made);
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t add that file.');
      setBusy('');
    }
  };

  if (!open) return <button type="button" className="mini" style={{ alignSelf: 'flex-start' }} onClick={() => { setInto(pack); setOpen(true); }}>Add your own file…</button>;
  return (
    <div className="col" style={{ gap: 8, padding: 10, borderRadius: 10, background: 'var(--tint)' }} role="group" aria-label="Add your own file">
      <span className="small muted" style={{ lineHeight: 1.4 }}>A PDF or picture you made elsewhere, such as a how-to-play card. It prints at its real size with the pack you choose, and is listed under Puzzle files.</span>
      <input type="file" accept="application/pdf,.pdf,image/png,image/jpeg,image/webp" aria-label="File to add" onChange={(e) => void choose(e.target.files?.[0])} />
      <label className="col" style={{ gap: 3, fontSize: 13 }}>Name
        <input className="fld sm" value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. How to play" />
      </label>
      <label className="col" style={{ gap: 3, fontSize: 13 }}>Print it with
        <select className="fld sm" value={into} onChange={(e) => setInto(e.target.value as PackKind)}>
          {(['player', 'crew', 'organiser'] as const).map((k) => <option key={k} value={k}>{PACK_NAMES[k]}</option>)}
        </select>
      </label>
      {into === 'player' && <span className="small" style={{ color: 'var(--brass-text)', lineHeight: 1.4 }}>Players will see it: nothing with answers.</span>}
      {file && !isPdf(file) && <label className="row" style={{ gap: 8, fontSize: 13 }}>
        <span className="grow">Printed width (mm)</span>
        <input className="fld sm" type="number" min={10} max={600} value={widthMm} onChange={(e) => setWidthMm(Math.max(10, Math.min(600, Math.round(+e.target.value || 0))))} style={{ width: 80 }} />
      </label>}
      <label className="row" style={{ gap: 8, fontSize: 13 }}><input type="checkbox" checked={perTeam} onChange={(e) => setPerTeam(e.target.checked)} />A copy for each team</label>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="primary-sm" disabled={!file || !!busy} onClick={() => void add()}>{busy || 'Add'}</button>
        <button type="button" className="ghost" disabled={!!busy} onClick={reset}>Cancel</button>
      </div>
      {error && <span className="small err" role="alert">{error}</span>}
    </div>
  );
}
