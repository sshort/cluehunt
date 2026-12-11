// Builder → Puzzles: physical mini-games the app makes the files for: a letter grid and mask, a
// jigsaw, a cipher wheel, a QR tangram, a scytale and a torch-shadow sliceform. A puzzle is only a
// design: its checkpoint says who plays it, each team's answer and what its team card says (the
// Version tabs), and each team that plays it gets its own variant. Its files appear on Print →
// Downloads, packed by team.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { TeamBadge } from '../components/TeamBadge';
import * as E from '../shared/engine';
import { fitsPrintThenCut, JIGSAW_LIMITS, jigsawCutSvg, jigsawPrintSvg, PRINT_THEN_CUT_MM, type JigsawPuzzle } from '../shared/puzzleJigsaw';
import { gridGeometry, gridKits, gridSvg, maskReads, maskReadsTurned, maskTurns, teamCardSvg, maskSvg, PUZZLE_LIMITS, puzzleFiles, choosePuzzleFor, checkpointCard, hasPuzzleTeams, liftPuzzleTeams, placePuzzle, puzzleFor, puzzleHasTeamCard, puzzlesAt, puzzlePlaced, puzzleAnswerOptional, puzzleProblem, puzzleVariants, puzzleWord, svgDataUrl, tidyPuzzleChoices, windowInset, type GridMaskPuzzle, type MadePuzzle, type PuzzleVariant } from '../shared/puzzles';
import { SCYTALE_LIMITS, SCYTALE_OBJECTS, scytaleGeometry, scytaleLetters, scytalePieces, scytalePrintSvg, scytaleRead, scytaleSheetCount, type ScytalePuzzle } from '../shared/puzzleScytale';
import { SLICEFORM_LIMITS, SLICEFORM_TORCH_MM, sliceformGeometry, sliceformLayout, sliceformMaxLetters, sliceformRead, sliceformShadow, sliceformShadowSvg, sliceformSheetCount, sliceformSheetPreviewSvg, type SliceformPuzzle } from '../shared/puzzleSliceform';
import { TANGRAM_LIMITS, tangramCutSvg, tangramPrintSvg, type TangramPuzzle } from '../shared/puzzleTangram';
import { PARCEL_LIMITS, PARCEL_SYMBOLS, parcelDecoys, parcelLettersSvg, parcelRead, parcelSymbol, parcelSymbolsSvg, parcelWrapperSvg, type ParcelPuzzle } from '../shared/puzzleParcel';
import { WHEEL_LIMITS, wheelCardSvg, wheelCutSvg, wheelDecode, wheelGeometry, wheelLayout, wheelPrintSvg, type CipherWheelPuzzle } from '../shared/puzzleWheel';
import { getDB, saveDraft, uid, useDB } from '../shared/store';
import { needsReprint, usePuzzleDifferences } from './workshopDiff';
import { partAdvice, PUZZLE_PARTS } from '../shared/printMaterials';
import type { PuzzleMaterial } from '../shared/puzzleKit';
import type { WorkshopPuzzle } from '../shared/api';
import { addToWorkshop, useWorkshop } from '../workshop/workshopStore';
import type { ClueSet, Hunt, Stop } from '../shared/types';
import { useOrgLinks } from '../play/GameRoutes';
import { PictureField } from './PictureField';

function useDraftPuzzles() {
  const db = useDB();
  const hunt = useLiftedDraft(db.draft);
  const set = (fn: (h: Hunt) => void) => {
    const next = liftPuzzleTeams(structuredClone(hunt));
    fn(next);
    tidyPuzzleChoices(next);
    saveDraft(next);
  };
  return { hunt, set };
}

const newSeed = () => Math.random().toString(36).slice(2, 10);

/**
 * Uploaded pictures (/api/media/…) as data URLs. A picture inside an SVG shown in <img> or saved as
 * a file can't load anything from the server, so a jigsaw's print file has to carry its picture.
 */
export function usePictureData(urls: (string | undefined)[]): Record<string, string> {
  const [data, setData] = useState<Record<string, string>>({});
  const wanted = [...new Set(urls.filter((u): u is string => !!u && u.startsWith('/api/media/')))].sort().join('|');
  useEffect(() => {
    let stop = false;
    for (const url of wanted ? wanted.split('|') : []) {
      if (data[url]) continue;
      fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject())).then((blob) => new Promise<string>((ok) => {
        const fr = new FileReader();
        fr.onload = () => ok(String(fr.result));
        fr.readAsDataURL(blob);
      })).then((d) => { if (!stop) setData((x) => ({ ...x, [url]: d })); }).catch(() => {});
    }
    return () => { stop = true; };
  }, [wanted]);
  return data;
}

export const KINDS: { kind: MadePuzzle['kind']; label: string; blurb: string; make: (id: string) => MadePuzzle }[] = [
  { kind: 'gridMask', label: 'Letter grid & mask', blurb: 'A grid of letters and a card mask: laid over the grid, the mask’s windows spell the answer.', make: (id) => ({ id, kind: 'gridMask', name: 'Letter grid', stopId: '', rows: 6, cols: 6, sizeMm: 100, answer: '', seed: newSeed() }) },
  { kind: 'jigsaw', label: 'Jigsaw', blurb: 'Your picture with the answer printed across it, and a cut file of tab-and-blank pieces. Each team’s pieces are a different shape.', make: (id) => ({ id, kind: 'jigsaw', name: 'Jigsaw', stopId: '', rows: 4, cols: 5, widthMm: 160, heightMm: 120, answer: '', answerOnPicture: true, guideLines: false, seed: newSeed() }) },
  { kind: 'tangram', label: 'QR tangram', blurb: 'The seven tangram pieces cut from a square printed with the answer as a QR code (or a picture). Put the square back together and scan it in the app.', make: (id) => ({ id, kind: 'tangram', name: 'QR tangram', stopId: '', face: 'qr', sizeMm: 120, answer: '', answerOnPicture: true, guideLines: false, seed: newSeed() }) },
  { kind: 'scytale', label: 'Scytale (wrap strip)', blurb: 'A strip of jumbled letters that only reads when wound round the right thing: a pencil, a can, a drainpipe at the checkpoint. You give its diameter.', make: (id) => ({ id, kind: 'scytale', name: 'Scytale', stopId: '', diameterMm: 8, object: 'a pencil', answer: '', seed: newSeed() }) },
  { kind: 'sliceform', label: 'Sliceform (torch shadow)', blurb: 'Slotted card strips that build a dome. Each strip is just random holes; built the right way round, a torch shone through it lights up the answer in its shadow.', make: (id) => ({ id, kind: 'sliceform', name: 'Sliceform', stopId: '', widthMm: 160, strips: 6, cardMm: 0.4, answer: '', seed: newSeed() }) },
  { kind: 'parcel', label: 'Folded parcel', blurb: 'A card wrapper with windows and a two-sided insert card per team. Teams line their symbol up with a tick, fold the wrapper round the card and turn it over: the windows spell the answer. Other symbols spell decoy words.', make: (id) => ({ id, kind: 'parcel', name: 'Folded parcel', stopId: '', answer: '', seed: newSeed() }) },
  { kind: 'cipherWheel', label: 'Cipher wheel', blurb: 'Two card discs joined with a paper fastener, and a coded message card: set the key, decode the answer. Each team’s wheel is scrambled differently.', make: (id) => ({ id, kind: 'cipherWheel', name: 'Cipher wheel', stopId: '', sizeMm: 140, answer: '', seed: newSeed() }) },
];
/** A puzzle whose preview is its picture, which draws with or without an answer (a missing one just isn't printed). */
const pictureOnly = (p: MadePuzzle) => p.kind === 'jigsaw' || (p.kind === 'tangram' && p.face === 'picture');
/** "Carol grid · Letter grid & mask", or just the name when it already says what it is. */
const nameAndKind = (p: MadePuzzle) => (kindLabel(p).toLowerCase().startsWith(p.name.trim().toLowerCase()) ? kindLabel(p) : `${p.name} · ${kindLabel(p)}`);
export const kindLabel = (p: MadePuzzle) => KINDS.find((k) => k.kind === p.kind)!.label;

