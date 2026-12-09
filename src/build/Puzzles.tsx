// Builder → Puzzles: physical mini-games the app makes the files for. First kind: a letter grid and
// mask. Each Builder team gets its own variant (layout, and its own answer if it has one); the puzzle
// writes the answers into its checkpoint (syncPuzzleAnswers), and its files appear on Print → Downloads.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { TeamBadge } from '../components/TeamBadge';
import * as E from '../shared/engine';
import { gridGeometry, gridLayout, gridSvg, windowInset, maskSvg, PUZZLE_LIMITS, puzzleProblem, puzzleVariants, puzzleWord, svgDataUrl, syncPuzzleAnswers, type GridMaskPuzzle, type PuzzleVariant } from '../shared/puzzles';
import { saveDraft, uid, useDB } from '../shared/store';
import type { Hunt } from '../shared/types';
import { useOrgLinks } from '../play/GameRoutes';

function useDraftPuzzles() {
  const db = useDB();
  const hunt = db.draft;
  const set = (fn: (h: Hunt) => void) => {
    const next = structuredClone(hunt);
    fn(next);
    saveDraft(syncPuzzleAnswers(next));
  };
  return { hunt, set };
}

const newSeed = () => Math.random().toString(36).slice(2, 10);

export function PuzzlesSection() {
  const { hunt, set } = useDraftPuzzles();
  const puzzles = hunt.puzzles ?? [];
  const [open, setOpen] = useState(puzzles[0]?.id ?? '');
  const add = () => {
    const id = uid('pz');
    set((h) => {
      h.puzzles ??= [];
      h.puzzles.push({ id, kind: 'gridMask', name: 'Letter grid', stopId: '', rows: 6, cols: 6, sizeMm: 100, answer: '', seed: newSeed() });
    });
    setOpen(id);
  };
  return (
    <div className="col" style={{ padding: '24px 28px', maxWidth: 1100, margin: '0 auto', gap: 16 }}>
      <h1 className="display">Puzzles to make</h1>
      <p className="muted" style={{ lineHeight: 1.5 }}>Physical mini-games: the app makes the print and cut files (for a Cricut, or a craft knife). Each Builder team gets its own variant, with its own answer if you like, so tables can’t copy each other. The puzzle sets its checkpoint’s answers, and its files appear on <b>Print → Downloads</b>, packed by team.</p>
      {puzzles.map((p) => <PuzzleCard key={p.id} p={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? '' : p.id)} />)}
      <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
        <button className="ghost" onClick={add}>+ Letter grid &amp; mask</button>
        <span className="small muted">A grid of letters and a card mask: laid over the grid, the mask’s windows spell the answer. Jigsaws are next.</span>
      </div>
      {!puzzles.length && <span className="small muted">No puzzles yet.</span>}
    </div>
  );
}

