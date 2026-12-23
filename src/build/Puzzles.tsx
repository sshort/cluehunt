// Builder → Puzzles: physical mini-games the app makes the files for: a letter grid and mask, a
// jigsaw, a cipher wheel, a QR tangram, a scytale, a torch-shadow sliceform and an acrostic. A puzzle is only a
// design: its checkpoint says who plays it, each team's answer and what its team card says (the
// version), and each team that plays it gets its own variant. Its files appear on Print →
// Downloads, packed by team.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { TeamBadge } from '../components/TeamBadge';
import * as E from '../shared/engine';
import { fitsPrintThenCut, JIGSAW_LIMITS, jigsawCutSvg, jigsawPrintSvg, PRINT_THEN_CUT_MM, type JigsawPuzzle } from '../shared/puzzleJigsaw';
import { gridGeometry, gridKits, gridSvg, maskReads, maskReadsTurned, maskTurns, teamCardSvg, maskSvg, PUZZLE_LIMITS, puzzleFiles, choosePuzzleFor, checkpointCard, hasPuzzleTeams, liftPuzzleTeams, placePuzzle, puzzleFor, puzzleHasTeamCard, puzzlesAt, puzzlePlaced, puzzleAnswerOptional, puzzleProblem, puzzleVariants, puzzleWord, svgDataUrl, tidyPuzzleChoices, windowInset, type GridMaskPuzzle, type MadePuzzle, type PuzzleVariant } from '../shared/puzzles';
import { ACROSTIC_LIMITS, acrosticBoardSvg, acrosticDecoys, acrosticEntries, acrosticList, acrosticRead, acrosticSheetCount, acrosticStrips, acrosticStripsSvg, type AcrosticPuzzle } from '../shared/puzzleAcrostic';
import { SCYTALE_LIMITS, SCYTALE_OBJECTS, scytaleGeometry, scytaleLetters, scytalePieces, scytalePrintSvg, scytaleRead, scytaleSheetCount, type ScytalePuzzle } from '../shared/puzzleScytale';
import { SLICEFORM_LIMITS, SLICEFORM_SHEET_MM, sliceformMmFromGsm, SLICEFORM_TORCH_MM, sliceformGeometry, sliceformLayout, sliceformMaxLetters, sliceformRead, sliceformShadow, sliceformShadowSvg, sliceformSheetCount, sliceformSheetPreviewSvg, type SliceformPuzzle } from '../shared/puzzleSliceform';
import { TANGRAM_LIMITS, tangramCutSvg, tangramPrintSvg, type TangramPuzzle } from '../shared/puzzleTangram';
import { PARCEL_LIMITS, parcelDecoys, parcelLettersSvg, parcelMark, parcelMaxTeams, parcelRead, parcelSymbol, parcelSymbols, parcelSymbolsSvg, parcelWrapperSvg, type ParcelPuzzle } from '../shared/puzzleParcel';
import { WHEEL_LIMITS, wheelCardSvg, wheelCutSvg, wheelDecode, wheelGeometry, wheelLayout, wheelPrintSvg, type CipherWheelPuzzle } from '../shared/puzzleWheel';
import { getDB, saveDraft, uid, useDB } from '../shared/store';
import { needsReprint, usePuzzleDifferences } from './workshopDiff';
import { MATERIAL_LIMITS, partAdvice, PUZZLE_PARTS } from '../shared/printMaterials';
import type { PuzzleMaterial } from '../shared/puzzleKit';
import type { WorkshopPuzzle } from '../shared/api';
import { addToWorkshop, saveCopyToWorkshop, useWorkshop } from '../workshop/workshopStore';
import type { ClueSet, Hunt, PrintableFile, Stop } from '../shared/types';
import { useOrgLinks } from '../play/GameRoutes';
import { PictureField } from './PictureField';
import { MadeSoFar, MakeIt, useMakeProgress } from './MakeIt';
import { cutBy } from '../shared/cutMethod';
import { stopVersion } from '../shared/clueSets';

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
  { kind: 'parcel', label: 'Folded parcel', blurb: 'A card wrapper with windows and a square, two-sided insert card per team. Teams turn the card so the symbol their clue names is in the wrapper’s marked corner, fold the wrapper round it and turn it over: the windows spell the answer. Other corners spell decoy words.', make: (id) => ({ id, kind: 'parcel', name: 'Folded parcel', stopId: '', answer: '', seed: newSeed() }) },
  { kind: 'acrostic', label: 'Acrostic (word strips)', blurb: 'A board of numbered clues with a slit beside each, and a pile of word strips. Players tuck each clue’s word into its slit; the first letters, read down, spell the answer. Each team has its own words and clues; decoy strips fit no clue.', make: (id) => ({ id, kind: 'acrostic', name: 'Acrostic', stopId: '', answer: '', seed: newSeed() }) },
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
  // Every card starts closed; ?open=<id> (from a checkpoint, Issues or Print → Puzzle files) opens that one.
  const [open, setOpen] = useState(() => puzzles.find((p) => p.id === params.get('open'))?.id ?? '');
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
      </div>
      {picking && <WorkshopPicker onClose={() => setPicking(false)} onPick={(w) => { const copy = fromWorkshop(w); set((h) => { (h.puzzles ??= []).push(copy); }); setOpen(copy.id); setPicking(false); }} />}
      <div className="col" style={{ gap: 4 }}>
        <p className="muted" style={{ lineHeight: 1.5, margin: 0 }}>Physical puzzles to print, cut and make. Open one’s <b>Make it</b> to build and test it step by step.</p>
        <details className="small muted">
          <summary style={{ cursor: 'pointer' }}>How puzzles work</summary>
          <p style={{ lineHeight: 1.5, margin: '6px 0 0' }}>A puzzle here is only its design. Its checkpoint says who plays it, each team’s answer and what goes on its team card (pick a team there for its own), and every team that plays it gets its own variant, so tables can’t copy each other. Its files are on its Make it tab, and on <b>Print → Puzzle files</b> packed by team. Keep spare puzzles, and make ones for any hunt, in the <Link to="/workshop">Workshop</Link>.</p>
        </details>
      </div>
      {puzzles.map((p) => <HuntPuzzleCard key={p.id} p={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? '' : p.id)} startOn={params.get('tab') === 'make' && p.id === params.get('open') ? 'make' : undefined} />)}
      {!puzzles.length && <span className="small muted">No puzzles yet.</span>}
      <h2 style={{ fontSize: 18, fontWeight: 600, margin: '12px 0 0' }}>Add a puzzle</h2>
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

