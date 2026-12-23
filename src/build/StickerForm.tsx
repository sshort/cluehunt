// Print → Stickers: pick checkpoints (narrowed by type and area) and teams, how many of each, and the
// label to start at on a part-used sheet; see the sheets, print them. Starts with one for each puzzle
// checkpoint and no team stickers. The picks are for this print only: nothing is saved in the hunt.
import { useMemo, useState } from 'react';
import { TeamBadge } from '../components/TeamBadge';
import { printTeams, stickersHtml } from '../shared/print';
import { CHECKPOINT_KINDS, checkpointKinds, checkpointStickers, J8160, labelsBefore, MAX_COPIES, nextLabel, stickerSheets, stickerTeams, teamStickers } from '../shared/stickers';
import type { Hunt, Team } from '../shared/types';
import { CheckpointPicker } from './CheckpointPicker';
import { printDocument } from './printPage';

/** How many copies: a number box that can be emptied while typing (left empty, it goes back to what it was). */
function Copies({ label, value, min, onChange }: { label: string; value: number; min: 0 | 1; onChange: (n: number) => void }) {
  const [typing, setTyping] = useState<string>();
  return (
    <input className="fld sm" type="number" inputMode="numeric" min={min} max={MAX_COPIES} aria-label={label} value={typing ?? value} style={{ width: 72, flex: 'none' }}
      onFocus={(e) => e.target.select()}
      onChange={(e) => { setTyping(e.target.value); if (e.target.value !== '') onChange(Math.max(min, Math.min(MAX_COPIES, Math.round(+e.target.value) || 0))); }}
      onBlur={() => setTyping(undefined)} />
  );
}

export function StickerForm({ hunt, teams: all, inkSaver, onInkSaver }: { hunt: Hunt; teams: Team[]; inkSaver: boolean; onInkSaver: (on: boolean) => void }) {
  const [each, setEach] = useState(1);
  const [some, setSome] = useState<Record<string, number>>({}); // checkpoints with a number of their own
  const [forTeams, setForTeams] = useState<Record<string, number>>({});
  const [row, setRow] = useState(1);
  const [col, setCol] = useState(1);
  const copies = (stopId: string) => some[stopId] ?? each;
  const rows = hunt.stops.map((stop) => ({
    stop, kinds: checkpointKinds(hunt, stop),
    extra: <Copies label={`Copies of each sticker for ${stop.name}`} min={1} value={copies(stop.id)} onChange={(n) => setSome((x) => ({ ...x, [stop.id]: n }))} />,
  }));
  const [picked, setPicked] = useState<string[]>(() => rows.filter((r) => r.kinds.includes('puzzle')).map((r) => r.stop.id));
  const teams = printTeams(all);
  const names = stickerTeams(hunt, teams);
  const plain = teamStickers(hunt, teams, forTeams);
  const list = [...plain, ...checkpointStickers(hunt, teams, picked, copies)];
  const used = labelsBefore(row, col);
  const sheets = stickerSheets(list.length, used);
  const next = nextLabel(list.length, used);
  const html = useMemo(() => stickersHtml(hunt, list, inkSaver, used), [hunt, JSON.stringify(list), inkSaver, used]);
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

  return (
    <div className="split" style={{ alignItems: 'flex-start' }}>
      <form className="side col" style={{ gap: 14, flex: '0 1 380px' }} onSubmit={(e) => { e.preventDefault(); void printDocument(html); }}>
        <section className="card col" style={{ gap: 10 }} aria-label="Team stickers">
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>Team stickers</h2>
          <span className="small muted">Just the team’s name and mark, for no checkpoint: bags, tables, badges.</span>
          {names.map((t) => {
            const name = t.also ? `${t.team} · ${t.also}` : t.team || 'Blank, to write a name on';
            return (
              <div key={t.key} className="row" style={{ gap: 10, fontSize: 14 }}>
                <TeamBadge mark={t.mark} size={22} />
                <span className="grow" style={{ fontWeight: 600, minWidth: 0, overflowWrap: 'anywhere' }}>{name}</span>
                <Copies label={`Team stickers for ${name}`} min={0} value={forTeams[t.key] ?? 0} onChange={(n) => setForTeams((x) => ({ ...x, [t.key]: n }))} />
              </div>
            );
          })}
          {names.length > 1 && (
            <div className="row" style={{ gap: 10, fontSize: 14, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
              <span className="grow">The same for every team</span>
              <Copies label="Team stickers for every team" min={0} value={names.every((t) => (forTeams[t.key] ?? 0) === (forTeams[names[0].key] ?? 0)) ? forTeams[names[0].key] ?? 0 : 0} onChange={(n) => setForTeams(Object.fromEntries(names.map((t) => [t.key, n])))} />
            </div>
          )}
        </section>
        <CheckpointPicker hunt={hunt} rows={rows} kinds={CHECKPOINT_KINDS} picked={picked} onPick={setPicked} />
        <div className="row" style={{ gap: 10, fontSize: 14 }}>
          <span className="grow">Copies of each checkpoint sticker</span>
          <Copies label="Copies of each checkpoint sticker" min={1} value={each} onChange={(n) => { setEach(n); setSome({}); }} />
        </div>
        <section className="card col" style={{ gap: 10 }} aria-label="Where to start">
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>Start at label</h2>
          <div className="row" style={{ gap: 12 }}>
            <label className="lbl" style={{ flex: 1 }}>Row<select className="fld sm" value={row} onChange={(e) => setRow(+e.target.value)}>{upTo(J8160.rows).map((n) => <option key={n} value={n}>{n}{n === 1 ? ' (top)' : ''}</option>)}</select></label>
            <label className="lbl" style={{ flex: 1 }}>Column<select className="fld sm" value={col} onChange={(e) => setCol(+e.target.value)}>{upTo(J8160.cols).map((n) => <option key={n} value={n}>{n}{n === 1 ? ' (left)' : ''}</option>)}</select></label>
          </div>
          <span className="small muted">For a part-used sheet: the labels before this one are left blank. Labels fill across, then down.</span>
        </section>
        <label className="row" style={{ gap: 8, fontSize: 14 }}><input type="checkbox" checked={inkSaver} onChange={(e) => onInkSaver(e.target.checked)} />Ink saver (black only)</label>
        <span className="small" role="status">
          {plural(list.length, 'sticker')} on {plural(sheets, 'sheet')}{plain.length > 0 && list.length > plain.length ? `: ${plain.length} team, ${list.length - plain.length} checkpoint` : ''}.
          {list.length > 0 && (next ? ` Next time, start ${sheets > 1 ? 'the last sheet ' : ''}at row ${next.row}, column ${next.col}.` : ' That fills the last sheet.')}
        </span>
        <button type="submit" className="primary-sm" style={{ height: 44 }} disabled={!list.length}>Print stickers</button>
        <span className="small muted" style={{ lineHeight: 1.45 }}>Checkpoint stickers: one per team at each checkpoint, or one per puzzle where there are puzzles. For Avery J8160 (or L7160) A4 sheets, 21 a sheet: print at 100% with Default margins. Try a plain sheet held against the stickers first.</span>
      </form>
      <section className="main card flush" aria-label="Sticker preview" style={{ overflow: 'hidden' }}>
        <iframe title="Sticker preview" srcDoc={html} style={{ width: '100%', height: 'min(80vh, 1100px)', border: 0, display: 'block', background: '#E8E4DA' }} />
      </section>
    </div>
  );
}