function PuzzleCard({ p, open, onToggle }: { p: GridMaskPuzzle; open: boolean; onToggle: () => void }) {
  const { hunt, set } = useDraftPuzzles();
  const O = useOrgLinks();
  const edit = (fn: (x: GridMaskPuzzle) => void) => set((h) => { const x = h.puzzles?.find((y) => y.id === p.id); if (x) fn(x); });
  const variants = puzzleVariants(p, hunt);
  const [shown, setShown] = useState('');
  const variant = variants.find((v) => v.key === shown) ?? variants[0];
  const problem = puzzleProblem(p, hunt);
  const stopIndex = hunt.stops.findIndex((s) => s.id === p.stopId);
  const sizes = Array.from({ length: PUZZLE_LIMITS.maxCells - PUZZLE_LIMITS.minCells + 1 }, (_, i) => i + PUZZLE_LIMITS.minCells);
  const sets = hunt.clueSets ?? [];
  return (
    <section className="card r16 col" style={{ gap: 14, padding: 20 }}>
      <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
        <b style={{ fontSize: 16 }}>{p.name || 'Letter grid'}</b>
        <span className="small muted">Letter grid &amp; mask · {p.rows} × {p.cols} · {p.sizeMm} mm · {stopIndex >= 0 ? `checkpoint ${E.stopLabel(hunt, stopIndex)}. ${hunt.stops[stopIndex].name}` : 'no checkpoint yet'} · {variants.length} variant{variants.length === 1 ? '' : 's'}</span>
        {problem && !open && <span className="small" style={{ color: 'var(--brass-text)' }}>⚠ needs attention</span>}
        <span className="grow" />
        <button className="mini" aria-expanded={open} onClick={onToggle}>{open ? 'Close' : 'Edit'}</button>
        <button className="mini" style={{ color: 'var(--error)' }} onClick={() => confirm(`Remove ${p.name}? Its checkpoint keeps the answers it set.`) && set((h) => { h.puzzles = h.puzzles?.filter((x) => x.id !== p.id); if (!h.puzzles?.length) delete h.puzzles; })}>Remove</button>
      </div>
      {open && <>
        <div className="row wrap" style={{ gap: '12px 20px' }}>
          <label className="lbl" style={{ flex: '1 1 200px' }}>Name<input className="fld sm" value={p.name} onChange={(e) => edit((x) => { x.name = e.target.value; })} /></label>
          <label className="lbl" style={{ flex: '1 1 260px' }}>Played at
            <select className="fld sm" value={p.stopId} onChange={(e) => edit((x) => { x.stopId = e.target.value; })}>
              <option value="">Pick a checkpoint…</option>
              {hunt.stops.map((s, i) => <option key={s.id} value={s.id}>{E.stopLabel(hunt, i)}. {s.name}</option>)}
            </select>
          </label>
          <label className="lbl" style={{ flex: '0 1 100px' }}>Rows<select className="fld sm" value={p.rows} onChange={(e) => edit((x) => { x.rows = +e.target.value; })}>{sizes.map((v) => <option key={v}>{v}</option>)}</select></label>
          <label className="lbl" style={{ flex: '0 1 100px' }}>Columns<select className="fld sm" value={p.cols} onChange={(e) => edit((x) => { x.cols = +e.target.value; })}>{sizes.map((v) => <option key={v}>{v}</option>)}</select></label>
          <label className="lbl" style={{ flex: '0 1 120px' }}>Size (mm)<input className="fld sm" type="number" min={PUZZLE_LIMITS.minMm} max={PUZZLE_LIMITS.maxMm} value={p.sizeMm} onChange={(e) => edit((x) => { x.sizeMm = Math.round(Math.min(PUZZLE_LIMITS.maxMm, Math.max(PUZZLE_LIMITS.minMm, +e.target.value || 100))); })} /></label>
        </div>

        <div className="col" style={{ gap: 8 }}>
          <label className="lbl" style={{ maxWidth: 360 }}>Answer{sets.length ? ' (default)' : ''}
            <input className="fld sm" value={p.answer} placeholder="e.g. TINSEL" onChange={(e) => edit((x) => { x.answer = e.target.value; })} style={{ textTransform: 'uppercase', letterSpacing: '.08em' }} />
          </label>
          {sets.length > 0 && <div className="scroll-x"><table>
            <thead><tr><th>Builder team</th><th>Its answer</th><th>Windows</th></tr></thead>
            <tbody>{sets.map((t) => {
              const v = variants.find((x) => x.key === t.id);
              return <tr key={t.id}>
                <td><span className="row" style={{ gap: 8 }}><TeamBadge mark={t} size={22} />{t.name}</span></td>
                <td><input className="fld sm" aria-label={`Answer for ${t.name}`} value={p.teamAnswers?.[t.id] ?? ''} placeholder={`Same as the default${puzzleWord(p.answer) ? ` (${puzzleWord(p.answer)})` : ''}`} style={{ textTransform: 'uppercase', letterSpacing: '.08em' }}
                  onChange={(e) => edit((x) => { x.teamAnswers = { ...x.teamAnswers, [t.id]: e.target.value }; if (!e.target.value.trim()) delete x.teamAnswers[t.id]; if (!Object.keys(x.teamAnswers).length) delete x.teamAnswers; })} /></td>
                <td className="small muted">{v?.answer.length ?? 0} letters</td>
              </tr>;
            })}</tbody>
          </table></div>}
          <span className="small muted">Letters only; spaces and punctuation are dropped. Players type what the windows show{stopIndex >= 0 ? <>: it becomes the answer on <Link to={O.build()}>checkpoint {E.stopLabel(hunt, stopIndex)}</Link>{sets.length ? ' and each team’s version of it' : ''}</> : ''}. Each variant hides its answer in different cells; another team’s mask shows nonsense.</span>
        </div>

        {problem && <div className="note small" role="status"><span><b>Not ready:</b> {problem.replace(/^[^:]+: /, '')}</span></div>}

        {variant && variant.answer && !problem && <Preview p={p} v={variant} variants={variants} onShow={setShown} onShuffle={() => edit((x) => { x.seed = newSeed(); })} />}

        <details className="small">
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>How to make it</summary>
          <ol style={{ lineHeight: 1.6, margin: '8px 0 0', paddingLeft: 20 }}>
            <li>Print each <b>grid</b> at 100% (no “fit to page”) on white matte card, 160–220 gsm. Check it measures {p.sizeMm} mm.</li>
            <li>Upload each <b>mask</b> SVG to Cricut Design Space; keep its size at {p.sizeMm} × {p.sizeMm} mm. Every red shape is a cut. Hide or delete the grey label before cutting.</li>
            <li>Cut the masks from dark, opaque card (about 216 gsm) so the other letters stay hidden. Test one first.</li>
            <li>Punch the grid’s circle (top left): players line up the mask’s hole with it.</li>
            <li>Give each table its team’s grid and mask (they’re named on the files). Print → Downloads packs them by team.</li>
          </ol>
        </details>
      </>}
    </section>
  );
}

