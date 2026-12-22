// Print → Stickers: pick checkpoints (narrowed by type and area), see the sticker sheets, print them.
// Starts with the puzzle checkpoints picked. The picks are for this print only: nothing is saved in the hunt.
import { useMemo, useRef, useState } from 'react';
import { printTeams, stickersHtml } from '../shared/print';
import { CHECKPOINT_KINDS, checkpointKinds, checkpointStickers, stickerSheets } from '../shared/stickers';
import type { Hunt, Team } from '../shared/types';
import { CheckpointPicker } from './CheckpointPicker';

export function StickerForm({ hunt, teams: all, inkSaver, onInkSaver }: { hunt: Hunt; teams: Team[]; inkSaver: boolean; onInkSaver: (on: boolean) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const rows = hunt.stops.map((stop) => ({ stop, kinds: checkpointKinds(hunt, stop) }));
  const [picked, setPicked] = useState<string[]>(() => rows.filter((r) => r.kinds.includes('puzzle')).map((r) => r.stop.id));
  const chosen = rows.filter((r) => picked.includes(r.stop.id));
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
        <CheckpointPicker hunt={hunt} rows={rows} kinds={CHECKPOINT_KINDS} picked={picked} onPick={setPicked} />
        <label className="row" style={{ gap: 8, fontSize: 14 }}><input type="checkbox" checked={inkSaver} onChange={(e) => onInkSaver(e.target.checked)} />Ink saver (black only)</label>
        <span className="small" role="status">{plural(chosen.length, 'checkpoint')} selected: {plural(list.length, 'sticker')} on {plural(sheets, 'sheet')}</span>
        <button type="submit" className="primary-sm" style={{ height: 44 }} disabled={!list.length}>Print stickers</button>
        <span className="small muted" style={{ lineHeight: 1.45 }}>One sticker per team at each checkpoint, or one per puzzle where there are puzzles. For Avery J8160 (or L7160) A4 sheets, 21 a sheet: print at 100% with Default margins. Try a plain sheet held against the stickers first.</span>
      </form>
      <section className="main card flush" aria-label="Sticker preview" style={{ overflow: 'hidden' }}>
        <iframe ref={frame} title="Sticker preview" srcDoc={html} style={{ width: '100%', height: 'min(80vh, 1100px)', border: 0, display: 'block', background: '#E8E4DA' }} />
      </section>
    </div>
  );
}