export interface CardMenuItem { label: string; onClick: () => void; danger?: boolean }

/** A puzzle card's ⋯ menu: its less used actions, out of the header. */
function CardMenu({ name, items }: { name: string; items: CardMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <span ref={box} style={{ position: 'relative' }}>
      <button type="button" className="mini" aria-haspopup="menu" aria-expanded={open} aria-label={`More for ${name}`} onClick={() => setOpen(!open)}>⋯</button>
      {open && <div role="menu" className="card r12 col card-menu">
        {items.map((it) => <button key={it.label} type="button" role="menuitem" className="menu-item" style={it.danger ? { color: 'var(--error)' } : undefined} onClick={() => { setOpen(false); it.onClick(); }}>{it.label}</button>)}
      </div>}
    </span>
  );
}

/** The card or paper for each part of a puzzle: blank keeps our suggestion, shown on Downloads and its files. */
function MaterialSettings({ p, edit }: { p: MadePuzzle; edit: EditFn<MadePuzzle> }) {
  return (
    <div className="col" style={{ gap: 8 }}>
      <span className="small" style={{ fontWeight: 600 }}>Card or paper</span>
      {PUZZLE_PARTS[p.kind].map((part) => <MaterialRow key={part.key} p={p} part={part} edit={edit} />)}
      <span className="small muted">Leave blank to use the suggestion. Give a weight in gsm or a thickness in mm{p.kind === 'sliceform' ? ' (the slots are cut to fit it: a measured thickness is best, as card of the same weight varies)' : ''}, and what it is. It shows under Recommended materials on Print → Puzzle files and on the puzzle’s files.</span>
    </div>
  );
}