/** The chosen variant's grid and mask, and the two together as players will see them. */
function Preview({ p, v, variants, onShow, onShuffle }: { p: GridMaskPuzzle; v: PuzzleVariant; variants: PuzzleVariant[]; onShow: (key: string) => void; onShuffle: () => void }) {
  const grid = svgDataUrl(gridSvg(p, v));
  const mask = svgDataUrl(maskSvg(p, v));
  const { windows } = gridLayout(p, v);
  const box = { width: 200, height: 200, border: '1px solid var(--border)', borderRadius: 8, background: '#fff' } as const;
  const file = (url: string, kind: string) => <a href={url} download={`${p.name}-${v.name}-${kind}.svg`.toLowerCase().replace(/[^a-z0-9.]+/g, '-')} className="small">Download {kind} SVG</a>;
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="row wrap" style={{ gap: 6, alignItems: 'center' }}>
        <span className="small" style={{ fontWeight: 600 }}>Preview</span>
        {variants.map((x) => <button key={x.key} type="button" className="mini" aria-pressed={x.key === v.key} onClick={() => onShow(x.key)}>{x.team && <TeamBadge mark={x.team} size={16} />} {x.name}</button>)}
        <span className="grow" />
        <button type="button" className="mini" onClick={() => confirm('Shuffle every variant’s layout? Grids and masks you’ve already made won’t match the new files.') && onShuffle()}>Shuffle layouts</button>
      </div>
      <div className="row wrap" style={{ gap: 16, alignItems: 'flex-start' }}>
        <figure className="col" style={{ gap: 4, margin: 0 }}><img src={grid} alt={`${v.name}’s grid`} style={box} /><figcaption className="small muted">Grid (print) · {file(grid, 'grid')}</figcaption></figure>
        <figure className="col" style={{ gap: 4, margin: 0 }}><img src={mask} alt={`${v.name}’s mask`} style={box} /><figcaption className="small muted">Mask (cut) · {file(mask, 'mask')}</figcaption></figure>
        <figure className="col" style={{ gap: 4, margin: 0 }}>
          <div style={{ ...box, position: 'relative', overflow: 'hidden' }}>
            <img src={grid} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
            <svg viewBox={`0 0 ${p.sizeMm} ${p.sizeMm}`} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} aria-hidden>
              <defs><mask id={`m-${p.id}-${v.key}`}><rect width={p.sizeMm} height={p.sizeMm} fill="#fff" />{(() => {
                const { cell, left, top } = gridGeometry(p);
                const inset = windowInset(cell);
                return windows.map(([r, c]) => <rect key={`${r}-${c}`} x={left + c * cell + inset} y={top + r * cell + inset} width={cell - inset * 2} height={cell - inset * 2} fill="#000" />);
              })()}</mask></defs>
              <rect width={p.sizeMm} height={p.sizeMm} fill="#2b2b2b" opacity="0.92" mask={`url(#m-${p.id}-${v.key})`} />
            </svg>
          </div>
          <figcaption className="small muted">Together: the windows read <b style={{ letterSpacing: '.08em', color: 'var(--ink)' }}>{v.answer}</b></figcaption>
        </figure>
      </div>
    </div>
  );
}