export function PuzzlesSection() {
  const { hunt, set } = useDraftPuzzles();
  const puzzles = hunt.puzzles ?? [];
  const [params] = useSearchParams();
  // ?open=<id> (from a file on Print → Downloads) opens that puzzle.
  const [open, setOpen] = useState(() => puzzles.find((p) => p.id === params.get('open'))?.id ?? puzzles[0]?.id ?? '');
  const [picking, setPicking] = useState(false);
  const add = (make: (id: string) => MadePuzzle) => {
    const id = uid('pz');
    set((h) => { (h.puzzles ??= []).push(make(id)); });
    setOpen(id);
  };
  return (
    <div className="col" style={{ padding: '24px 28px', maxWidth: 1100, margin: '0 auto', gap: 16 }}>
      <div className="row wrap" style={{ gap: 12, alignItems: 'center' }}>
        <h1 className="display">Puzzles to make</h1>
        <span className="grow" />
        <button className="ghost" onClick={() => setPicking((x) => !x)}>+ From the Workshop</button>
        <Link to="/workshop" className="mini">Open the Workshop</Link>
      </div>
      {picking && <WorkshopPicker onClose={() => setPicking(false)} onPick={(w) => { const copy = fromWorkshop(w); set((h) => { (h.puzzles ??= []).push(copy); }); setOpen(copy.id); setPicking(false); }} />}
      <p className="muted" style={{ lineHeight: 1.5 }}>Physical mini-games: the app makes the print and cut files (for a Cricut, or a craft knife). A puzzle here is only its design. Its checkpoint says who plays it, each team’s answer and what goes on its team card (each Builder team’s <b>Version</b> tab), and every team that plays it gets its own variant, so tables can’t copy each other. Its files appear on <b>Print → Downloads</b>, packed by team. A puzzle can wait here without a checkpoint; to make and test puzzles before any hunt, and reuse them, use the <Link to="/workshop">Workshop</Link>.</p>
      {puzzles.map((p) => <HuntPuzzleCard key={p.id} p={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? '' : p.id)} />)}
      {!puzzles.length && <span className="small muted">No puzzles yet.</span>}
      <div className="puzzle-kinds">
        {KINDS.map((k) => (
          <div key={k.kind} className="card r12 col" style={{ gap: 8, padding: 14 }}>
            <button className="ghost" onClick={() => add(k.make)}>+ {k.label}</button>
            <span className="small muted" style={{ lineHeight: 1.45 }}>{k.blurb}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export type EditFn<P> = (fn: (x: P) => void) => void;

/** The card or paper for each part of a puzzle: blank keeps our suggestion, shown on Downloads and its files. */
function MaterialSettings({ p, edit }: { p: MadePuzzle; edit: EditFn<MadePuzzle> }) {
  return (
    <div className="col" style={{ gap: 8 }}>
      <span className="small" style={{ fontWeight: 600 }}>Card or paper</span>
      {PUZZLE_PARTS[p.kind].map((part) => <MaterialRow key={part.key} p={p} part={part} edit={edit} />)}
      <span className="small muted">Leave blank to use the suggestion. Give a weight in gsm or a thickness in mm{p.kind === 'sliceform' ? ' (its slots follow the card thickness above)' : ''}, and what it is. It shows under Recommended materials on Print → Downloads and on the puzzle’s files.</span>
    </div>
  );
}

function MaterialRow({ p, part, edit }: { p: MadePuzzle; part: (typeof PUZZLE_PARTS)[MadePuzzle['kind']][number]; edit: EditFn<MadePuzzle> }) {
  const m = p.materials?.[part.key] ?? {};
  // A sliceform's thickness is its card thickness setting, which cuts the slots: here, only a weight.
  const thicknessHere = p.kind !== 'sliceform';
  const [unit, setUnit] = useState<'gsm' | 'mm'>(thicknessHere && m.mm && !m.gsm ? 'mm' : 'gsm');
  const set = (fn: (x: PuzzleMaterial) => void) => edit((x) => {
    const next: PuzzleMaterial = { ...(x.materials?.[part.key] ?? {}) };
    fn(next);
    const all = { ...(x.materials ?? {}), [part.key]: next };
    if (!next.gsm && !next.mm && !next.note?.trim()) delete all[part.key];
    if (Object.keys(all).length) x.materials = all; else delete x.materials;
  });
  const amount = unit === 'mm' ? m.mm : m.gsm;
  return (
    <div className="row wrap" style={{ gap: '6px 10px', alignItems: 'center' }}>
      <span className="small" style={{ flex: '0 0 190px' }}>{part.item}</span>
      <input className="fld sm" type="number" aria-label={`${part.item}: ${unit === 'mm' ? 'thickness in mm' : 'weight in gsm'}`} style={{ width: 90 }}
        min={unit === 'mm' ? 0.05 : 40} max={unit === 'mm' ? 10 : 2000} step={unit === 'mm' ? 0.05 : 1} value={amount ?? ''} placeholder={unit === 'mm' ? '0.3' : '250'}
        onChange={(e) => set((x) => {
          const v = parseFloat(e.target.value);
          delete x.gsm; delete x.mm;
          if (v > 0) { if (unit === 'mm') x.mm = Math.round(v * 100) / 100; else x.gsm = Math.round(v); }
        })} />
      {thicknessHere
        ? <select className="fld sm" aria-label={`${part.item}: unit`} style={{ width: 'auto' }} value={unit} onChange={(e) => {
            const u = e.target.value as 'gsm' | 'mm';
            setUnit(u);
            set((x) => { delete x.gsm; delete x.mm; });
          }}>
            <option value="gsm">gsm</option>
            <option value="mm">mm thick</option>
          </select>
        : <span className="small">gsm</span>}
      <input className="fld sm" style={{ flex: '1 1 220px' }} aria-label={`${part.item}: what it is`} value={m.note ?? ''} placeholder={partAdvice({ ...p, materials: undefined } as MadePuzzle, part)}
        title={partAdvice({ ...p, materials: undefined } as MadePuzzle, part)} onChange={(e) => set((x) => { if (e.target.value) x.note = e.target.value; else delete x.note; })} />
    </div>
  );
}
const clampMm = (v: string, lo: number, hi: number, d: number) => Math.round(Math.min(hi, Math.max(lo, +v || d)));

/**
 * Puzzles not at a checkpoint aren't played, so the hunt doesn't keep them: each goes to the Workshop
 * (a copy saved there) and out of the hunt. Spare puzzles live in the Workshop, for any hunt.
 */
export async function moveToWorkshop(ids: string[]): Promise<string[]> {
  const failed: string[] = [];
  const moved = new Set<string>();
  for (const id of ids) {
    const p = getDB().draft.puzzles?.find((x) => x.id === id);
    if (!p) continue;
    try {
      await addToWorkshop(p);
      moved.add(id);
    } catch (e) {
      failed.push(`${p.name}: ${e instanceof Error ? e.message : 'couldn’t save it to the Workshop.'}`);
    }
  }
  // The draft as it is now: saving to the Workshop takes a moment.
  const next = structuredClone(getDB().draft);
  next.puzzles = next.puzzles?.filter((x) => !moved.has(x.id));
  if (!next.puzzles?.length) delete next.puzzles;
  if (moved.size) saveDraft(next);
  return failed;
}

/** A puzzle in this hunt: the card, editing the draft. */
function HuntPuzzleCard({ p, open, onToggle }: { p: MadePuzzle; open: boolean; onToggle: () => void }) {
  const { hunt, set } = useDraftPuzzles();
  const edit: EditFn<MadePuzzle> = (fn) => set((h) => { const x = h.puzzles?.find((y) => y.id === p.id); if (x) fn(x); });
  const remove = () => confirm(`Remove ${p.name} from this hunt? Its checkpoint keeps its answers.${p.libraryId ? ' The Workshop keeps its copy.' : ''}`) && set((h) => { h.puzzles = h.puzzles?.filter((x) => x.id !== p.id); if (!h.puzzles?.length) delete h.puzzles; });
  const place = (stopId: string) => set((h) => { const x = h.puzzles?.find((y) => y.id === p.id); if (x) placePuzzle(h, x, stopId); });
  const placed = hunt.stops.some((s) => s.id === p.stopId);
  const move = <button className="mini" title="Not at a checkpoint, it isn’t played: keep it in your Workshop and take it out of this hunt" onClick={() => void moveToWorkshop([p.id]).then((failed) => { if (failed.length) alert(failed.join(' ')); })}>Move to the Workshop</button>;
  return <PuzzleCard p={p} hunt={hunt} edit={edit} onPlace={place} onRemove={remove} open={open} onToggle={onToggle} actions={placed ? <WorkshopLink p={p} edit={edit} /> : move} />;
}

/** A hunt's copy of a Workshop puzzle, made from the Workshop's: a new id, its checkpoint, a note of the version. */
export function fromWorkshop(item: WorkshopPuzzle, stopId = ''): MadePuzzle {
  return { ...structuredClone(item.puzzle), id: uid('pz'), stopId, libraryId: item.id, libraryAt: item.updatedAt };
}

/** A hunt puzzle's tie to the Workshop: save it there, or (a copy) update it from there when the Workshop's changed. */
function WorkshopLink({ p, edit }: { p: MadePuzzle; edit: EditFn<MadePuzzle> }) {
  const { puzzles } = useWorkshop();
  const [busy, setBusy] = useState(false);
  const item = p.libraryId ? puzzles?.find((x) => x.id === p.libraryId) : undefined;
  const diffs = usePuzzleDifferences(p, item?.puzzle);
  if (p.libraryId) {
    if (!item) return <span className="small muted" title="A copy of a Workshop puzzle">From the Workshop</span>;
    if (!diffs) return <span className="small muted">Comparing with the Workshop…</span>;
    const list = diffs.join(', ');
    if (!diffs.length) return <span className="small muted" title="Every setting and the picture match the Workshop’s">From the Workshop · the same</span>;
    // Changed in the Workshop since it was copied: offer it, saying what it changes.
    if (item.updatedAt > (p.libraryAt ?? '')) return (
      <button className="mini" title={`Changed in the Workshop${item.mine ? '' : ` by ${item.ownerName}`} since you added it. Different: ${list}`}
        onClick={() => confirm([
          `Update ${p.name} from the Workshop?`,
          `Different from the Workshop’s: ${list}. These become the Workshop’s, including any you changed in this hunt.`,
          needsReprint(diffs) ? 'Anything already printed or cut won’t match: print it again.' : 'Nothing printed changes.',
          diffs.includes('picture') ? 'Its picture changes: a Sight reference photo made from the old one is listed on Builder → Issues, to update.' : '',
          'It stays at its checkpoint, which keeps every team’s answer.',
        ].filter(Boolean).join('\n\n'))
          && edit((x) => { const { stopId, id } = x; delete x.materials; Object.assign(x, structuredClone(item.puzzle), { id, stopId, libraryId: item.id, libraryAt: item.updatedAt }); })}>
        Update from the Workshop: {list}
      </button>
    );
    return <span className="small muted" title="The Workshop’s hasn’t changed since you added it; these were changed in this hunt">From the Workshop · changed here: {list}</span>;
  }
  return (
    <button className="mini" disabled={busy} title="Keep a copy in your Workshop, to use in other hunts" onClick={async () => {
      setBusy(true);
      try {
        const saved = await addToWorkshop(p);
        edit((x) => { x.libraryId = saved.id; x.libraryAt = saved.updatedAt; });
      } catch (e) {
        alert(e instanceof Error ? e.message : 'Couldn’t save it to the Workshop.');
      } finally {
        setBusy(false);
      }
    }}>{busy ? 'Saving…' : 'Save to the Workshop'}</button>
  );
}

/** Pick a puzzle from the Workshop (yours first, then those shared with you). */
export function WorkshopPicker({ onPick, onClose }: { onPick: (item: WorkshopPuzzle) => void; onClose: () => void }) {
  const { puzzles, error } = useWorkshop();
  return (
    <div className="card r12 col" style={{ gap: 8, padding: 14 }}>
      <div className="row" style={{ gap: 8 }}>
        <b className="small">From the Workshop</b>
        <span className="small muted">A copy goes into this hunt: changing it here doesn’t change the Workshop’s.</span>
        <span className="grow" />
        <Link to="/workshop" className="mini">Open the Workshop</Link>
        <button className="mini" onClick={onClose}>Close</button>
      </div>
      {error && <span className="err small">{error}</span>}
      {puzzles === null ? <span className="small muted">Loading…</span>
        : !puzzles.length ? <span className="small muted">Nothing in the Workshop yet. Make puzzles there, or use <i>Save to the Workshop</i> on a hunt’s puzzle.</span>
        : <div className="col" style={{ gap: 4 }}>{puzzles.map((w) => (
          <div key={w.id} className="row wrap small" style={{ gap: 8, alignItems: 'center', padding: '4px 0', borderTop: '1px solid var(--line)' }}>
            <b>{w.puzzle.name}</b>
            <span className="muted">{kindLabel(w.puzzle)} · answer {puzzleWord(w.puzzle.answer) || '(none yet)'}{w.mine ? '' : ` · ${w.ownerName}’s`}</span>
            <span className="grow" />
            <button className="mini" onClick={() => onPick(w)}>Use</button>
          </div>
        ))}</div>}
    </div>
  );
}

/** Every file this puzzle makes, to download (Print → Downloads has the hunt's together). */
function PuzzleFileList({ p, hunt }: { p: MadePuzzle; hunt: Hunt }) {
  const pictures = usePictureData([p.kind === 'jigsaw' || p.kind === 'tangram' ? p.picture : undefined]);
  if (puzzleProblem(p, hunt) || !puzzleVariants(p, hunt).every((v) => v.answer || puzzleAnswerOptional(p))) return null;
  const files = puzzleFiles(hunt.puzzles?.some((x) => x.id === p.id) ? hunt : { ...hunt, puzzles: [...(hunt.puzzles ?? []), p] }, pictures, p.id);
  return (
    <details className="small">
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>All files ({files.length})</summary>
      <ul style={{ margin: '8px 0 0', paddingLeft: 20, lineHeight: 1.7 }}>
        {files.map((f) => <li key={f.fileName + f.label}><a href={f.path} download={f.fileName}>{f.fileName}</a> <span className="muted">· {f.description}</span></li>)}
      </ul>
    </details>
  );
}

/**
 * One puzzle's card: its settings, answer, previews, files and how to make it. In a hunt (`placeable`)
 * it's played at one of the hunt's checkpoints; in the Workshop there's no hunt yet.
 */
export function PuzzleCard({ p, hunt, edit, onPlace, onRemove, open, onToggle, actions, workshop = false, readOnly = false }: {
  p: MadePuzzle; hunt: Hunt; edit: EditFn<MadePuzzle>; onPlace?: (stopId: string) => void; onRemove?: () => void; open: boolean; onToggle: () => void; actions?: ReactNode; workshop?: boolean; readOnly?: boolean;
}) {
  const O = useOrgLinks();
  const variants = puzzleVariants(p, hunt);
  const [shown, setShown] = useState('');
  const variant = variants.find((v) => v.key === shown) ?? variants[0];
  const problem = puzzleProblem(p, hunt);
  const stopIndex = hunt.stops.findIndex((s) => s.id === p.stopId);
  const placed = !workshop && stopIndex >= 0;
  const sets = hunt.clueSets ?? [];
  const pictures = usePictureData([p.kind === 'jigsaw' || p.kind === 'tangram' ? p.picture : undefined]);
  const summary = p.kind === 'gridMask' ? `${p.rows} × ${p.cols} · ${p.sizeMm} mm`
    : p.kind === 'jigsaw' ? `${p.rows * p.cols} pieces · ${p.widthMm} × ${p.heightMm} mm`
    : p.kind === 'tangram' ? `${p.face === 'qr' ? 'QR code' : 'picture'} · ${p.sizeMm} mm`
    : p.kind === 'scytale' ? `round ${p.object} · ${p.diameterMm} mm`
    : p.kind === 'sliceform' ? `${p.strips} strips · ${p.widthMm} mm`
    : p.kind === 'parcel' ? `${Math.min(4, Math.max(1, variants.length))} team symbol${variants.length > 1 ? 's' : ''} · 150 × 225 mm wrapper`
    : `${p.sizeMm} mm wheel`;
  const reads = p.kind === 'gridMask' ? 'what the windows show'
    : p.kind === 'jigsaw' ? 'the word on the finished picture'
    : p.kind === 'tangram' ? (p.face === 'qr' ? 'the word in the code (or scan it in the app)' : 'the word on the finished picture')
    : p.kind === 'scytale' ? 'the word that lines up along the wound strip'
    : p.kind === 'sliceform' ? 'the word lit up in its shadow'
    : p.kind === 'parcel' ? 'what the windows spell, with the team’s symbol under the tick'
    : 'the decoded message';
  return (
    <section className="card r16 col" style={{ gap: 14, padding: 20 }}>
      <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
        <b style={{ fontSize: 16 }}>{p.name || kindLabel(p)}</b>
        <span className="small muted">{kindLabel(p)} · {summary}{workshop ? '' : ` · ${stopIndex >= 0 ? `checkpoint ${E.stopLabel(hunt, stopIndex)}. ${hunt.stops[stopIndex].name}` : 'not at a checkpoint yet'} · ${variants.length} variant${variants.length === 1 ? '' : 's'}`}</span>
        {problem && !open && <span className="small" style={{ color: 'var(--brass-text)' }}>⚠ needs attention</span>}
        <span className="grow" />
        {actions}
        <button className="mini" aria-expanded={open} onClick={onToggle}>{open ? 'Close' : readOnly ? 'Look' : 'Edit'}</button>
        {onRemove && <button className="mini" style={{ color: 'var(--error)' }} onClick={onRemove}>Remove</button>}
      </div>
      {open && <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="row wrap" style={{ gap: '12px 20px' }}>
          <label className="lbl" style={{ flex: '1 1 200px' }}>Name<input className="fld sm" value={p.name} onChange={(e) => edit((x) => { x.name = e.target.value; })} /></label>
          {!workshop && <label className="lbl" style={{ flex: '1 1 260px' }}>Played at
            <select className="fld sm" value={p.stopId} onChange={(e) => (onPlace ? onPlace(e.target.value) : edit((x) => { x.stopId = e.target.value; }))}>
              <option value="">Not at a checkpoint (not played: Builder → Issues offers to move it to the Workshop)</option>
              {hunt.stops.map((s, i) => <option key={s.id} value={s.id}>{E.stopLabel(hunt, i)}. {s.name}</option>)}
            </select>
          </label>}
          {p.kind === 'gridMask' && <GridSettings p={p} edit={edit as EditFn<GridMaskPuzzle>} variants={variants} teams={sets.length > 0} />}
          {p.kind === 'jigsaw' && <JigsawSettings p={p} edit={edit as EditFn<JigsawPuzzle>} />}
          {p.kind === 'cipherWheel' && <WheelSettings p={p} edit={edit as EditFn<CipherWheelPuzzle>} />}
          {p.kind === 'parcel' && <ParcelSettings p={p} edit={edit as EditFn<ParcelPuzzle>} />}
          {p.kind === 'tangram' && <TangramSettings p={p} edit={edit as EditFn<TangramPuzzle>} />}
          {p.kind === 'scytale' && <ScytaleSettings p={p} edit={edit as EditFn<ScytalePuzzle>} />}
          {p.kind === 'sliceform' && <SliceformSettings p={p} edit={edit as EditFn<SliceformPuzzle>} />}
        </div>

        <MaterialSettings p={p} edit={edit} />

        {placed ? <div className="col" style={{ gap: 8 }}>
          <span className="small" style={{ fontWeight: 600 }}>Who plays it, and their answers</span>
          {variants.length ? <div className="scroll-x"><table>
            <thead><tr><th>{sets.length ? 'Team' : 'Played by'}</th><th>Answer</th>{puzzleHasTeamCard(p) && <th>On its team card</th>}</tr></thead>
            <tbody>{variants.map((v) => <tr key={v.key}>
              <td><span className="row" style={{ gap: 8 }}>{v.team && <TeamBadge mark={v.team} size={22} />}{v.name}</span></td>
              <td style={{ letterSpacing: '.08em' }}>{v.answer || <span className="muted">{puzzleAnswerOptional(p) ? 'none (optional)' : 'none yet'}</span>}</td>
              {puzzleHasTeamCard(p) && <td className="small">{v.card || <span className="muted">its symbol</span>}</td>}
            </tr>)}</tbody>
          </table></div> : <span className="small" style={{ color: 'var(--brass-text)' }}>Nobody plays it at this checkpoint yet.</span>}
          <span className="small muted">Players type {reads}. Who plays it, each team’s answer{puzzleHasTeamCard(p) ? ' and its team card' : ''} are set on <Link to={O.build()} onClick={() => openCheckpoint(p.stopId)}>checkpoint {E.stopLabel(hunt, stopIndex)}</Link>{sets.length ? ' (each Builder team on its Version tab)' : ''}, not here.</span>
        </div> : <div className="col" style={{ gap: 8 }}>
          <label className="lbl" style={{ maxWidth: 360 }}>Sample word{puzzleAnswerOptional(p) ? ' (optional)' : ''}
            <input className="fld sm" value={p.answer} placeholder="e.g. TINSEL" onChange={(e) => edit((x) => { x.answer = e.target.value; })} style={{ textTransform: 'uppercase', letterSpacing: '.08em' }} />
          </label>
          <span className="small muted">Letters only, to preview it. Players type {reads}. {workshop ? 'In a hunt, the answer is its checkpoint’s (and each Builder team’s own, on its Version tab).' : 'Once it’s at a checkpoint, the answer is the checkpoint’s (a checkpoint with no answer yet takes this word), and each Builder team’s is on its Version tab. Until then it isn’t played, and doesn’t stop you publishing.'}</span>
        </div>}

        {problem && <div className="note small" role="status"><span><b>Not ready:</b> {problem.replace(/^[^:]+: /, '')}</span></div>}

        {variant && ((variant.answer || puzzleAnswerOptional(p)) && !problem || pictureOnly(p)) && (
          <div className="col" style={{ gap: 10 }}>
            <div className="row wrap" style={{ gap: 6, alignItems: 'center' }}>
              <span className="small" style={{ fontWeight: 600 }}>Preview</span>
              {variants.map((x) => <button key={x.key} type="button" className="mini" aria-pressed={x.key === variant.key} onClick={() => setShown(x.key)}>{x.team && <TeamBadge mark={x.team} size={16} />} {x.name}</button>)}
              <span className="grow" />
              <button type="button" className="mini" onClick={() => confirm('Shuffle every variant? Anything you’ve already printed or cut won’t match the new files.') && edit((x) => { x.seed = newSeed(); })}>Shuffle layouts</button>
            </div>
            {p.kind === 'gridMask' && <GridPreview p={p} v={variant} variants={variants} />}
            {p.kind === 'jigsaw' && <JigsawPreview p={p} v={variant} picture={p.picture ? pictures[p.picture] ?? p.picture : undefined} />}
            {p.kind === 'cipherWheel' && <WheelPreview p={p} v={variant} />}
            {p.kind === 'parcel' && <ParcelPreview p={p} v={variant} variants={variants} />}
            {p.kind === 'tangram' && <TangramPreview p={p} v={variant} picture={p.picture ? pictures[p.picture] ?? p.picture : undefined} />}
            {p.kind === 'scytale' && <ScytalePreview p={p} v={variant} />}
            {p.kind === 'sliceform' && <SliceformPreview p={p} v={variant} />}
          </div>
        )}

        <details className="small">
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>How to make it</summary>
          <ol style={{ lineHeight: 1.6, margin: '8px 0 0', paddingLeft: 20 }}>
            {p.kind === 'gridMask' && <>
              <li>Print each <b>grid</b> at 100% (no “fit to page”) on white matte card, 160–220 gsm. Check it measures {p.sizeMm} mm.</li>
              <li>Upload each <b>mask</b> SVG to Cricut Design Space; keep its size at {p.sizeMm} × {p.sizeMm} mm. Every red shape is a cut. Hide or delete the grey label before cutting.</li>
              <li>Cut the masks from dark, opaque card (about 216 gsm) so the other letters stay hidden. Test one first.</li>
              {p.hideOrientation
                ? <li>The masks have no markings on purpose: don’t write on them. Players turn and flip the mask until the windows spell a word. Consider a hint such as “Your mask fits more than one way.”</li>
                : <li>Players line up the triangle cut in the mask with the triangle printed on the grid.</li>}
            </>}
            {p.kind === 'jigsaw' && <>
              <li><b>With a Cricut (Print Then Cut):</b> upload the <b>picture</b> SVG to Design Space, then the <b>pieces</b> SVG; set both to {p.widthMm} × {p.heightMm} mm, line them up, select both and <i>Attach</i>. {fitsPrintThenCut(p) ? '' : <b>At this size it’s bigger than Print Then Cut allows ({PRINT_THEN_CUT_MM.w} × {PRINT_THEN_CUT_MM.h} mm): make it smaller, or cut by hand. </b>}</li>
              <li>Print the picture, with its registration marks, on full-sheet <b>sticker paper</b>. Peel it and stick the whole sheet smoothly onto the <b>backing card</b> (the same size), with no bubbles, so the marks are still on top.</li>
              <li>Put the stuck sheet on the mat and let Design Space read the marks and cut the pieces through both layers. Use a fresh blade (a knife blade for chipboard).</li>
              <li><b>By hand:</b> tick <i>Print the piece lines</i>, print on sticker paper, stick it onto the card and cut along the white lines with a craft knife.</li>
              <li>Bag each team’s pieces separately; pieces from two teams’ jigsaws don’t fit together.</li>
            </>}
            {p.kind === 'parcel' && <>
              <li>Upload the <b>wrapper</b> SVG to Cricut Design Space and keep it at 150 × 225 mm. Set the blue dashed lines to <i>Score</i> (a scoring stylus or wheel) and the red lines to <i>Cut</i>, then <i>Attach</i> them. Cut one per team from opaque card.</li>
              <li>Print a <b>symbol side</b> for each team, and each team’s own <b>letter side</b>, at 100% (each 60 × 100 mm).</li>
              <li>Glue each letter side to a symbol side, plain backs together and top edges level, so both printed sides face out. Trim to the border. Keep the letter sides out of sight.</li>
              <li>Tell each team its symbol in its clue ({variants.slice(0, 4).map((x) => `${x.name}: the ${parcelSymbol(variants, x).name}`).join(', ') || 'the first team: the holly'}). Hand out the wrapper and insert card <b>symbol side up</b>.</li>
              <li>Players lay the card symbol side up on the wrapper’s central square, top edge on the top fold, their symbol under the tick; fold the sides in, then the bottom and the top; turn it over and read the windows top to bottom. Make one yourself first.</li>
            </>}
            {p.kind === 'cipherWheel' && <>
              <li>Print each team’s <b>wheel</b> at 100% on white card (about 250 gsm). Cut out both discs: with the <b>wheel cut file</b> (Print Then Cut, attached to the wheel), a circle cutter or scissors.</li>
              <li>Put the small disc on the big one, push a <b>paper fastener (brad)</b> through both centre holes and open its legs at the back. The inner disc should turn freely.</li>
              <li>Print each team’s <b>message card</b>. It gives the key and the coded answer for that team’s wheel only.</li>
            </>}
            {p.kind === 'tangram' && <>
              <li><b>With a Cricut (Print Then Cut):</b> upload the <b>{p.face === 'qr' ? 'QR code' : 'picture'}</b> SVG, then the <b>pieces</b> SVG; set both to {p.sizeMm} × {p.sizeMm} mm, line them up, select both and <i>Attach</i>. Design Space prints the square with registration marks, then cuts the seven pieces.</li>
              <li>Use matte card (about 200–250 gsm){p.face === 'qr' ? ': gloss glares and stops the code scanning' : ''}. A fresh blade keeps the edges clean, so the pieces meet with no gaps.</li>
              <li><b>By hand:</b> tick <i>Print the piece lines</i>, print at 100% and cut along the lines with a craft knife and steel ruler.</li>
              {p.face === 'qr' && <li>Test it: put a set back together and scan it with the app’s <b>Scan</b> button (it answers the checkpoint) or a phone camera (it shows the word). Then shuffle the pieces into the team’s bag.</li>}
              <li>Bag each team’s pieces separately: every set has the same shapes, so mixed pieces make a code that doesn’t scan.</li>
            </>}
            {p.kind === 'scytale' && <>
              <li>Print each team’s <b>strip</b> sheet{scytaleSheetCount(p, variant ?? { key: '', name: '', answer: '' }) > 1 ? 's' : ''} at 100% (no “fit to page”) on plain paper (about 90 gsm: card won’t wind tightly). Cut the strips out with the <b>cut file</b> (Print Then Cut) or a craft knife and ruler.</li>
              <li>Tape the pieces end to end in number order (1/3, 2/3, …), on the back, with the ends butted together and no gap.</li>
              <li>Check it: hold {p.object} level (or stand facing it), START end at the left, and wind the strip down over the front and round, each turn just to the right of the last, edges touching with no overlap. One line along it reads the answer, left to right. On a slightly thinner object, leave small even gaps between turns.</li>
              <li>Roll each strip up loosely and give it to its team{/^(a|an) /i.test(p.object) ? <>, with {p.object} if they won’t have one</> : <>; the clue tells them to find {p.object}</>}.</li>
            </>}
            {p.kind === 'sliceform' && <>
              <li>Upload each <b>pieces</b> sheet to Cricut Design Space at 100% ({PRINT_THEN_CUT_MM.w} × {PRINT_THEN_CUT_MM.h} mm) and cut it from <b>black card</b> about {p.cardMm} mm thick (300 gsm): light must only get through the holes. Use a fresh blade{p.marked ? '; draw the grey labels with a Cricut pen, or hide them' : ' and hide the grey label'}. The holes are small, so a Cricut Maker’s blade does best; weed them all out.</li>
              <li>Check one: slot the strips into the rails (the strips’ slots go down over the rails’ slots), tallest strips in the middle. Shine a phone torch at it from about {SLICEFORM_TORCH_MM / 1000} m in front, level with the middle of the strips, in a dim room, and look at the shadow on a wall or white card just behind. Turn any strip that blocks the light round (end for end) until the whole word shows.</li>
              <li>Take it apart and bag each team’s set{p.marked ? '' : ': the strips look alike, which is the puzzle'}. Tell players (in the checkpoint’s instruction or clue) to bring a phone torch and shine it through the finished dome from about a metre away.</li>
            </>}
            <li>Give each table its team’s set (the files are named by team). Print → Downloads packs them by team.</li>
          </ol>
        </details>
        <PuzzleFileList p={p} hunt={hunt} />
      </fieldset>}
    </section>
  );
}

/** The draft as it reads after an older hunt's puzzle teams move to their checkpoints (saved on the next edit). */
export function useLiftedDraft(draft: Hunt): Hunt {
  return useMemo(() => (hasPuzzleTeams(draft) ? liftPuzzleTeams(structuredClone(draft)) : draft), [draft]);
}

/** Open a checkpoint in the Builder (its Activity tab, or a Builder team's version of it). */
export function openCheckpoint(stopId: string, teamId = '') {
  sessionStorage.setItem('cluehunt.build.sel', stopId);
  sessionStorage.setItem('cluehunt.build.team', teamId);
  sessionStorage.setItem('cluehunt.build.tab', 'activity');
}

/** Who plays a puzzle at its checkpoint: "Team Elves, Default clues"; '' for nobody. */
export function playedByNames(p: MadePuzzle, hunt: Hunt): string {
  return puzzleVariants(p, hunt).map((v) => v.name).join(', ');
}

/**
 * A checkpoint's physical puzzles (its At the checkpoint tab): what's here and who plays each, and
 * adding one, from this hunt's puzzles not at a checkpoint yet or from the Workshop (copied into the
 * hunt). On a Builder team's Version tab (`team`), which puzzle that team plays, and what its team
 * card says. The answers are the checkpoint's own (and each team's, on its Version tab).
 */
export function CheckpointPuzzles({ stop, team }: { stop: Stop; team?: ClueSet }) {
  const { hunt, set } = useDraftPuzzles();
  const O = useOrgLinks();
  const [picking, setPicking] = useState(false);
  const here = puzzlesAt(hunt, stop.id);
  const waiting = (hunt.puzzles ?? []).filter((p) => !puzzlePlaced(p, hunt));
  const sets = hunt.clueSets ?? [];
  const key = team?.id ?? '';
  const mine = puzzleFor(hunt, stop.id, key);
  const cardText = (value: string) => set((h) => {
    if (team) { const t = h.clueSets?.find((x) => x.id === team.id); if (t) (t.overrides[stop.id] ??= {}).cardText = value; }
    else { const s = h.stops.find((x) => x.id === stop.id); if (s) s.cardText = value; }
  });
  const cardBox = mine && puzzleHasTeamCard(mine) && (
    <label className="lbl" style={{ maxWidth: 560 }}>On {team ? `${team.name || 'this team'}’s` : sets.length ? 'the default clues’' : 'the'} team card ({mine.name})
      <input className="fld sm" maxLength={160} value={(team ? team.overrides[stop.id]?.cardText : stop.cardText) ?? ''} placeholder={team && stop.cardText ? `Same as the default: ${stop.cardText}` : 'e.g. Choose the grid with the symbol that rings on the sleigh.'} onChange={(e) => cardText(e.target.value)} />
      <span className="small muted">Printed on the card that says which grid is theirs. Blank {team && stop.cardText ? 'uses the default’s' : 'shows their grid’s symbol'} ({checkpointCard(hunt, stop.id, key) || 'the symbol'}).</span>
    </label>
  );
  if (team) {
    const name = team.name || 'this team';
    const choose = (id: string) => set((h) => choosePuzzleFor(h, stop.id, team.id, id));
    const followsDefault = team.overrides[stop.id]?.puzzleId === undefined;
    return (
      <div className="col" style={{ gap: 8 }}>
        <label className="lbl" style={{ maxWidth: 460 }}>Physical puzzle for {name}
          <select className="fld sm" value={mine?.id ?? ''} onChange={(e) => choose(e.target.value)}>
            <option value="">None for {name}{here.length ? ' (give it its own question below)' : ''}</option>
            {here.map((p) => <option key={p.id} value={p.id}>{nameAndKind(p)}</option>)}
            {waiting.length > 0 && <optgroup label="This hunt’s puzzles not at a checkpoint">{waiting.map((p) => <option key={p.id} value={p.id}>{nameAndKind(p)}</option>)}</optgroup>}
          </select>
        </label>
        {mine && <div className="note small" role="note"><span><b>{name} plays:</b> {nameAndKind(mine)}{followsDefault ? ' (the default’s)' : ''}. It shows {name}’s answer below; change the puzzle itself in <Link to={`${O.build('puzzles')}?open=${mine.id}`}>Puzzles</Link>.</span></div>}
        {cardBox}
        <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
          <button className="mini" onClick={() => setPicking((x) => !x)}>A different one from the Workshop…</button>
          <span className="small muted">The other teams keep theirs.</span>
        </div>
        {picking && <WorkshopPicker onClose={() => setPicking(false)} onPick={(w) => { const copy = fromWorkshop(w); set((h) => { (h.puzzles ??= []).push(copy); choosePuzzleFor(h, stop.id, team.id, copy.id); }); setPicking(false); }} />}
      </div>
    );
  }
  // No Builder teams: one puzzle per checkpoint, so a new one replaces it (the old one is kept for later).
  const add = (h: Hunt, id: string) => {
    const x = h.puzzles?.find((p) => p.id === id);
    if (!x) return;
    if (!h.clueSets?.length) for (const old of puzzlesAt(h, stop.id)) placePuzzle(h, old, '');
    placePuzzle(h, x, stop.id);
  };
  return (
    <div className="col" style={{ gap: 8 }}>
      {here.map((p) => {
        const who = playedByNames(p, hunt);
        return (
          <div key={p.id} className="note small" role="note" style={{ alignItems: 'center' }}>
            <span style={{ flex: 1 }}><b>Physical puzzle:</b> {nameAndKind(p)}. {sets.length ? (who ? `Played here by ${who}.` : 'Nobody plays it here yet: pick it on a team’s Version tab.') : `It shows this checkpoint’s answer${stop.answer?.value ? ` (${puzzleWord(stop.answer.value)})` : ''}: set it below.`} Change the puzzle itself in <Link to={`${O.build('puzzles')}?open=${p.id}`}>Puzzles</Link>.</span>
            <button className="mini" onClick={() => set((h) => { const x = h.puzzles?.find((y) => y.id === p.id); if (x) placePuzzle(h, x, ''); })} title="It stays in the hunt’s Puzzles, for later">Take off this checkpoint</button>
          </div>
        );
      })}
      {sets.length > 0 && here.length > 0 && <label className="lbl" style={{ maxWidth: 460 }}>Default: the puzzle for teams without their own choice
        <select className="fld sm" value={mine?.id ?? ''} onChange={(e) => set((h) => choosePuzzleFor(h, stop.id, '', e.target.value))}>
          <option value="">None</option>
          {here.map((p) => <option key={p.id} value={p.id}>{nameAndKind(p)}</option>)}
        </select>
        <span className="small muted">Each Builder team’s Version tab can pick another puzzle here, or none. The answer below is the default’s; a team’s own is on its Version tab.</span>
      </label>}
      {cardBox}
      <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
        <span className="small" style={{ fontWeight: 600 }}>{here.length ? (sets.length ? 'Another physical puzzle (for a team to pick)' : 'A different physical puzzle') : 'Physical puzzle (print and cut)'}</span>
        {waiting.length > 0 && (
          <select className="fld sm" style={{ maxWidth: 300 }} value="" aria-label="Use one of this hunt’s puzzles" onChange={(e) => { const id = e.target.value; if (id) set((h) => add(h, id)); }}>
            <option value="">This hunt’s puzzles…</option>
            {waiting.map((p) => <option key={p.id} value={p.id}>{nameAndKind(p)}</option>)}
          </select>
        )}
        <button className="mini" onClick={() => setPicking((x) => !x)}>From the Workshop…</button>
      </div>
      {picking && <WorkshopPicker onClose={() => setPicking(false)} onPick={(w) => { const copy = fromWorkshop(w); set((h) => { (h.puzzles ??= []).push(copy); add(h, copy.id); }); setPicking(false); }} />}
    </div>
  );
}

/* ---------------- settings per kind ---------------- */

function GridSettings({ p, edit, variants, teams }: { p: GridMaskPuzzle; edit: EditFn<GridMaskPuzzle>; variants: PuzzleVariant[]; teams: boolean }) {
  const sizes = Array.from({ length: PUZZLE_LIMITS.maxCells - PUZZLE_LIMITS.minCells + 1 }, (_, i) => i + PUZZLE_LIMITS.minCells);
  const kits = p.shareGrids ? gridKits(p, variants) : [];
  const noTeams = !teams;
  return <>
    <label className="lbl" style={{ flex: '0 1 100px' }}>Rows<select className="fld sm" value={p.rows} onChange={(e) => edit((x) => { x.rows = +e.target.value; if (x.hideOrientation) x.cols = x.rows; })}>{sizes.map((v) => <option key={v}>{v}</option>)}</select></label>
    <label className="lbl" style={{ flex: '0 1 100px' }}>Columns<select className="fld sm" value={p.cols} onChange={(e) => edit((x) => { x.cols = +e.target.value; if (x.hideOrientation) x.rows = x.cols; })}>{sizes.map((v) => <option key={v}>{v}</option>)}</select></label>
    <label className="lbl" style={{ flex: '0 1 120px' }}>Size (mm)<input className="fld sm" type="number" min={PUZZLE_LIMITS.minMm} max={PUZZLE_LIMITS.maxMm} value={p.sizeMm} onChange={(e) => edit((x) => { x.sizeMm = clampMm(e.target.value, PUZZLE_LIMITS.minMm, PUZZLE_LIMITS.maxMm, 100); })} /></label>
    <div className="col" style={{ flex: '1 1 100%', gap: 10 }}>
      <label className="row small" style={{ gap: 8, alignItems: 'flex-start' }}>
        <input type="checkbox" checked={!!p.hideOrientation} onChange={(e) => edit((x) => { if (e.target.checked) { x.hideOrientation = true; x.cols = x.rows = Math.max(x.rows, x.cols); } else delete x.hideOrientation; })} />
        <span><b>Players find which way round the mask goes</b><br /><span className="muted">No triangle to line up: the mask fits the square grid eight ways (four turns, face up or face down) and only one spells the answer; every other way reads nonsense. Makes the grid square.</span></span>
      </label>
      <label className="row small" style={{ gap: 8, alignItems: 'flex-start' }}>
        <input type="checkbox" checked={!!p.shareGrids} onChange={(e) => edit((x) => { if (e.target.checked) { x.shareGrids = true; if (x.rows * x.cols < 16) { x.rows = 4; x.cols = 4; } } else delete x.shareGrids; })} />
        <span><b>Every table gets every grid (decoys)</b><br /><span className="muted">Each grid has a symbol; a riddle on each table’s team card says which grid is theirs. Their mask on a wrong grid shows a real decoy word, not nonsense, so they can’t tell by looking.</span></span>
      </label>
      {p.shareGrids && <>
        <div className="row wrap" style={{ gap: '12px 20px', alignItems: 'flex-end' }}>
          {noTeams && <label className="lbl" style={{ flex: '0 1 120px' }}>Table kits<select className="fld sm" value={p.kits ?? 4} onChange={(e) => edit((x) => { x.kits = +e.target.value; })}>{[2, 3, 4, 5, 6].map((k) => <option key={k}>{k}</option>)}</select></label>}
          <label className="lbl" style={{ flex: '1 1 320px' }}>Decoy words (blank for a built-in list)<input className="fld sm" value={p.decoys ?? ''} placeholder="e.g. BELL, NOEL, SNOW" onChange={(e) => edit((x) => { x.decoys = e.target.value || undefined; })} /></label>
        </div>
        <span className="small muted">{noTeams ? 'With no Builder teams, every kit has the same answer; what differs is which grid is theirs.' : 'One kit per Builder team that plays it, each with its own symbol. What each team’s card says is on its checkpoint’s Version tab.'} Decoys need the same number of letters as the answer they stand in for.</span>
        {noTeams ? <div className="scroll-x"><table>
          <thead><tr><th>Grid</th><th>Kit</th><th>Riddle on its team card (blank shows the symbol)</th></tr></thead>
          <tbody>{kits.map((k) => (
            <tr key={k.v.key}>
              <td style={{ fontSize: 20, color: '#a93232' }}>{k.mark}</td>
              <td>{k.v.name}</td>
              <td><input className="fld sm" aria-label={`Riddle for ${k.v.name}`} value={p.riddles?.[k.v.key] ?? ''} placeholder="e.g. Prickly leaves guard red winter berries." maxLength={120}
                onChange={(e) => edit((x) => { x.riddles = { ...x.riddles, [k.v.key]: e.target.value }; if (!e.target.value.trim()) delete x.riddles[k.v.key]; if (!Object.keys(x.riddles).length) delete x.riddles; })} /></td>
            </tr>
          ))}</tbody>
        </table></div> : <div className="row wrap small" style={{ gap: 14 }}>{kits.map((k) => <span key={k.v.key}><span style={{ fontSize: 18, color: '#a93232' }}>{k.mark}</span> {k.v.name}</span>)}</div>}
      </>}
    </div>
  </>;
}

function JigsawSettings({ p, edit }: { p: JigsawPuzzle; edit: EditFn<JigsawPuzzle> }) {
  const counts = Array.from({ length: JIGSAW_LIMITS.maxPieces - JIGSAW_LIMITS.minPieces + 1 }, (_, i) => i + JIGSAW_LIMITS.minPieces);
  const mm = (v: string) => clampMm(v, JIGSAW_LIMITS.minMm, JIGSAW_LIMITS.maxMm, 150);
  return <>
    <label className="lbl" style={{ flex: '0 1 90px' }}>Rows<select className="fld sm" value={p.rows} onChange={(e) => edit((x) => { x.rows = +e.target.value; })}>{counts.map((v) => <option key={v}>{v}</option>)}</select></label>
    <label className="lbl" style={{ flex: '0 1 90px' }}>Columns<select className="fld sm" value={p.cols} onChange={(e) => edit((x) => { x.cols = +e.target.value; })}>{counts.map((v) => <option key={v}>{v}</option>)}</select></label>
    <label className="lbl" style={{ flex: '0 1 110px' }}>Width (mm)<input className="fld sm" type="number" min={JIGSAW_LIMITS.minMm} max={JIGSAW_LIMITS.maxMm} value={p.widthMm} onChange={(e) => edit((x) => { x.widthMm = mm(e.target.value); })} /></label>
    <label className="lbl" style={{ flex: '0 1 110px' }}>Height (mm)<input className="fld sm" type="number" min={JIGSAW_LIMITS.minMm} max={JIGSAW_LIMITS.maxMm} value={p.heightMm} onChange={(e) => edit((x) => { x.heightMm = mm(e.target.value); })} /></label>
    <div className="row wrap" style={{ flex: '1 1 100%', gap: '10px 24px', alignItems: 'flex-end' }}>
      <PictureField flex="1 1 300px" label="Picture (landscape works best; it’s cropped to fit)" value={p.picture} maxSide={2400} onChange={(url) => edit((x) => { x.picture = url; })} />
      <div className="col" style={{ gap: 6 }}>
        <label className="row small" style={{ gap: 8 }} title="Each team’s answer in big letters across the picture: the finished jigsaw shows the word they type in. It needs an answer at the checkpoint."><input type="checkbox" checked={p.answerOnPicture} onChange={(e) => edit((x) => { x.answerOnPicture = e.target.checked; })} />Print the answer across the picture</label>
        <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={p.guideLines} onChange={(e) => edit((x) => { x.guideLines = e.target.checked; })} />Print the piece lines (to cut by hand)</label>
      </div>
    </div>
    {p.answerOnPicture && <span className="small muted" style={{ flex: '1 1 100%' }}><b>Print the answer across the picture:</b> each team’s answer at the checkpoint is printed in big letters over the picture, so the finished jigsaw shows the word to type in. It needs an answer at the checkpoint (each team’s on its Version tab). Untick it when the picture is the point, such as one the camera recognises at a Sight checkpoint.</span>}
    {!p.answerOnPicture && <span className="small muted" style={{ flex: '1 1 100%' }}>Without the answer on the picture, the answer is optional. Give one if players find it another way (written on the back of the pieces, or a question about the picture); leave it blank when the picture is the clue itself, such as the thing a Sight checkpoint asks them to find. Then the puzzle sets no answer.</span>}
    {!fitsPrintThenCut(p) && <span className="small" style={{ flex: '1 1 100%', color: 'var(--brass-text)' }}>Bigger than Cricut Print Then Cut’s {PRINT_THEN_CUT_MM.w} × {PRINT_THEN_CUT_MM.h} mm: fine to cut by hand, too big to print and cut on a Cricut.</span>}
  </>;
}

function ParcelSettings({ p, edit }: { p: ParcelPuzzle; edit: EditFn<ParcelPuzzle> }) {
  return <>
    <label className="lbl" style={{ flex: '1 1 320px' }}>Words the other symbols show (optional)
      <input className="fld sm" value={p.decoys ?? ''} placeholder="e.g. STOCKING, SNOWBALL, REINDEER" maxLength={200} onChange={(e) => edit((x) => { x.decoys = e.target.value || undefined; })} />
      <span className="small muted">Real words the same length as the answer, so a team on the wrong symbol reads a believable word. Blank, or too few: common words are picked. Answers are {PARCEL_LIMITS.minAnswer}–{PARCEL_LIMITS.maxAnswer} letters, for up to {PARCEL_LIMITS.maxTeams} teams.</span>
    </label>
  </>;
}

function WheelSettings({ p, edit }: { p: CipherWheelPuzzle; edit: EditFn<CipherWheelPuzzle> }) {
  return <>
    <label className="lbl" style={{ flex: '0 1 150px' }}>Wheel size (mm)<input className="fld sm" type="number" min={WHEEL_LIMITS.minMm} max={WHEEL_LIMITS.maxMm} value={p.sizeMm} onChange={(e) => edit((x) => { x.sizeMm = clampMm(e.target.value, WHEEL_LIMITS.minMm, WHEEL_LIMITS.maxMm, 140); })} /></label>
    <label className="lbl" style={{ flex: '1 1 260px' }}>Message card heading<input className="fld sm" value={p.clue ?? ''} placeholder="Secret message" maxLength={60} onChange={(e) => edit((x) => { x.clue = e.target.value || undefined; })} /></label>
  </>;
}

function TangramSettings({ p, edit }: { p: TangramPuzzle; edit: EditFn<TangramPuzzle> }) {
  return <>
    <label className="lbl" style={{ flex: '0 1 150px' }}>Square size (mm)<input className="fld sm" type="number" min={TANGRAM_LIMITS.minMm} max={TANGRAM_LIMITS.maxMm} value={p.sizeMm} onChange={(e) => edit((x) => { x.sizeMm = clampMm(e.target.value, TANGRAM_LIMITS.minMm, TANGRAM_LIMITS.maxMm, 120); })} /></label>
    <div className="col" role="radiogroup" aria-label="On the square" style={{ flex: '1 1 260px', gap: 6 }}>
      <span className="lbl">On the square</span>
      <label className="row small" style={{ gap: 8 }}><input type="radio" checked={p.face === 'qr'} onChange={() => edit((x) => { x.face = 'qr'; })} />The answer as a QR code</label>
      <label className="row small" style={{ gap: 8 }}><input type="radio" checked={p.face === 'picture'} onChange={() => edit((x) => { x.face = 'picture'; })} />A picture</label>
    </div>
    <div className="row wrap" style={{ flex: '1 1 100%', gap: '10px 24px', alignItems: 'flex-end' }}>
      {p.face === 'picture' && <PictureField flex="1 1 300px" label="Picture (it’s cropped square)" value={p.picture} maxSide={2400} onChange={(url) => edit((x) => { x.picture = url; })} />}
      <div className="col" style={{ gap: 6 }}>
        {p.face === 'picture' && <label className="row small" style={{ gap: 8 }} title="The answer in big letters across the picture: the finished square shows the word to type in. It needs an answer at the checkpoint."><input type="checkbox" checked={p.answerOnPicture} onChange={(e) => edit((x) => { x.answerOnPicture = e.target.checked; })} />Print the answer across the picture</label>}
        <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={p.guideLines} onChange={(e) => edit((x) => { x.guideLines = e.target.checked; })} />Print the piece lines (to cut by hand)</label>
      </div>
    </div>
    {p.face === 'qr' && <span className="small muted" style={{ flex: '1 1 100%' }}>Players can scan the finished square with the app’s Scan button: the code is the checkpoint’s answer, so it solves the checkpoint. A phone camera shows the word for them to type. It’s laid diamond-wise so no cut runs through the code’s big corner squares; tested to scan even when the pieces are put back a little crooked. 120 mm is comfortable; 80 mm is the smallest.</span>}
  </>;
}

function ScytaleSettings({ p, edit }: { p: ScytalePuzzle; edit: EditFn<ScytalePuzzle> }) {
  const g = scytaleGeometry(p);
  const preset = SCYTALE_OBJECTS.find((o) => o.object === p.object && o.diameterMm === p.diameterMm);
  return <>
    <label className="lbl" style={{ flex: '1 1 220px' }}>Wind it round
      <select className="fld sm" value={preset?.label ?? ''} onChange={(e) => { const o = SCYTALE_OBJECTS.find((x) => x.label === e.target.value); if (o) edit((x) => { x.object = o.object; x.diameterMm = o.diameterMm; }); }}>
        <option value="">Something I measured…</option>
        {SCYTALE_OBJECTS.map((o) => <option key={o.label} value={o.label}>{o.label} · {o.diameterMm} mm</option>)}
      </select>
    </label>
    <label className="lbl" style={{ flex: '1 1 240px' }}>What players read it as<input className="fld sm" value={p.object} maxLength={60} placeholder="e.g. the black bollard by the bridge" onChange={(e) => edit((x) => { x.object = e.target.value; })} /></label>
    <label className="lbl" style={{ flex: '0 1 150px' }}>Diameter (mm)<input className="fld sm" type="number" step="0.5" min={SCYTALE_LIMITS.minDiameter} max={SCYTALE_LIMITS.maxDiameter} value={p.diameterMm}
      onChange={(e) => edit((x) => { x.diameterMm = Math.min(SCYTALE_LIMITS.maxDiameter, Math.max(SCYTALE_LIMITS.minDiameter, Math.round((+e.target.value || 8) * 10) / 10)); })} /></label>
    <label className="lbl" style={{ flex: '0 1 150px' }}>Strip width (mm)<input className="fld sm" type="number" min={SCYTALE_LIMITS.minStrip} max={SCYTALE_LIMITS.maxStrip} value={p.stripMm ?? ''} placeholder={`${Math.round(g.width)} (auto)`}
      onChange={(e) => edit((x) => { if (!e.target.value) delete x.stripMm; else x.stripMm = Math.min(SCYTALE_LIMITS.maxStrip, Math.max(SCYTALE_LIMITS.minStrip, Math.round(+e.target.value))); })} /></label>
    <span className="small muted" style={{ flex: '1 1 100%', lineHeight: 1.5 }}>
      Measure the <b>thickest</b> part where it will be wound: diameter = the distance round it ÷ 3.14. Anything a little thinner works too (players leave small gaps between turns); anything thicker won’t.
      {' '}{g.perTurn} letters per turn, {Math.round(g.pitch)} mm apart; letters {Math.round(g.font * 10) / 10} mm tall.
    </span>
  </>;
}

function SliceformSettings({ p, edit }: { p: SliceformPuzzle; edit: EditFn<SliceformPuzzle> }) {
  const L = SLICEFORM_LIMITS;
  const g = sliceformGeometry(p);
  return <>
    <label className="lbl" style={{ flex: '0 1 150px' }}>Width (mm)<input className="fld sm" type="number" min={L.minMm} max={L.maxMm} value={p.widthMm}
      onChange={(e) => edit((x) => { x.widthMm = Math.min(L.maxMm, Math.max(L.minMm, Math.round(+e.target.value || 160))); })} /></label>
    <label className="lbl" style={{ flex: '0 1 150px' }}>Strips
      <select className="fld sm" value={p.strips} onChange={(e) => edit((x) => { x.strips = +e.target.value; })}>
        {Array.from({ length: L.maxStrips - L.minStrips + 1 }, (_, i) => L.minStrips + i).map((k) => <option key={k} value={k}>{k}</option>)}
      </select>
    </label>
    <label className="lbl" style={{ flex: '0 1 170px' }}>Card thickness (mm)<input className="fld sm" type="number" step="0.05" min={L.minCard} max={L.maxCard} value={p.cardMm}
      onChange={(e) => edit((x) => { x.cardMm = Math.min(L.maxCard, Math.max(L.minCard, Math.round((+e.target.value || 0.4) * 100) / 100)); })} /></label>
    <label className="row small" style={{ gap: 8, flex: '1 1 260px', alignSelf: 'flex-end', paddingBottom: 8 }}>
      <input type="checkbox" checked={!!p.marked} onChange={(e) => edit((x) => { if (e.target.checked) x.marked = true; else delete x.marked; })} />
      Mark which way round each strip goes (easier)
    </label>
    <span className="small muted" style={{ flex: '1 1 100%', lineHeight: 1.5 }}>
      Built, it’s {p.widthMm} × {Math.round(g.railLength)} mm and {Math.round(g.low + g.rise)} mm tall at the top of the dome. Up to {sliceformMaxLetters(p.widthMm)} letters fit at this width. More strips hide the letters better, but each one has to be the right way round. The slots are {Math.round(g.slot * 100) / 100} mm wide: measure your card.
    </span>
  </>;
}

/* ---------------- previews ---------------- */

const BOX = { border: '1px solid var(--border)', borderRadius: 8, background: '#fff', display: 'block' } as const;

function Fig({ src, alt, w, h, caption, file }: { src: string; alt: string; w: number; h: number; caption: ReactNode; file?: string }) {
  return (
    <figure className="col" style={{ gap: 4, margin: 0 }}>
      <img src={src} alt={alt} style={{ ...BOX, width: w, height: h, objectFit: 'contain' }} />
      <figcaption className="small muted">{caption}{file && <> · <a href={src} download={file}>Download SVG</a></>}</figcaption>
    </figure>
  );
}
const fileName = (p: MadePuzzle, v: PuzzleVariant, kind: string) => `${p.name}-${v.name}-${kind}.svg`.toLowerCase().replace(/[^a-z0-9.]+/g, '-');

/** The chosen kit's grid and mask, the two together, and (shared grids) what its mask reads on every grid. */
function GridPreview({ p, v, variants }: { p: GridMaskPuzzle; v: PuzzleVariant; variants: PuzzleVariant[] }) {
  const kits = gridKits(p, variants);
  const kit = kits.find((k) => k.v.key === v.key) ?? kits[0];
  const grid = svgDataUrl(gridSvg(p, kit));
  const mask = svgDataUrl(maskSvg(p, kit));
  const { cell, left, top } = gridGeometry(p);
  const inset = windowInset(cell);
  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="row wrap" style={{ gap: 16, alignItems: 'flex-start' }}>
        <Fig src={grid} alt={`${v.name}’s grid`} w={200} h={200} caption="Grid (print)" file={fileName(p, v, 'grid')} />
        <Fig src={mask} alt={`${v.name}’s mask`} w={200} h={200} caption="Mask (cut)" file={fileName(p, v, 'mask')} />
        <figure className="col" style={{ gap: 4, margin: 0 }}>
          <div style={{ ...BOX, width: 200, height: 200, position: 'relative', overflow: 'hidden' }}>
            <img src={grid} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
            <svg viewBox={`0 0 ${p.sizeMm} ${p.sizeMm}`} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} aria-hidden>
              <defs><mask id={`m-${p.id}-${v.key}`}><rect width={p.sizeMm} height={p.sizeMm} fill="#fff" />
                {kit.windows.map(([r, c]) => <rect key={`${r}-${c}`} x={left + c * cell + inset} y={top + r * cell + inset} width={cell - inset * 2} height={cell - inset * 2} fill="#000" />)}
              </mask></defs>
              <rect width={p.sizeMm} height={p.sizeMm} fill="#2b2b2b" opacity="0.92" mask={`url(#m-${p.id}-${v.key})`} />
            </svg>
          </div>
          <figcaption className="small muted">Together: the windows read <b style={{ letterSpacing: '.08em', color: 'var(--ink)' }}>{v.answer}</b></figcaption>
        </figure>
        {p.shareGrids && <Fig src={svgDataUrl(teamCardSvg(p, kit))} alt={`${v.name}’s team card`} w={240} h={100} caption="Team card" file={fileName(p, v, 'card')} />}
      </div>
      {p.hideOrientation && (
        <div className="row wrap small" style={{ gap: '6px 18px' }} aria-label="What this mask reads the other ways round">
          <span className="muted">The other seven ways round, on its own grid:</span>
          {maskTurns(p.rows).slice(1).map((t) => <span key={t.name} title={t.name}><b style={{ letterSpacing: '.08em' }}>{maskReadsTurned(kit, kit, t.to)}</b></span>)}
        </div>
      )}
      {p.shareGrids && (
        <div className="row wrap small" style={{ gap: '6px 18px' }} aria-label="What this mask reads on each grid">
          <span className="muted">{v.name}’s mask on each grid:</span>
          {kits.map((g) => <span key={g.v.key}><span style={{ color: '#a93232' }}>{g.mark}</span> <b style={{ letterSpacing: '.08em' }}>{maskReads(kit, g)}</b>{g === kit ? ' ✓' : ''}</span>)}
        </div>
      )}
    </div>
  );
}

/** The picture to print, the pieces to cut, and the two together. */
function JigsawPreview({ p, v, picture }: { p: JigsawPuzzle; v: PuzzleVariant; picture?: string }) {
  const print = svgDataUrl(jigsawPrintSvg(p, v, picture));
  const cut = svgDataUrl(jigsawCutSvg(p, v));
  const w = 260;
  const h = Math.round((w * p.heightMm) / p.widthMm);
  return (
    <div className="row wrap" style={{ gap: 16, alignItems: 'flex-start' }}>
      <Fig src={print} alt={`${v.name}’s jigsaw picture`} w={w} h={h} caption="Picture (print)" file={fileName(p, v, 'picture')} />
      <Fig src={cut} alt={`${v.name}’s pieces`} w={w} h={h} caption={`Pieces (cut) · ${p.rows * p.cols}`} file={fileName(p, v, 'pieces')} />
      <figure className="col" style={{ gap: 4, margin: 0 }}>
        <div style={{ ...BOX, width: w, height: h, position: 'relative', overflow: 'hidden' }}>
          <img src={print} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
          <img src={cut} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
        </div>
        <figcaption className="small muted">Together{p.answerOnPicture ? <>: the finished picture reads <b style={{ letterSpacing: '.08em', color: 'var(--ink)' }}>{v.answer}</b></> : ''}</figcaption>
      </figure>
    </div>
  );
}

/** The wheel (both discs) and the message card, with a check that the card decodes to the answer. */
function WheelPreview({ p, v }: { p: CipherWheelPuzzle; v: PuzzleVariant }) {
  const wheel = svgDataUrl(wheelPrintSvg(p, v));
  const card = svgDataUrl(wheelCardSvg(p, v));
  const cut = svgDataUrl(wheelCutSvg(p));
  const layout = wheelLayout(p, v);
  const { R, r, gap } = wheelGeometry(p);
  const [W, H] = [R * 2 + r * 2 + gap * 3, R * 2 + gap * 2];
  const w = 340;
  return (
    <div className="row wrap" style={{ gap: 16, alignItems: 'flex-start' }}>
      <Fig src={wheel} alt={`${v.name}’s wheel`} w={w} h={Math.round((w * H) / W)} caption={<>Wheel (print) · <a href={cut} download={`${p.name}-wheel-cut.svg`.toLowerCase().replace(/[^a-z0-9.]+/g, '-')}>cut file</a></>} file={fileName(p, v, 'wheel')} />
      <Fig src={card} alt={`${v.name}’s message card`} w={240} h={140} caption={<>Message card · decodes to <b style={{ letterSpacing: '.08em', color: 'var(--ink)' }}>{wheelDecode(layout, layout.code)}</b></>} file={fileName(p, v, 'card')} />
    </div>
  );
}

/** The wrapper, the two sides of this team's insert card, and what each symbol reads. */
function ParcelPreview({ p, v, variants }: { p: ParcelPuzzle; v: PuzzleVariant; variants: PuzzleVariant[] }) {
  const mine = parcelSymbol(variants, v);
  const decoys = parcelDecoys(p, variants, v);
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="row wrap" style={{ gap: 16, alignItems: 'flex-start' }}>
        <Fig src={svgDataUrl(parcelWrapperSvg(p, v.answer.length))} alt="The wrapper" w={160} h={240} caption="Wrapper (cut and score)" file={fileName(p, v, 'wrapper')} />
        <Fig src={svgDataUrl(parcelSymbolsSvg())} alt="The symbol side" w={120} h={200} caption="Symbol side (every team)" file={fileName(p, v, 'symbols')} />
        <Fig src={svgDataUrl(parcelLettersSvg(p, variants, v))} alt={`${v.name}’s letter side`} w={120} h={200} caption={<>{v.name}’s letter side · symbol: <b>{mine.name}</b></>} file={fileName(p, v, 'letters')} />
      </div>
      <span className="small">Folded with each symbol under the tick, {v.name}’s windows read: {PARCEL_SYMBOLS.map((s, i) => {
        const read = parcelRead(p, variants, v, s.key);
        return <span key={s.key}>{i ? ' · ' : ''}{s.name} <b style={{ letterSpacing: '.08em', color: s.key === mine.key ? 'var(--green-hover)' : 'var(--ink)' }}>{read}</b>{s.key === mine.key ? (read === v.answer ? ' ✓' : ' ⚠') : decoys.get(s.key) === read ? '' : ' ⚠'}</span>;
      })}</span>
    </div>
  );
}

/** A tangram's square to print, its pieces, and the two together. */
function TangramPreview({ p, v, picture }: { p: TangramPuzzle; v: PuzzleVariant; picture?: string }) {
  const print = svgDataUrl(tangramPrintSvg(p, v, picture));
  const cut = svgDataUrl(tangramCutSvg(p));
  const w = 220;
  return (
    <div className="row wrap" style={{ gap: 16, alignItems: 'flex-start' }}>
      <Fig src={print} alt={`${v.name}’s tangram ${p.face === 'qr' ? 'code' : 'picture'}`} w={w} h={w} caption={p.face === 'qr' ? <>QR code (print) · reads <b style={{ letterSpacing: '.08em', color: 'var(--ink)' }}>{v.answer}</b></> : 'Picture (print)'} file={fileName(p, v, p.face === 'qr' ? 'qr' : 'picture')} />
      <Fig src={cut} alt="The seven pieces" w={w} h={w} caption="Pieces (cut) · 7" file={fileName(p, v, 'pieces')} />
      <figure className="col" style={{ gap: 4, margin: 0 }}>
        <div style={{ ...BOX, width: w, height: w, position: 'relative', overflow: 'hidden' }}>
          <img src={print} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
          <img src={cut} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
        </div>
        <figcaption className="small muted">Together</figcaption>
      </figure>
    </div>
  );
}

/** The first strip sheet, and what the strip reads wound round the right object and a thicker one. */
function ScytalePreview({ p, v }: { p: ScytalePuzzle; v: PuzzleVariant }) {
  const sheet = svgDataUrl(scytalePrintSvg(p, v, 0));
  const g = scytaleGeometry(p);
  const pieces = scytalePieces(p, v);
  const total = Math.round(pieces.reduce((t, x) => t + x.length, 0));
  const { letters, line } = scytaleLetters(p, v);
  const thicker = Math.round(p.diameterMm * 1.15 * 10) / 10;
  const W = 150;
  return (
    <div className="row wrap" style={{ gap: 20, alignItems: 'flex-start' }}>
      <Fig src={sheet} alt={`${v.name}’s strip, sheet 1`} w={W} h={Math.round((W * 235) / 171)} caption={<>Strip sheet 1 of {scytaleSheetCount(p, v)} (print)</>} file={fileName(p, v, 'strip')} />
      <div className="col small" style={{ gap: 10, maxWidth: 440, lineHeight: 1.5 }}>
        <span>{Math.round(g.width)} mm wide, {total} mm long{pieces.length > 1 ? `, in ${pieces.length} pieces` : ''}. {g.perTurn} lines round the rod; line {line + 1} carries the answer.</span>
        <span>Flat, it reads: <code style={{ wordBreak: 'break-all', letterSpacing: '.06em' }}>{letters.slice(0, 48)}{letters.length > 48 ? '…' : ''}</code></span>
        <span>Wound round {p.object} ({p.diameterMm} mm): <b style={{ letterSpacing: '.08em' }}>{scytaleRead(p, v, p.diameterMm)}</b> ✓</span>
        <span className="muted">Round something {thicker} mm thick: <b style={{ letterSpacing: '.08em' }}>{scytaleRead(p, v, thicker)}</b></span>
      </div>
    </div>
  );
}

/** The shadow as it should look, what one strip the wrong way round does, and the first sheet of pieces. */
function SliceformPreview({ p, v }: { p: SliceformPuzzle; v: PuzzleVariant }) {
  const l = sliceformLayout(p, v);
  const right = sliceformRead(l, sliceformShadow(l), v.answer);
  const wrong = sliceformRead(l, sliceformShadow(l, { flipped: [1] }), v.answer);
  const moved = sliceformRead(l, sliceformShadow(l, { torch: { dx: 30, distance: 700 } }), v.answer);
  const W = 300, H = Math.round((W * (l.g.low + l.g.rise + 14)) / (l.g.width + 24));
  return (
    <div className="row wrap" style={{ gap: 20, alignItems: 'flex-start' }}>
      <Fig src={svgDataUrl(sliceformShadowSvg(p, v))} alt={`${v.name}’s shadow with a torch`} w={W} h={H} caption={<>Its shadow, built right, torch {SLICEFORM_TORCH_MM / 1000} m in front</>} />
      <Fig src={svgDataUrl(sliceformShadowSvg(p, v, { flipped: [1] }))} alt="The shadow with one strip the wrong way round" w={W} h={H} caption="Strip 2 the wrong way round" />
      <Fig src={svgDataUrl(sliceformSheetPreviewSvg(p, v, 0))} alt={`${v.name}’s pieces, sheet 1`} w={150} h={Math.round((150 * 235) / 171)} caption={<>Pieces, sheet 1 of {sliceformSheetCount(p)}</>} />
      <div className="col small" style={{ gap: 6, maxWidth: 360, lineHeight: 1.5 }}>
        <span>Built right: <b style={{ letterSpacing: '.08em' }}>{right}</b> {right === v.answer ? '✓' : '⚠'}</span>
        <span className="muted">Torch 30 cm nearer and 3 cm to the side: <b style={{ letterSpacing: '.08em' }}>{moved}</b></span>
        <span className="muted">One strip the wrong way round: <b style={{ letterSpacing: '.08em' }}>{wrong}</b></span>
      </div>
    </div>
  );
}