function MaterialRow({ p, part, edit }: { p: MadePuzzle; part: (typeof PUZZLE_PARTS)[MadePuzzle['kind']][number]; edit: EditFn<MadePuzzle> }) {
  const m = p.materials?.[part.key] ?? {};
  // A sliceform's card always has a thickness, which cuts its slots: given in mm, or worked out from a weight.
  const slots = p.kind === 'sliceform';
  const lim = slots
    ? { minGsm: SLICEFORM_LIMITS.minGsm, maxGsm: SLICEFORM_LIMITS.maxGsm, minMm: SLICEFORM_LIMITS.minCard, maxMm: SLICEFORM_LIMITS.maxCard }
    : { minGsm: MATERIAL_LIMITS.minGsm, maxGsm: MATERIAL_LIMITS.maxGsm, minMm: 0, maxMm: MATERIAL_LIMITS.maxMm };
  const [unit, setUnit] = useState<'gsm' | 'mm'>(slots ? (m.gsm ? 'gsm' : 'mm') : m.mm && !m.gsm ? 'mm' : 'gsm');
  const set = (fn: (x: PuzzleMaterial, puzzle: MadePuzzle) => void) => edit((x) => {
    const next: PuzzleMaterial = { ...(x.materials?.[part.key] ?? {}) };
    fn(next, x);
    const all = { ...(x.materials ?? {}), [part.key]: next };
    if (!next.gsm && !next.mm && !next.note?.trim()) delete all[part.key];
    if (Object.keys(all).length) x.materials = all; else delete x.materials;
  });
  const amount = unit === 'mm' ? (slots ? (p as SliceformPuzzle).cardMm : m.mm) : m.gsm;
  // What's typed, kept here: only a value the hunt server keeps is saved (40–2000 gsm, up to 10 mm;
  // a sliceform's 150–750 gsm or 0.2–1 mm), so nothing shows here that Publish would then drop.
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed ?? (amount !== undefined ? String(amount) : '');
  const v = parseFloat(shown);
  const inRange = (n: number, u: 'gsm' | 'mm') => (u === 'mm' ? n > 0 && n >= lim.minMm && n <= lim.maxMm : n >= lim.minGsm && n <= lim.maxGsm);
  const bad = shown.trim() !== '' && !inRange(v, unit);
  const store = (text: string, u: 'gsm' | 'mm') => set((x, puzzle) => {
    const n = parseFloat(text);
    delete x.gsm; delete x.mm;
    if (!inRange(n, u)) return;
    if (u === 'gsm') x.gsm = Math.round(n);
    if (!slots && u === 'mm') x.mm = Math.round(n * 100) / 100;
    if (slots && puzzle.kind === 'sliceform') puzzle.cardMm = u === 'mm' ? Math.round(n * 100) / 100 : sliceformMmFromGsm(n);
  });
  return (
    <div className="row wrap" style={{ gap: '6px 10px', alignItems: 'center' }}>
      <span className="small" style={{ flex: '0 0 190px' }}>{part.item}</span>
      <input className="fld sm" type="number" aria-label={`${part.item}: ${unit === 'mm' ? 'thickness in mm' : 'weight in gsm'}`} aria-invalid={bad || undefined} style={{ width: 90 }}
        min={unit === 'mm' ? 0.05 : MATERIAL_LIMITS.minGsm} max={unit === 'mm' ? MATERIAL_LIMITS.maxMm : MATERIAL_LIMITS.maxGsm} step={unit === 'mm' ? 0.05 : 1} value={shown} placeholder={unit === 'mm' ? '0.3' : '250'}
        onChange={(e) => { setTyped(e.target.value); store(e.target.value, unit); }} onBlur={() => { if (!bad) setTyped(null); }} />
      <select className="fld sm" aria-label={`${part.item}: unit`} style={{ width: 'auto' }} value={unit} onChange={(e) => {
        const u = e.target.value as 'gsm' | 'mm';
        setUnit(u);
        // A sliceform keeps its thickness: switching to mm shows it; to gsm waits for a weight.
        if (slots) { setTyped(null); if (u === 'mm') store(String((p as SliceformPuzzle).cardMm), 'mm'); else setTyped(''); return; }
        // Keep the number: "1" then "mm thick" is 1 mm.
        store(shown, u);
      }}>
        <option value="gsm">gsm</option>
        <option value="mm">mm thick</option>
      </select>
      <input className="fld sm" style={{ flex: '1 1 220px' }} aria-label={`${part.item}: what it is`} value={m.note ?? ''} placeholder={partAdvice({ ...p, materials: undefined } as MadePuzzle, part)}
        title={partAdvice({ ...p, materials: undefined } as MadePuzzle, part)} onChange={(e) => set((x) => { if (e.target.value) x.note = e.target.value; else delete x.note; })} />
      {slots && unit === 'gsm' && !bad && m.gsm && <span className="small muted" style={{ flex: '1 1 100%' }}>
        About {(p as SliceformPuzzle).cardMm} mm thick, so the slots are cut for that. Card of the same weight varies: if two pieces don’t fit snugly, measure it and give mm.
      </span>}
      {bad && <span className="small" role="alert" style={{ flex: '1 1 100%', color: 'var(--brass-text)' }}>
        Not saved: {unit === 'mm' ? (slots ? `a sliceform’s card runs ${lim.minMm}–${lim.maxMm} mm thick.` : `a thickness runs up to ${lim.maxMm} mm.`) : `a weight runs ${lim.minGsm}–${lim.maxGsm} gsm.`}
        {unit === 'gsm' && v > 0 && inRange(v, 'mm') && <> <button type="button" className="mini" onClick={() => { setUnit('mm'); setTyped(null); store(shown, 'mm'); }}>Use {v} mm thick</button></>}
      </span>}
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
function HuntPuzzleCard({ p, open, onToggle, startOn }: { p: MadePuzzle; open: boolean; onToggle: () => void; startOn?: 'make' }) {
  const { hunt, set } = useDraftPuzzles();
  const edit: EditFn<MadePuzzle> = (fn) => set((h) => { const x = h.puzzles?.find((y) => y.id === p.id); if (x) fn(x); });
  const remove = () => confirm(`Remove ${p.name} from this hunt? Its checkpoint keeps its answers.${p.libraryId ? ' The Workshop keeps its copy.' : ''}`) && set((h) => { h.puzzles = h.puzzles?.filter((x) => x.id !== p.id); if (!h.puzzles?.length) delete h.puzzles; });
  const place = (stopId: string) => set((h) => { const x = h.puzzles?.find((y) => y.id === p.id); if (x) placePuzzle(h, x, stopId); });
  const placed = hunt.stops.some((s) => s.id === p.stopId);
  const move = <button className="mini" title="Not at a checkpoint, it isn’t played: keep it in your Workshop and take it out of this hunt" onClick={() => void moveToWorkshop([p.id]).then((failed) => { if (failed.length) alert(failed.join(' ')); })}>Move to the Workshop</button>;
  return <PuzzleCard p={p} hunt={hunt} edit={edit} onPlace={place} onRemove={remove} open={open} onToggle={onToggle} startOn={startOn} actions={placed ? <WorkshopLink p={p} edit={edit} /> : move} />;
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
    // Changed only here: save it back, if the Workshop puzzle is yours.
    if (!item.mine) return <span className="small muted" title={`Changed in this hunt. The Workshop’s is ${item.ownerName}’s, so it stays as it is.`}>From the Workshop · changed here: {list}</span>;
    return (
      <button className="mini" disabled={busy} title={`Changed in this hunt: ${list}. Save them to your Workshop puzzle, so other hunts can use them too.`}
        onClick={async () => {
          if (!confirm(`Save ${p.name}’s changes (${list}) to your Workshop?\n\nOther hunts with a copy of it are offered the update.`)) return;
          setBusy(true);
          try {
            const saved = await saveCopyToWorkshop(item.id, p);
            edit((x) => { x.libraryAt = saved.updatedAt; });
          } catch (e) {
            alert(e instanceof Error ? e.message : 'Couldn’t save it to the Workshop.');
          } finally {
            setBusy(false);
          }
        }}>{busy ? 'Saving…' : `Save to the Workshop: ${list}`}</button>
    );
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

/** A puzzle's files (a Workshop puzzle's from its sample word): none while it's not ready. */
function makeFiles(p: MadePuzzle, hunt: Hunt, pictures: Record<string, string>): PrintableFile[] {
  if (puzzleProblem(p, hunt) || !puzzleVariants(p, hunt).every((v) => v.answer || puzzleAnswerOptional(p))) return [];
  return puzzleFiles(hunt.puzzles?.some((x) => x.id === p.id) ? hunt : { ...hunt, puzzles: [...(hunt.puzzles ?? []), p] }, pictures, p.id);
}

/**
 * One puzzle's card: its settings, answer, previews, files and how to make it. In a hunt (`placeable`)
 * it's played at one of the hunt's checkpoints; in the Workshop there's no hunt yet.
 */
export function PuzzleCard({ p, hunt, edit, onPlace, onRemove, open, onToggle, actions, menu, workshop = false, readOnly = false, startOn }: {
  p: MadePuzzle; hunt: Hunt; edit: EditFn<MadePuzzle>; onPlace?: (stopId: string) => void; onRemove?: () => void; open: boolean; onToggle: () => void; workshop?: boolean; readOnly?: boolean;
  /** Where it came from, and what to do about it (the Workshop): on the details line. */
  actions?: ReactNode;
  /** Less used actions, in its ⋯ menu (Remove goes last). */
  menu?: CardMenuItem[];
  /** Open on Make it (a link from Print → Puzzle files), not Design. */
  startOn?: 'make';
}) {
  // An open card is either its design (settings, answers, preview) or making it (steps, files, test).
  const [view, setView] = useState<'design' | 'make'>(startOn ?? 'design');
  const openOn = (next: 'design' | 'make') => { setView(next); if (!open) onToggle(); };
  const O = useOrgLinks();
  const variants = puzzleVariants(p, hunt);
  const [shown, setShown] = useState('');
  const variant = variants.find((v) => v.key === shown) ?? variants[0];
  const problem = puzzleProblem(p, hunt);
  const stopIndex = hunt.stops.findIndex((s) => s.id === p.stopId);
  const placed = !workshop && stopIndex >= 0;
  const sets = hunt.clueSets ?? [];
  const pictures = usePictureData([p.kind === 'jigsaw' || p.kind === 'tangram' ? p.picture : undefined]);
  const stop = placed ? hunt.stops[stopIndex] : undefined;
  const sight = !!stop && variants.some((v) => !!stopVersion(hunt, stop, v.key).sight?.refs.length);
  const progress = useMakeProgress(p, variants, sight);
  const summary = p.kind === 'gridMask' ? `${p.rows} × ${p.cols} · ${p.sizeMm} mm`
    : p.kind === 'jigsaw' ? `${p.rows * p.cols} pieces · ${p.widthMm} × ${p.heightMm} mm`
    : p.kind === 'tangram' ? `${p.face === 'qr' ? 'QR code' : 'picture'} · ${p.sizeMm} mm`
    : p.kind === 'scytale' ? `round ${p.object} · ${p.diameterMm} mm`
    : p.kind === 'sliceform' ? `${p.strips} strips · ${p.widthMm} mm`
    : p.kind === 'parcel' ? `${Math.min(parcelMaxTeams(p), Math.max(1, variants.length))} team symbol${variants.length > 1 ? 's' : ''} · 150 × 225 mm wrapper`
    : p.kind === 'acrostic' ? `${variants.length > 1 ? 'a word list per team' : 'clue strips'} · ${acrosticDecoys(p).length || 'no'} decoy${acrosticDecoys(p).length === 1 ? '' : 's'}`
    : `${p.sizeMm} mm wheel`;
  const reads = p.kind === 'gridMask' ? 'what the windows show'
    : p.kind === 'jigsaw' ? 'the word on the finished picture'
    : p.kind === 'tangram' ? (p.face === 'qr' ? 'the word in the code (or scan it in the app)' : 'the word on the finished picture')
    : p.kind === 'scytale' ? 'the word that lines up along the wound strip'
    : p.kind === 'sliceform' ? 'the word lit up in its shadow'
    : p.kind === 'parcel' ? `what the windows spell, with the team’s symbol ${parcelMark(p).replace('the wrapper’s ', 'the ')}`
    : p.kind === 'acrostic' ? 'the word the strips’ first letters spell down the shaded column'
    : 'the decoded message';
  return (
    <section className="card r16 col" style={{ gap: 14, padding: 20 }}>
      {/* Two lines: what it is and what to do with it; then its details, which may wrap. */}
      <div className="puzzle-head">
        <div className="puzzle-head-title">
          <button type="button" className="puzzle-name" aria-expanded={open} title={open ? 'Close' : readOnly ? 'Look' : 'Open'} onClick={open ? onToggle : () => openOn('design')}>
            <span aria-hidden="true" className="puzzle-caret">{open ? '▾' : '▸'}</span><b>{p.name || kindLabel(p)}</b>
          </button>
          {problem && <span className="status-chip warn" title={problem}>Not ready</span>}
          <MadeSoFar progress={progress} />
        </div>
        <div className="puzzle-head-actions">
          {!open && <button className="mini" onClick={() => openOn('make')} title="Print, cut, put together and test it, step by step">Make it</button>}
          <button className="mini" aria-expanded={open} onClick={open ? onToggle : () => openOn('design')}>{open ? 'Close' : readOnly ? 'Look' : 'Edit'}</button>
          {(onRemove || menu?.length) && <CardMenu name={p.name} items={[...(menu ?? []), ...(onRemove ? [{ label: 'Remove', onClick: onRemove, danger: true }] : [])]} />}
        </div>
      </div>
      <div className="puzzle-meta small muted">
        <span>{kindLabel(p)} · {summary}</span>
        {!workshop && <span>{stopIndex >= 0 ? `Checkpoint ${E.stopLabel(hunt, stopIndex)}. ${hunt.stops[stopIndex].name}` : 'Not at a checkpoint: not played'}</span>}
        {!workshop && stopIndex >= 0 && <span>{sets.length ? `${variants.length} team${variants.length === 1 ? '' : 's'}` : `${variants.length} version${variants.length === 1 ? '' : 's'}`}</span>}
        {actions && <span className="puzzle-meta-actions">{actions}</span>}
      </div>
      {open && <div role="tablist" aria-label={`${p.name}: design or make it`} className="tabs">
        <button type="button" role="tab" aria-selected={view === 'design'} className={view === 'design' ? 'active' : ''} onClick={() => setView('design')}>{readOnly ? 'Design' : 'Design it'}</button>
        <button type="button" role="tab" aria-selected={view === 'make'} className={view === 'make' ? 'active' : ''} onClick={() => setView('make')}>Make it{progress.started ? ` · ${progress.made} of ${progress.steps.length}` : ''}</button>
      </div>}
      {open && view === 'make' && <MakeIt p={p} hunt={hunt} variants={variants} files={makeFiles(p, hunt, pictures)} progress={progress} sight={sight} workshop={workshop} edit={readOnly ? undefined : edit} />}
      {open && view === 'design' && <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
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
          {p.kind === 'acrostic' && <AcrosticSettings p={p} edit={edit as EditFn<AcrosticPuzzle>} variants={variants} />}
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
          <span className="small muted">Players type {reads}. Who plays it, each team’s answer{puzzleHasTeamCard(p) ? ' and its team card' : ''} are set on <Link to={O.build()} onClick={() => openCheckpoint(p.stopId)}>checkpoint {E.stopLabel(hunt, stopIndex)}</Link>{sets.length ? ' (each Builder team in its version)' : ''}, not here.</span>
        </div> : <div className="col" style={{ gap: 8 }}>
          <label className="lbl" style={{ maxWidth: 360 }}>Sample word{puzzleAnswerOptional(p) ? ' (optional)' : ''}
            <input className="fld sm" value={p.answer} placeholder="e.g. TINSEL" onChange={(e) => edit((x) => { x.answer = e.target.value; })} style={{ textTransform: 'uppercase', letterSpacing: '.08em' }} />
          </label>
          <span className="small muted">Letters only, to preview it. Players type {reads}. {workshop ? 'In a hunt, the answer is its checkpoint’s (and each Builder team’s own, in its version).' : 'Once it’s at a checkpoint, the answer is the checkpoint’s (a checkpoint with no answer yet takes this word), and each Builder team’s is in its version. Until then it isn’t played, and doesn’t stop you publishing.'}</span>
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
            {p.kind === 'acrostic' && <AcrosticPreview p={p} v={variant} />}
          </div>
        )}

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
 * The physical puzzle one version of a checkpoint plays, as a plain choice (the Overview, and a team
 * following the default): none, one that's here, or one of the hunt's not at a checkpoint. `onMore`
 * goes to the At the checkpoint tab, for the Workshop and team cards.
 */
export function PuzzleChoice({ stop, team, disabled, onMore }: { stop: Stop; team?: ClueSet; disabled?: boolean; onMore: () => void }) {
  const { hunt, set } = useDraftPuzzles();
  const here = puzzlesAt(hunt, stop.id);
  const waiting = (hunt.puzzles ?? []).filter((p) => !puzzlePlaced(p, hunt));
  const mine = puzzleFor(hunt, stop.id, team?.id ?? '');
  if (!here.length && !waiting.length) return <span className="muted" style={{ fontSize: 14 }}>None here. {!disabled && <button type="button" className="linklike cp-link" onClick={onMore}>Add a puzzle</button>}</span>;
  return (
    <select className="fld sm" aria-label="Physical puzzle" disabled={disabled} value={mine?.id ?? ''} onChange={(e) => set((h) => choosePuzzleFor(h, stop.id, team?.id ?? '', e.target.value))}>
      <option value="">None</option>
      {here.map((p) => <option key={p.id} value={p.id}>{nameAndKind(p)}</option>)}
      {waiting.length > 0 && <optgroup label="This hunt’s puzzles not at a checkpoint">{waiting.map((p) => <option key={p.id} value={p.id}>{nameAndKind(p)}</option>)}</optgroup>}
    </select>
  );
}

/**
 * A checkpoint's physical puzzles (its At the checkpoint tab): what's here and who plays each, and
 * adding one, from this hunt's puzzles not at a checkpoint yet or from the Workshop (copied into the
 * hunt). In a Builder team's version (`team`), which puzzle that team plays, and what its team
 * card says. The answers are the checkpoint's own (and each team's, in its version).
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
            <span style={{ flex: 1 }}><b>Physical puzzle:</b> {nameAndKind(p)}. {sets.length ? (who ? `Played here by ${who}.` : 'Nobody plays it here yet: pick it in a team’s version.') : `It shows this checkpoint’s answer${stop.answer?.value ? ` (${puzzleWord(stop.answer.value)})` : ''}: set it below.`} Change the puzzle itself in <Link to={`${O.build('puzzles')}?open=${p.id}`}>Puzzles</Link>.</span>
            <button className="mini" onClick={() => set((h) => { const x = h.puzzles?.find((y) => y.id === p.id); if (x) placePuzzle(h, x, ''); })} title="It stays in the hunt’s Puzzles, for later">Take off this checkpoint</button>
          </div>
        );
      })}
      {sets.length > 0 && here.length > 0 && <label className="lbl" style={{ maxWidth: 460 }}>Default: the puzzle for teams without their own choice
        <select className="fld sm" value={mine?.id ?? ''} onChange={(e) => set((h) => choosePuzzleFor(h, stop.id, '', e.target.value))}>
          <option value="">None</option>
          {here.map((p) => <option key={p.id} value={p.id}>{nameAndKind(p)}</option>)}
        </select>
        <span className="small muted">Each Builder team’s version can pick another puzzle here, or none. The answer below is the default’s; a team’s own is in its version.</span>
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
        <span className="small muted">{noTeams ? 'With no Builder teams, every kit has the same answer; what differs is which grid is theirs.' : 'One kit per Builder team that plays it, each with its own symbol. What each team’s card says is in its checkpoint’s version.'} Decoys need the same number of letters as the answer they stand in for.</span>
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
      </div>
    </div>
    {p.answerOnPicture && <span className="small muted" style={{ flex: '1 1 100%' }}><b>Print the answer across the picture:</b> each team’s answer at the checkpoint is printed in big letters over the picture, so the finished jigsaw shows the word to type in. It needs an answer at the checkpoint (each team’s in its version). Untick it when the picture is the point, such as one the camera recognises at a Sight checkpoint.</span>}
    {!p.answerOnPicture && <span className="small muted" style={{ flex: '1 1 100%' }}>Without the answer on the picture, the answer is optional. Give one if players find it another way (written on the back of the pieces, or a question about the picture); leave it blank when the picture is the clue itself, such as the thing a Sight checkpoint asks them to find. Then the puzzle sets no answer.</span>}
    {cutBy(p) === 'printThenCut' && !fitsPrintThenCut(p) && <span className="small" style={{ flex: '1 1 100%', color: 'var(--brass-text)' }}>Bigger than Cricut Print Then Cut’s {PRINT_THEN_CUT_MM.w} × {PRINT_THEN_CUT_MM.h} mm: fine to cut by hand, too big to print and cut on a Cricut.</span>}
  </>;
}

function ParcelSettings({ p, edit }: { p: ParcelPuzzle; edit: EditFn<ParcelPuzzle> }) {
  return <>
    <label className="lbl" style={{ flex: '1 1 320px' }}>Words the other symbols show (optional)
      <input className="fld sm" value={p.decoys ?? ''} placeholder="e.g. STOCKING, SNOWBALL, REINDEER" maxLength={200} onChange={(e) => edit((x) => { x.decoys = e.target.value || undefined; })} />
      <span className="small muted">Real words the same length as the answer, so a team on the wrong symbol reads a believable word. Blank, or too few: common words are picked. Answers are {PARCEL_LIMITS.minAnswer}–{PARCEL_LIMITS.maxAnswer} letters, for up to {parcelMaxTeams(p)} teams.</span>
    </label>
    <label className="row" style={{ gap: 8, alignItems: 'flex-start', flex: '1 1 100%' }}>
      <input type="checkbox" checked={!!p.cutWrappers} onChange={(e) => edit((x) => { x.cutWrappers = e.target.checked || undefined; })} />
      <span><b>For wrappers already cut</b><br /><span className="muted">Wrappers cut before the square insert (the Christmas kit’s, with a tick above the square and zigzag windows) still take the 97 mm card, but their windows look the same turned half way round, so only two symbols fit: one at the middle of the top edge, under the tick, and one at the middle of the right edge. Two teams at most, each answer with as many windows as the wrappers have.</span></span>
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

/** Each version's words and clues (a team without its own uses the default's), and the decoys every team gets. */
function AcrosticSettings({ p, edit, variants }: { p: AcrosticPuzzle; edit: EditFn<AcrosticPuzzle>; variants: PuzzleVariant[] }) {
  const L = ACROSTIC_LIMITS;
  // A list for each version that plays it; with none yet, the sample's.
  const lists = variants.length ? variants : [{ key: '', name: 'Sample', answer: puzzleWord(p.answer) } as PuzzleVariant];
  const setList = (key: string, text: string) => edit((x) => {
    x.words = { ...x.words, [key]: text };
    if (!text.trim()) delete x.words[key];
    if (!Object.keys(x.words).length) delete x.words;
  });
  return <div className="col" style={{ flex: '1 1 100%', gap: 12 }}>
    <span className="small muted" style={{ lineHeight: 1.5 }}>One line per letter of the answer, in order: the word, a colon, then its clue (<code>TIGER: Striped big cat</code>). Each word starts with its letter of the answer; words are {L.minWord}–{L.maxWord} letters, answers {L.minAnswer}–{L.maxAnswer}. Clues fit two lines on the board (about {L.clueLine * 2 - 10} letters).</span>
    {lists.map((v) => {
      const own = p.words?.[v.key] ?? '';
      const read = acrosticRead(p, v);
      const count = acrosticEntries(acrosticList(p, v)).length;
      const usesDefault = !!v.key && !own.trim() && !!p.words?.['']?.trim();
      return <label key={v.key} className="lbl">
        <span className="row" style={{ gap: 8, alignItems: 'center' }}>{v.team && <TeamBadge mark={v.team} size={18} />}{lists.length > 1 || v.team ? `${v.name}: words and clues` : 'Words and clues'}{v.answer && <span className="muted" style={{ letterSpacing: '.08em' }}>· answer {v.answer}</span>}</span>
        <textarea className="fld sm" rows={Math.max(4, Math.min(12, (v.answer.length || 4) + 1))} value={own} spellCheck={false}
          placeholder={usesDefault ? 'Blank: uses the default’s list' : (v.answer || 'TREE').split('').map((ch) => `${ch}…: its clue`).join('\n')}
          onChange={(e) => setList(v.key, e.target.value)} style={{ fontFamily: 'ui-monospace, monospace', minHeight: 90 }} />
        {count > 0 && <span className="small muted">First letters: <b style={{ letterSpacing: '.08em' }}>{read}</b> {v.answer ? (read === v.answer ? '✓' : `(the answer is ${v.answer})`) : ''}{usesDefault ? ' · the default’s list' : ''}</span>}
      </label>;
    })}
    <label className="lbl" style={{ maxWidth: 560 }}>Decoy words (optional, every team gets them)
      <input className="fld sm" value={p.decoys ?? ''} placeholder="e.g. TABLE, RIVET, EMBER" maxLength={200} onChange={(e) => edit((x) => { x.decoys = e.target.value || undefined; })} />
      <span className="small muted">Extra strips that answer no clue, up to {L.maxDecoys}. Give some the answer’s first letters, so players can’t just sort strips by their first letter.</span>
    </label>
  </div>;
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
    <label className="row small" style={{ gap: 8, flex: '1 1 260px', alignSelf: 'flex-end', paddingBottom: 8 }}>
      <input type="checkbox" checked={!!p.marked} onChange={(e) => edit((x) => { if (e.target.checked) x.marked = true; else delete x.marked; })} />
      Mark each strip’s place and way round: notches cut in its left end (easier)
    </label>
    <span className="small muted" style={{ flex: '1 1 100%', lineHeight: 1.5 }}>
      Built, it’s {p.widthMm} × {Math.round(g.railLength)} mm ({Math.round(g.frameWidth)} mm across its frame) and {Math.round(g.low + g.rise)} mm tall at the top of the dome. The frame drops over the top and keeps every strip in place across. Up to {sliceformMaxLetters(p.widthMm)} letters fit at this width. More strips hide the letters better, but each one has to be the right way round. The slots are {Math.round(g.slot * 100) / 100} mm wide, for card {p.cardMm} mm thick: set it under Card or paper.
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
        <Fig src={svgDataUrl(parcelSymbolsSvg(p, variants, v))} alt={`${v.name}’s symbol side`} w={170} h={170} caption={<>{v.name}’s symbol side · theirs: <b>{mine.name}</b> (say so in the clue)</>} file={fileName(p, v, 'symbols')} />
        <Fig src={svgDataUrl(parcelLettersSvg(p, variants, v))} alt={`${v.name}’s letter side`} w={170} h={170} caption={`${v.name}’s letter side`} file={fileName(p, v, 'letters')} />
      </div>
      <span className="small">Folded with each symbol {parcelMark(p)}, {v.name}’s windows read: {parcelSymbols(p).map((s, i) => {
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

/** The board and first sheet of strips, and what the board reads with each strip in its slit. */
function AcrosticPreview({ p, v }: { p: AcrosticPuzzle; v: PuzzleVariant }) {
  const entries = acrosticEntries(acrosticList(p, v));
  const read = acrosticRead(p, v);
  const decoys = acrosticStrips(p, v).filter((w) => !entries.some((e) => e.word === w));
  const W = 150, H = Math.round((W * PRINT_THEN_CUT_MM.h) / PRINT_THEN_CUT_MM.w);
  return (
    <div className="row wrap" style={{ gap: 20, alignItems: 'flex-start' }}>
      <Fig src={svgDataUrl(acrosticBoardSvg(p, v))} alt={`${v.name}’s board`} w={W} h={H} caption="Board (print)" file={fileName(p, v, 'board')} />
      <Fig src={svgDataUrl(acrosticStripsSvg(p, v, 0))} alt={`${v.name}’s strips, sheet 1`} w={W} h={H} caption={<>Strips, sheet 1 of {acrosticSheetCount(p, v)} (print)</>} file={fileName(p, v, 'strips')} />
      <div className="col small" style={{ gap: 6, maxWidth: 380, lineHeight: 1.5 }}>
        {entries.map((e, i) => <span key={i}><b>{i + 1}.</b> {e.clue} → <b style={{ letterSpacing: '.06em' }}><span style={{ background: '#f3e3b5' }}>{e.word[0]}</span>{e.word.slice(1)}</b></span>)}
        <span>Read down: <b style={{ letterSpacing: '.08em' }}>{read}</b> {read === v.answer ? '✓' : '⚠'}</span>
        <span className="muted">{decoys.length ? `Decoys left over: ${decoys.join(', ')}` : 'No decoy strips: players could sort the strips by first letter.'}</span>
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
      <Fig src={svgDataUrl(sliceformSheetPreviewSvg(p, v, 0))} alt={`${v.name}’s pieces, sheet 1`} w={150} h={Math.round((150 * SLICEFORM_SHEET_MM.h) / SLICEFORM_SHEET_MM.w)} caption={<>Pieces, sheet 1 of {sliceformSheetCount(p)}</>} />
      <div className="col small" style={{ gap: 6, maxWidth: 360, lineHeight: 1.5 }}>
        <span>Built right: <b style={{ letterSpacing: '.08em' }}>{right}</b> {right === v.answer ? '✓' : '⚠'}</span>
        <span className="muted">Torch 30 cm nearer and 3 cm to the side: <b style={{ letterSpacing: '.08em' }}>{moved}</b></span>
        <span className="muted">One strip the wrong way round: <b style={{ letterSpacing: '.08em' }}>{wrong}</b></span>
      </div>
    </div>
  );
}
